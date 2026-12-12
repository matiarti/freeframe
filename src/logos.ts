import { useSyncExternalStore } from 'react'
import { stripScriptsForSandbox } from './sandboxSrcDoc.ts'
import { decodeSvgDataUri, sanitizeSvgMarkup } from './logoSvg.ts'
export { decodeSvgDataUri, sanitizeSvgMarkup } from './logoSvg.ts'

export type Logo = {
  id: string
  kind: 'svg' | 'raster'
  dataUri: string
  w: number
  h: number
  label: string
  score: number
  markup?: string
  darkDataUri?: string
  darkMarkup?: string
}

const MAX_BYTES = 400_000
const POS = /logo|brand|wordmark|logotype|logomark/i
const NEG = /icon|avatar|sprite|chevron|arrow|caret|search|menu|close|hamburger|social|facebook|twitter|instagram|linkedin|youtube|tiktok|github|whatsapp|cart|badge|flag|payment|visa|mastercard/i
const b64 = (s: string) => btoa(unescape(encodeURIComponent(s)))

// ---------- render the page invisibly so computed styles (and layout position) are available ----------

async function openHidden(html: string) {
  const iframe = document.createElement('iframe')
  // allow-same-origin only: scripts stay off, but we can read the document
  iframe.setAttribute('sandbox', 'allow-same-origin')
  iframe.style.cssText = 'position:fixed;left:-20000px;top:0;width:1280px;height:900px;border:0;opacity:0;pointer-events:none'
  iframe.srcdoc = stripScriptsForSandbox(html)
  document.body.appendChild(iframe)
  await new Promise<void>((res) => { iframe.onload = () => res(); setTimeout(res, 4000) })
  const doc = iframe.contentDocument
  if (doc) await Promise.all([...doc.images].map((i) => (i.complete ? 0 : new Promise((r) => { i.onload = i.onerror = r; setTimeout(r, 1500) }))))
  return { doc, close: () => iframe.remove() }
}

// ---------- inline SVG: freeze CSS-driven styling so the standalone file looks the same ----------

const SVG_PROPS = ['fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-dasharray', 'opacity', 'fill-opacity', 'stroke-opacity', 'fill-rule', 'clip-rule', 'stop-color', 'stop-opacity', 'font-family', 'font-size', 'font-weight', 'letter-spacing', 'text-anchor']

function freezeStyles(src: Element, dst: Element) {
  const win = src.ownerDocument.defaultView!
  const s = [src, ...src.querySelectorAll('*')]
  const d = [dst, ...dst.querySelectorAll('*')]
  s.forEach((el, i) => {
    const t = d[i] as SVGElement | undefined
    if (!t || !('style' in t)) return
    const cs = win.getComputedStyle(el)
    if (cs.display === 'none') { t.setAttribute('data-rm', '1'); return }
    for (const p of SVG_PROPS) { const v = cs.getPropertyValue(p); if (v) t.style.setProperty(p, v) }
  })
}

