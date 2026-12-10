// One shared, persistent Chrome (log in once, cookies are kept in .browser-profile). Each canvas "browser" shape is a tab.
// Frames are streamed with CDP screencast; mouse/keyboard come back over the same WebSocket.
import { chromium } from 'playwright-core'
import path from 'node:path'
import { mhtmlToHtml } from './mhtml.mjs'
import { flattenPage, materializeCss, restoreCss } from './flatten.mjs'

const PROFILE = process.env.BROWSER_PROFILE || path.resolve('.browser-profile')
let ctxPromise = null

export function getContext() {
  if (!ctxPromise) {
    const opts = {
      headless: process.env.HEADED !== '1',
      viewport: { width: 1280, height: 720 },
      args: ['--disable-blink-features=AutomationControlled'],
      ignoreDefaultArgs: ['--enable-automation'],
    }
    if (process.env.CHROME_PATH) opts.executablePath = process.env.CHROME_PATH
    else opts.channel = process.env.CHROME_CHANNEL || 'chrome'
    ctxPromise = chromium.launchPersistentContext(PROFILE, opts).then((ctx) => {
      ctx.on('close', () => { ctxPromise = null })
      return ctx
    }).catch((e) => {
      ctxPromise = null
      throw new Error(`Could not start Chrome (${e.message.split('\n')[0]}). Install Google Chrome, or set CHROME_PATH to a Chrome/Chromium binary.`)
    })
  }
  return ctxPromise
}

export async function closeBrowser() {
  if (ctxPromise) { const c = await ctxPromise.catch(() => null); ctxPromise = null; await c?.close().catch(() => {}) }
}

/** key -> Session, so the chat's capture_browser tool can reach a canvas browser. */
export const sessions = new Map()

export const normalizeUrl = (u) => {
  u = String(u || '').trim()
  if (!u) return 'about:blank'
  if (/^(https?:|about:|file:|data:)/i.test(u)) return u
  if (/^localhost(:|\/|$)|^\d{1,3}(\.\d{1,3}){3}(:|\/|$)/.test(u)) return 'http://' + u
  return 'https://' + u
}

const KEY_FIX = { ' ': 'Space', Esc: 'Escape', Del: 'Delete', Left: 'ArrowLeft', Right: 'ArrowRight', Up: 'ArrowUp', Down: 'ArrowDown' }

export class Session {
  constructor(key, send, { w = 1280, h = 720 } = {}) {
    this.key = key
    this.send = (o) => { try { send(o) } catch {} }
    this.w = w
    this.h = h
    this.queue = Promise.resolve()
    this.closed = false
  }

