// Chrome's Page.captureSnapshot (MHTML) -> one self-contained HTML string with CSS, fonts and images inlined as data: URIs.
import { parse } from 'node-html-parser'

const MAX_RESOURCE = 1_500_000 // don't inline a single resource bigger than this
const MAX_TOTAL = 24_000_000 // stop inlining once the document passes this

function parseHeaders(block) {
  const headers = {}
  let last
  for (const line of block.split(/\r?\n/)) {
    if (/^\s/.test(line) && last) headers[last] += ' ' + line.trim()
    else {
      const i = line.indexOf(':')
      if (i > 0) { last = line.slice(0, i).toLowerCase(); headers[last] = line.slice(i + 1).trim() }
    }
  }
  return headers
}

function decodeQP(str) {
  const s = str.replace(/=\r?\n/g, '')
  const bytes = []
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '=' && /^[0-9A-Fa-f]{2}$/.test(s.slice(i + 1, i + 3))) { bytes.push(parseInt(s.slice(i + 1, i + 3), 16)); i += 2 }
    else for (const b of Buffer.from(s[i], 'utf8')) bytes.push(b)
  }
  return Buffer.from(bytes)
}

export function parseMhtml(text) {
  const headEnd = text.search(/\r?\n\r?\n/)
  const top = parseHeaders(text.slice(0, headEnd))
  const boundary = /boundary="?([^";\s]+)"?/i.exec(top['content-type'] || '')?.[1]
  if (!boundary) throw new Error('Not a multipart MHTML document')
  const body = text.slice(headEnd).replace(/^\r?\n\r?\n/, '')
  const parts = []
  for (const raw of body.split('--' + boundary).slice(1)) {
    if (/^--/.test(raw)) break // closing delimiter
    const trimmed = raw.replace(/^\r?\n/, '')
    const split = trimmed.search(/\r?\n\r?\n/)
    if (split < 0) continue
    const headers = parseHeaders(trimmed.slice(0, split))
    const payload = trimmed.slice(split).replace(/^\r?\n\r?\n/, '').replace(/\r?\n$/, '')
    const enc = (headers['content-transfer-encoding'] || '').toLowerCase()
    const buf = enc === 'base64' ? Buffer.from(payload.replace(/\s/g, ''), 'base64')
      : enc === 'quoted-printable' ? decodeQP(payload)
      : Buffer.from(payload, 'utf8')
    parts.push({ type: (headers['content-type'] || '').split(';')[0].trim().toLowerCase(), location: headers['content-location'] || '', buf })
  }
  return parts
}

const abs = (u, base) => { try { return new URL(u, base).href } catch { return null } }

export function mhtmlToHtml(mhtml) {
  const parts = parseMhtml(mhtml)
  const main = parts.find((p) => p.type === 'text/html')
  if (!main) throw new Error('MHTML has no HTML part')
  const byUrl = new Map(parts.filter((p) => p.location).map((p) => [p.location, p]))
  let total = 0

  const dataUri = (p) => {
    if (!p || p.buf.length > MAX_RESOURCE || total > MAX_TOTAL) return null
    total += p.buf.length
    return `data:${p.type || 'application/octet-stream'};base64,${p.buf.toString('base64')}`
  }
  const resolveToData = (u, base) => {
    if (!u || /^(data:|#|about:|javascript:|cid:)/i.test(u)) return null
    const a = abs(u, base)
    const p = a && byUrl.get(a)
    return p ? dataUri(p) : null
  }
  const rewriteCss = (css, base, depth = 0) => {
    css = css.replace(/@import\s+(?:url\()?\s*["']?([^"')\s;]+)["']?\s*\)?([^;]*);/gi, (m, u) => {
      const p = depth < 3 && byUrl.get(abs(u, base) || '')
      return p && p.type === 'text/css' ? rewriteCss(p.buf.toString('utf8'), p.location, depth + 1) : ''
    })
    return css.replace(/url\(\s*(["']?)([^"')]+)\1\s*\)/gi, (m, q, u) => {
      const d = resolveToData(u.trim(), base)
      return d ? `url("${d}")` : m
    })
  }

  const root = parse(main.buf.toString('utf8'), { blockTextElements: { script: true, noscript: true, style: true, pre: true } })
  const baseHref = root.querySelector('base')?.getAttribute('href')
  const base = baseHref ? abs(baseHref, main.location) || main.location : main.location

  // styles: <link rel=stylesheet> -> <style>, and url() inside existing <style> blocks and style="" attributes
  for (const link of root.querySelectorAll('link')) {
    const rel = (link.getAttribute('rel') || '').toLowerCase()
    if (!rel.includes('stylesheet')) continue
    const p = byUrl.get(abs(link.getAttribute('href') || '', base) || '')
    if (p && p.type === 'text/css') link.replaceWith(`<style>${rewriteCss(p.buf.toString('utf8'), p.location)}</style>`)
    else link.remove()
  }
  for (const st of root.querySelectorAll('style')) st.set_content(rewriteCss(st.textContent, base))
  for (const el of root.querySelectorAll('[style]')) {
    const s = el.getAttribute('style')
    if (s && s.includes('url(')) el.setAttribute('style', rewriteCss(s, base))
  }
  // images and friends
  for (const el of root.querySelectorAll('[src], [poster]')) {
    for (const attr of ['src', 'poster']) {
      const d = resolveToData(el.getAttribute(attr), base)
      if (d) el.setAttribute(attr, d)
    }
  }
  for (const el of root.querySelectorAll('[srcset]')) {
    const out = el.getAttribute('srcset').split(',').map((c) => {
      const [u, ...rest] = c.trim().split(/\s+/)
      return [resolveToData(u, base) || u, ...rest].join(' ')
    })
    el.setAttribute('srcset', out.join(', '))
  }
  for (const el of root.querySelectorAll('link[rel~=icon]')) {
    const d = resolveToData(el.getAttribute('href'), base)
    if (d) el.setAttribute('href', d)
  }
  // the frame is a static picture: no scripts, no frames, no CSP that would block our data: URIs
  root.querySelectorAll('script, noscript, iframe, object, embed, base, meta[http-equiv], link[rel~=preload], link[rel~=modulepreload], link[rel~=prefetch]').forEach((n) => n.remove())
  for (const el of root.querySelectorAll('[integrity]')) el.removeAttribute('integrity')

  return '<!doctype html>' + root.toString()
}