function svgToDataUri(svg: SVGSVGElement): { uri: string; w: number; h: number; markup: string } | null {
  const rect = svg.getBoundingClientRect()
  if (rect.width < 4 || rect.height < 4) return null
  const clone = svg.cloneNode(true) as SVGSVGElement
  freezeStyles(svg, clone)
  // <use href="#x"> pointing outside this svg: bring the referenced shape along
  const doc = svg.ownerDocument
  const defs = doc.createElementNS('http://www.w3.org/2000/svg', 'defs')
  for (const u of clone.querySelectorAll('use')) {
    const id = (u.getAttribute('href') || u.getAttribute('xlink:href') || '').replace(/^#/, '')
    if (!id || clone.querySelector(`[id="${CSS.escape(id)}"]`)) continue
    const ref = doc.getElementById(id)
    if (!ref) continue
    const copy = ref.cloneNode(true) as Element
    freezeStyles(ref, copy)
    defs.appendChild(copy)
  }
  if (defs.childNodes.length) clone.insertBefore(defs, clone.firstChild)
  clone.querySelectorAll('[data-rm],style,script,title,desc,foreignObject').forEach((n) => n.remove())
  const w = Math.round(rect.width), h = Math.round(rect.height)
  if (!clone.getAttribute('viewBox')) clone.setAttribute('viewBox', `0 0 ${w} ${h}`)
  clone.setAttribute('width', String(w)); clone.setAttribute('height', String(h))
  clone.querySelectorAll('[class]').forEach((n) => n.removeAttribute('class'))
  clone.removeAttribute('class'); clone.removeAttribute('style')
  const text = new XMLSerializer().serializeToString(clone)
  if (text.length > MAX_BYTES) return null
  return { uri: 'data:image/svg+xml;base64,' + b64(text), w, h, markup: text }
}

function normaliseDataUri(uri: string): { uri: string; kind: 'svg' | 'raster' } | null {
  if (!/^data:image\/(png|jpe?g|webp|gif|svg\+xml)/i.test(uri) || uri.length * 0.75 > MAX_BYTES) return null
  const isSvg = /^data:image\/svg\+xml/i.test(uri)
  if (!isSvg || /;base64,/i.test(uri)) return { uri, kind: isSvg ? 'svg' : 'raster' }
  try { return { uri: 'data:image/svg+xml;base64,' + b64(decodeURIComponent(uri.slice(uri.indexOf(',') + 1))), kind: 'svg' } } catch { return null }
}

// ---------- scoring ----------

type Cand = { el: Element; uri: string; kind: 'svg' | 'raster'; w: number; h: number; label: string; markup?: string }

function score(c: Cand): number {
  const el = c.el
  const cls = typeof (el as any).className === 'string' ? (el as any).className : el.getAttribute('class') || ''
  const hay = [el.id, cls, el.getAttribute('alt'), el.getAttribute('aria-label'), el.getAttribute('title'), el.getAttribute('data-testid'), el.getAttribute('name')].join(' ')
  const anc = (sel: string) => el.closest(sel)
  const ancHay = [anc('a')?.className, anc('a')?.id, el.parentElement?.className, el.parentElement?.id].filter((x) => typeof x === 'string').join(' ')
  let s = 0
  if (POS.test(hay)) s += 5
  else if (POS.test(ancHay)) s += 3
  if (NEG.test(hay) && !POS.test(hay)) s -= 3
  if (anc('header, nav, [role=banner]')) s += 2
  if (anc('footer')) s -= 1
  const a = anc('a')
  if (a) {
    const href = a.getAttribute('href') ?? ''
    // relative home links ("/", "#", "") are a strong sign; an absolute root URL could be any external site, so it only counts in the header
    const relative = !/^[a-z][a-z0-9+.-]*:|^\/\//i.test(href)
    try {
      if (new URL(href, 'http://x.invalid').pathname === '/') s += relative ? 3 : anc('header, nav, [role=banner]') ? 2 : 0
    } catch { /* ignore */ }
  }
  const top = el.getBoundingClientRect().top
  if (top < 180) s += 2
  if (c.w >= 16 && c.w <= 480 && c.h >= 10 && c.h <= 200) s += 1
  if (c.w > 700 || c.h > 300) s -= 4
  if (c.w < 12 || c.h < 12) s -= 4
  return s
}

const labelOf = (el: Element) => (el.getAttribute('alt') || el.getAttribute('aria-label') || el.getAttribute('title') || '').trim().slice(0, 40) || 'Logo'

/** Finds logo candidates in a captured/imported page's HTML. Works on self-contained HTML (data: images, inline SVG). */
export async function extractLogos(html: string): Promise<Logo[]> {
  const { doc, close } = await openHidden(html)
  try {
    if (!doc) return []
    const cands: Cand[] = []

    for (const svg of doc.querySelectorAll('svg')) {
      if (svg.closest('svg') !== svg) continue // nested svgs belong to their parent
      if (svg.closest('defs, symbol')) continue
      const r = svgToDataUri(svg as SVGSVGElement)
      if (r) cands.push({ el: svg, uri: r.uri, kind: 'svg', w: r.w, h: r.h, label: labelOf(svg), markup: r.markup })
    }
    for (const img of doc.querySelectorAll('img')) {
      const n = normaliseDataUri(img.currentSrc || img.getAttribute('src') || '')
      const r = img.getBoundingClientRect()
      if (!n || r.width < 4 || r.height < 4) continue
      cands.push({ el: img, uri: n.uri, kind: n.kind, w: Math.round(r.width), h: Math.round(r.height), label: labelOf(img) })
    }
    // background-image logos (only where the element looks like a logo; computing styles for every node is wasteful)
    for (const el of doc.querySelectorAll('[class*="logo" i],[id*="logo" i],[class*="brand" i],[id*="brand" i],[aria-label*="logo" i]')) {
      const m = /url\(["']?(data:image\/[^"')]+)["']?\)/i.exec(doc.defaultView!.getComputedStyle(el).backgroundImage)
      const n = m && normaliseDataUri(m[1])
      const r = el.getBoundingClientRect()
      if (n && r.width >= 4 && r.height >= 4) cands.push({ el, uri: n.uri, kind: n.kind, w: Math.round(r.width), h: Math.round(r.height), label: labelOf(el) })
    }

    const best = new Map<string, Logo>()
    for (const c of cands) {
      const sc = score(c)
      const prev = best.get(c.uri)
      if (!prev || sc > prev.score) best.set(c.uri, { id: String(best.size + 1), kind: c.kind, dataUri: c.uri, w: c.w, h: c.h, label: c.label, score: sc, ...(c.markup ? { markup: c.markup } : {}) })
    }
    let list = [...best.values()].filter((l) => l.score >= 3)

    if (!list.length) { // fall back to the favicon
      for (const link of doc.querySelectorAll('link[rel*="icon" i]')) {
        const n = normaliseDataUri(link.getAttribute('href') || '')
        if (n) list.push({ id: 'fav', kind: n.kind, dataUri: n.uri, w: 32, h: 32, label: 'Favicon', score: 1 })
      }
    }
    list = list.sort((a, b) => b.score - a.score).slice(0, 6).map((l, i) => ({ ...l, id: String(i + 1) }))
    return list
  } finally {
    close()
  }
}

// ---------- the brand store: the logo generated frames use ----------

const DATA_URI_RE = /^data:image\/(png|jpe?g|webp|gif|svg\+xml);base64,/i

function cleanLogo(raw: Logo): Logo {
  const markup = raw.kind === 'svg' && raw.markup ? sanitizeSvgMarkup(raw.markup) : raw.kind === 'svg' ? decodeSvgDataUri(raw.dataUri) : null
  return { ...raw, ...(markup ? { markup } : {}) }
}

async function logoFromFile(file: File): Promise<{ kind: 'svg' | 'raster'; dataUri: string; markup?: string; w: number; h: number } | string> {
  if (!/^image\/(png|jpe?g|webp|svg\+xml)$/.test(file.type)) return 'Use a PNG, JPG, WebP or SVG file.'
  if (file.size > MAX_BYTES) return 'That file is over 400 KB. Use a smaller logo.'
  const isSvg = file.type === 'image/svg+xml'
  const uri = await new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(r.error); r.readAsDataURL(file) })
  const markup = isSvg ? sanitizeSvgMarkup(await file.text()) : null
  const dataUri = isSvg && markup ? 'data:image/svg+xml;base64,' + b64(markup) : uri
  if (!DATA_URI_RE.test(dataUri)) return 'Could not read that image.'
  const dims = await new Promise<{ w: number; h: number }>((res) => {
    const i = new Image()
    i.onload = () => res({ w: i.naturalWidth || 120, h: i.naturalHeight || 40 })
    i.onerror = () => res({ w: 120, h: 40 })
    i.src = dataUri
  })
  return { kind: isSvg ? 'svg' : 'raster', dataUri, w: dims.w, h: dims.h, ...(markup ? { markup } : {}) }
}