  async start(url) {
    const ctx = await getContext()
    this.page = await ctx.newPage()
    await this.page.setViewportSize({ width: this.w, height: this.h })
    this.cdp = await ctx.newCDPSession(this.page)
    sessions.set(this.key, this)

    this.page.on('framenavigated', (f) => { if (f === this.page.mainFrame()) this.sendNav() })
    this.page.on('load', () => this.sendNav())
    this.page.on('dialog', (d) => d.dismiss().catch(() => {}))
    // target=_blank / window.open: follow in this tab instead of spawning windows nobody can see
    this.page.on('popup', async (p) => {
      const u = await new Promise((r) => { p.once('framenavigated', (f) => r(f.url())); setTimeout(() => r(p.url()), 1500) })
      await p.close().catch(() => {})
      if (u && u !== 'about:blank') this.page.goto(u).catch(() => {})
    })
    this.cdp.on('Page.screencastFrame', ({ data, sessionId, metadata }) => {
      if (!this.closed && (this.bufferedAmount?.() ?? 0) < 2_000_000) this.send({ t: 'frame', data, w: metadata.deviceWidth, h: metadata.deviceHeight })
      this.cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {})
    })
    await this.startScreencast()
    if (url) await this.goto(url)
  }

  startScreencast() {
    return this.cdp.send('Page.startScreencast', { format: 'jpeg', quality: 85, maxWidth: this.w, maxHeight: this.h, everyNthFrame: 1 }).catch(() => {})
  }
  async restartScreencast() {
    await this.cdp.send('Page.stopScreencast').catch(() => {})
    await this.startScreencast()
  }

  async sendNav() {
    if (this.closed) return
    this.send({ t: 'nav', url: this.page.url(), title: await this.page.title().catch(() => '') })
  }

  async goto(url) {
    try { await this.page.goto(normalizeUrl(url), { waitUntil: 'domcontentloaded', timeout: 30000 }) }
    catch (e) { this.send({ t: 'error', message: `Could not open ${url}: ${e.message.split('\n')[0]}` }) }
  }

  /** Messages are handled strictly in order. */
  handle(msg) {
    this.queue = this.queue.then(() => this.run(msg)).catch((e) => this.send({ t: 'error', message: String(e.message || e) }))
    return this.queue
  }

  async run(msg) {
    const { page } = this
    switch (msg.t) {
      case 'mouse': {
        const { type, x, y, button = 'left', clickCount = 1, dx = 0, dy = 0 } = msg
        await page.mouse.move(x, y)
        if (type === 'down') await page.mouse.down({ button, clickCount })
        else if (type === 'up') await page.mouse.up({ button, clickCount })
        else if (type === 'wheel') await page.mouse.wheel(dx, dy)
        break
      }
      case 'key': {
        const key = KEY_FIX[msg.key] || msg.key
        if (!key || key === 'Dead' || key === 'Unidentified') break
        const mod = msg.ctrl || msg.meta
        try {
          if (msg.down) {
            if (key.length === 1) await page.keyboard.press(mod ? `ControlOrMeta+${key}` : key) // a character: down+up in one go
            else await page.keyboard.down(key)
          } else if (key.length > 1) await page.keyboard.up(key)
        } catch { /* unknown key name: ignore */ }
        break
      }
      case 'text': await page.keyboard.insertText(String(msg.text || '')); break
      case 'goto': await this.goto(msg.url); break
      case 'back': await page.goBack({ timeout: 10000 }).catch(() => {}); break
      case 'forward': await page.goForward({ timeout: 10000 }).catch(() => {}); break
      case 'reload': await page.reload({ timeout: 30000 }).catch(() => {}); break
      case 'resize': {
        this.w = Math.max(200, Math.min(2400, Math.round(msg.w)))
        this.h = Math.max(200, Math.min(2400, Math.round(msg.h)))
        await page.setViewportSize({ width: this.w, height: this.h })
        await this.restartScreencast()
        break
      }
      case 'capture': {
        this.send({ t: 'capturing', id: msg.id })
        try { this.send({ t: 'captured', id: msg.id, ...(await this.capture(msg.mode)) }) }
        catch (e) { this.send({ t: 'error', id: msg.id, message: `Capture failed: ${e.message}` }) }
        break
      }
    }
  }

  /**
   * mode: 'view' (what is on screen), 'full' (whole page height, up to 6000px), 'image' (screenshot only).
   * Returns { title, url, w, h, html, digest, kind }: `html` is a faithful static copy for display, `digest` is the compact version the AI reads.
   */
  async capture(mode = 'view') {
    const { page } = this
    const info = await page.evaluate(() => ({
      w: innerWidth, h: innerHeight, title: document.title, url: location.href,
      full: Math.max(document.documentElement.scrollHeight, document.body ? document.body.scrollHeight : 0),
    }))
    let resized = false
    let height = info.h
    if (mode === 'full' && info.full > info.h + 20) {
      height = Math.min(info.full, 6000)
      await page.setViewportSize({ width: this.w, height })
      await page.waitForTimeout(500)
      resized = true
    }
    try {
      const flat = await page.evaluate(flattenPage, { charBudget: 40000 })
      let html = null
      let kind = 'html'
      let note = ''
      if (mode !== 'image') {
        try {
          await page.evaluate(materializeCss)
          const { data } = await this.cdp.send('Page.captureSnapshot', { format: 'mhtml' })
          html = mhtmlToHtml(data)
        } catch (e) { note = `Could not inline the page (${e.message}); used a screenshot instead.` }
        finally { await page.evaluate(restoreCss).catch(() => {}) }
      }
      if (!html) {
        const shot = await page.screenshot({ type: 'jpeg', quality: 85, fullPage: false })
        html = `<!doctype html><body style="margin:0"><img alt="" style="display:block;width:100%" src="data:image/jpeg;base64,${shot.toString('base64')}"></body>`
        kind = 'image'
      }
      return { title: info.title || info.url, url: info.url, w: info.w, h: height, html, digest: flat.html, kind, note, digestTruncated: flat.truncated }
    } finally {
      if (resized) { await page.setViewportSize({ width: this.w, height: this.h }).catch(() => {}); await this.restartScreencast() }
    }
  }

  async close() {
    if (this.closed) return
    this.closed = true
    sessions.delete(this.key)
    await this.cdp?.send('Page.stopScreencast').catch(() => {})
    await this.page?.close().catch(() => {})
  }
}