type Brand = { logo: Logo | null; candidates: Logo[]; auto: boolean; source: string }
let state: Brand = { logo: null, candidates: [], auto: false, source: '' }
const listeners = new Set<() => void>()
const set = (p: Partial<Brand>) => { state = { ...state, ...p }; listeners.forEach((l) => l()) }

export const brandStore = {
  get: () => state,
  subscribe(l: () => void) { listeners.add(l); return () => listeners.delete(l) },
  /** New candidates from a capture/import. The best one is applied automatically unless the user already chose a logo by hand. */
  setCandidates(list: Logo[], source: string) {
    if (!list.length) return
    set(state.logo && !state.auto ? { candidates: list, source } : { candidates: list, logo: list[0], auto: true, source })
  },
  choose(logo: Logo) { set({ logo, auto: false }) },
  /** What gets saved with a project (candidates are transient: they come from the last capture). */
  snapshot: () => (state.logo ? { logo: state.logo, auto: state.auto, source: state.source } : null),
  hydrate(v: { logo: Logo; auto: boolean; source: string } | null) {
    const logo = v?.logo && typeof v.logo.dataUri === 'string' && /^data:image\/(png|jpe?g|webp|gif|svg\+xml);base64,/i.test(v.logo.dataUri) ? cleanLogo(v.logo) : null
    const darkOk = logo?.darkDataUri && /^data:image\/(png|jpe?g|webp|gif|svg\+xml);base64,/i.test(logo.darkDataUri)
    const hydrated = logo
      ? {
          ...logo,
          ...(darkOk ? {} : { darkDataUri: undefined, darkMarkup: undefined }),
          ...(darkOk && /^data:image\/svg\+xml/i.test(logo.darkDataUri!)
            ? { darkMarkup: logo.darkMarkup ? sanitizeSvgMarkup(logo.darkMarkup) ?? undefined : decodeSvgDataUri(logo.darkDataUri!) ?? undefined }
            : { darkMarkup: undefined }),
        }
      : null
    set(hydrated ? { logo: hydrated, auto: !!v!.auto, source: String(v!.source || ''), candidates: [] } : { logo: null, auto: false, source: '', candidates: [] })
  },
  clear() { set({ logo: null, auto: false }) },
  clearDark() {
    if (!state.logo?.darkDataUri) return
    const { darkDataUri: _a, darkMarkup: _b, ...logo } = state.logo
    set({ logo: logo as Logo, auto: false })
  },
  async upload(file: File): Promise<string | null> {
    const built = await logoFromFile(file)
    if (typeof built === 'string') return built
    set({
      logo: {
        id: 'upload',
        kind: built.kind,
        dataUri: built.dataUri,
        w: built.w,
        h: built.h,
        label: file.name.replace(/\.[^.]+$/, '').slice(0, 40) || 'Logo',
        score: 10,
        ...(built.markup ? { markup: built.markup } : {}),
      },
      auto: false,
    })
    return null
  },
  async uploadDark(file: File): Promise<string | null> {
    if (!state.logo) return 'Upload a main logo first.'
    const built = await logoFromFile(file)
    if (typeof built === 'string') return built
    set({
      logo: {
        ...state.logo,
        darkDataUri: built.dataUri,
        ...(built.markup ? { darkMarkup: built.markup } : { darkMarkup: undefined }),
      },
      auto: false,
    })
    return null
  },
}
export const useBrand = () => useSyncExternalStore(brandStore.subscribe, brandStore.get)

const PLACEHOLDER = 'data:image/svg+xml;base64,' + b64('<svg xmlns="http://www.w3.org/2000/svg" width="120" height="32"><rect width="120" height="32" rx="6" fill="#c9c9d1"/></svg>')

export type LogoRenderOpts = { appearance: 'light' | 'dark' }

export function logoRenderUri(logo: Pick<Logo, 'dataUri' | 'darkDataUri'>, appearance: 'light' | 'dark'): string {
  if (appearance === 'dark' && logo.darkDataUri) return logo.darkDataUri
  return logo.dataUri
}

const LOGO_PLACEHOLDER = '{{logo}}'

function parseBodyFragment(html: string) {
  const doc = new DOMParser().parseFromString('<!doctype html><body>' + html + '</body>', 'text/html')
  return doc.body
}

/** Swap the {{logo}} placeholder for the real file (or a neutral block when none is set). */
export const applyLogo = (html: string, logo: Logo | null, opts?: LogoRenderOpts) => {
  const uri = !logo ? PLACEHOLDER : opts ? logoRenderUri(logo, opts.appearance) : logo.dataUri
  return html.replace(/\{\{\s*logo\s*\}\}/g, uri)
}

/** Email templates: bake the current logo into stored HTML (with slots marked for later apply). */
export function bakeLogoForTemplate(html: string, logo: Logo | null, opts: LogoRenderOpts): string {
  const body = parseBodyFragment(html)
  for (const img of body.querySelectorAll('img')) {
    const src = img.getAttribute('src') || ''
    if (/\{\{\s*logo\s*\}\}/.test(src) || img.hasAttribute('data-pf-logo')) img.setAttribute('data-pf-logo', '')
  }
  return applyLogo(body.innerHTML, logo, opts)
}

/** Before rendering/applying a template, turn marked logo slots back into `{{logo}}` for live frames. */
export function templateHtmlForLiveFrame(html: string): string {
  const body = parseBodyFragment(html)
  for (const img of body.querySelectorAll('[data-pf-logo]')) img.setAttribute('src', LOGO_PLACEHOLDER)
  return body.innerHTML
}

/** What the chat server needs: facts only, never the image data. */
export const logoMeta = () => {
  const l = state.logo
  return l ? { kind: l.kind, w: l.w, h: l.h, label: l.label, hasDark: !!l.darkDataUri } : null
}

/** Run extraction for a raw frame and hand the result to the brand store. */
export function harvestLogos(html: string, source: string) {
  return extractLogos(html).then((list) => { brandStore.setCandidates(list, source); return list.length }).catch(() => 0)
}
