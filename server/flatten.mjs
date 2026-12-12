// Runs INSIDE the page (Playwright page.evaluate). Produces a compact, stylesheet-free description of what is on screen:
// nested HTML with only the computed styles that matter for design. This is what the AI reads - far smaller than the real DOM + CSS.
export function flattenPage(opts) {
  const CHAR_BUDGET = (opts && opts.charBudget) || 40000
  const MAX_TEXT = 140
  const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'META', 'LINK', 'TEMPLATE', 'HEAD', 'BASE', 'TITLE', 'SOURCE', 'TRACK', 'DEFS', 'CLIPPATH', 'MASK', 'LINEARGRADIENT'])
  const REPLACED = new Set(['IMG', 'SVG', 'VIDEO', 'CANVAS', 'PICTURE', 'IFRAME', 'INPUT', 'SELECT', 'TEXTAREA', 'BUTTON'])

  const toHex = (c) => {
    const m = /rgba?\(([^)]+)\)/.exec(c)
    if (!m) return c
    const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number)
    const a = p.length > 3 ? p[3] : 1
    if (a === 0) return null
    const h = (n) => Math.round(n).toString(16).padStart(2, '0')
    return '#' + h(p[0]) + h(p[1]) + h(p[2]) + (a < 1 ? h(a * 255) : '')
  }
  const px = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? Math.round(n * 10) / 10 + 'px' : v }
  const compact4 = (a, b, c, d) => {
    const v = [a, b, c, d].map(px)
    if (v[0] === v[1] && v[1] === v[2] && v[2] === v[3]) return v[0]
    if (v[0] === v[2] && v[1] === v[3]) return v[0] + ' ' + v[1]
    return v.join(' ')
  }
  const firstFamily = (f) => (f || '').split(',')[0].replace(/["']/g, '').trim()

  // ---- assets: images and icons are referenced by a short id instead of being described (or pasted) ----
  const assets = new Map()
  const hashId = (str) => { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) } return (h >>> 0).toString(36).padStart(5, '0').slice(-5) }
  const cleanName = (t) => String(t || '').replace(/[^\p{L}\p{N} _.-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 24)
  const FAMILIES = [[/lucide/, 'lucide'], [/feather/, 'feather'], [/heroicon|\bhi-/, 'heroicons'], [/fa-|fontawesome|svg-inline--fa/, 'fontawesome'], [/\bbi-|bootstrap-icon/, 'bootstrap-icons'],
    [/tabler/, 'tabler'], [/\bmdi|material-|md-icon/, 'material'], [/\bph-|phosphor/, 'phosphor'], [/\bri-|remix/, 'remix'], [/iconoir/, 'iconoir'], [/carbon/, 'carbon'], [/radix/, 'radix']]
  const iconFamily = (el) => {
    const cls = [el.getAttribute('class'), el.parentElement && el.parentElement.getAttribute('class'), el.getAttribute('data-lucide') ? 'lucide' : '', el.getAttribute('data-slot') === 'icon' ? 'heroicons' : ''].join(' ').toLowerCase()
    for (const [re, n] of FAMILIES) if (re.test(cls)) return n
    return ''
  }
  const iconStyle = (el) => {
    const vb = (el.getAttribute('viewBox') || '').replace(/,/g, ' ').trim().split(/\s+/).join(' ')
    const stroked = (el.getAttribute('stroke') || '') === 'currentColor' || !!el.querySelector('[stroke="currentColor"]')
    const sw = el.getAttribute('stroke-width') || (el.querySelector('[stroke-width]') || { getAttribute: () => '' }).getAttribute('stroke-width')
    const cap = el.getAttribute('stroke-linecap') || (el.querySelector('[stroke-linecap]') || { getAttribute: () => '' }).getAttribute('stroke-linecap')
    return [vb ? vb.replace(/^0 0 /, '') + ' grid' : '', stroked ? 'stroke' + (sw ? ' ' + sw : '') + (cap ? ' ' + cap + ' caps' : '') : 'filled'].filter(Boolean).join(', ')
  }
  const iconName = (el, fam) => {
    const t = el.querySelector('title')
    const named = el.getAttribute('aria-label') || (t && t.textContent) || el.getAttribute('data-lucide') || el.getAttribute('data-icon') || el.getAttribute('name')
    if (named) return cleanName(named)
    const cls = [el.getAttribute('class'), el.parentElement && el.parentElement.getAttribute('class')].join(' ')
    const m = fam && new RegExp('(?:' + fam.replace('-icons', '') + '|fa|bi|ti|ph|ri|mdi)[-_]([a-z0-9-]+)', 'i').exec(cls)
    if (m && !/^(icon|svg|inline|fw|lg|sm|xs)$/i.test(m[1])) return cleanName(m[1])
    const host = el.closest('a,button,li,label,[role=menuitem],[role=tab]') || el.parentElement
    return cleanName(host ? host.textContent : '')
  }
  const svgMarkup = (el) => {
    const c = el.cloneNode(true)
    c.querySelectorAll('use').forEach((u) => {
      const ref = (u.getAttribute('href') || u.getAttribute('xlink:href') || '')
      const t = ref.startsWith('#') ? document.getElementById(ref.slice(1)) : null
      if (!t) return
      if (!c.getAttribute('viewBox') && t.getAttribute('viewBox')) c.setAttribute('viewBox', t.getAttribute('viewBox'))
      const g = document.createElementNS('http://www.w3.org/2000/svg', 'g'); g.innerHTML = t.innerHTML; u.replaceWith(g)
    })
    const r = el.getBoundingClientRect()
    if (!c.getAttribute('viewBox')) c.setAttribute('viewBox', '0 0 ' + Math.round(r.width) + ' ' + Math.round(r.height))
    c.setAttribute('width', '1em'); c.setAttribute('height', '1em'); c.removeAttribute('class'); c.removeAttribute('style'); c.setAttribute('aria-hidden', 'true')
    return c.outerHTML.replace(/\s+/g, ' ')
  }
  const addAsset = (kind, key, data) => {
    const id = hashId(kind + key)
    if (!assets.has(id)) { if (assets.size >= 80) return null; assets.set(id, { id, kind, ...data }) }
    return id
  }
  const famCount = {}, styleCount = {}

  function styleOf(el, cs, pcs, rect) {
    const out = []
    const add = (k, v) => { if (v !== undefined && v !== null && v !== '') out.push(k + ':' + v) }
    const d = cs.display
    if (['flex', 'inline-flex', 'grid', 'inline-grid', 'inline-block'].includes(d)) add('display', d)
    if (d.includes('flex')) {
      if (cs.flexDirection !== 'row') add('flex-direction', cs.flexDirection)
      if (cs.flexWrap !== 'nowrap') add('flex-wrap', cs.flexWrap)
      if (!['normal', 'flex-start', 'start'].includes(cs.justifyContent)) add('justify-content', cs.justifyContent)
      if (!['normal', 'stretch'].includes(cs.alignItems)) add('align-items', cs.alignItems)
    }
    if (d.includes('grid')) {
      const cols = cs.gridTemplateColumns
      if (cols && cols !== 'none') {
        const t = cols.split(' ').map(px).map((x) => (/^[\d.]+px$/.test(x) ? Math.round(parseFloat(x)) + 'px' : x))
        add('grid-template-columns', t.every((x) => x === t[0]) && t.length > 1 ? `repeat(${t.length},${t[0]})` : t.join(' '))
      }
    }
    if ((d.includes('flex') || d.includes('grid')) && cs.rowGap !== 'normal' && cs.rowGap !== '0px') {
      add('gap', cs.rowGap === cs.columnGap ? px(cs.rowGap) : px(cs.rowGap) + ' ' + px(cs.columnGap))
    }
    if (['absolute', 'fixed', 'sticky'].includes(cs.position)) add('position', cs.position)

    const bg = toHex(cs.backgroundColor)
    const bgUrl = /url\(["']?([^"')]+)["']?\)/.exec(cs.backgroundImage)
    const bgId = !cs.backgroundImage.includes('gradient') && bgUrl && rect.width >= 8 && rect.height >= 8 ? addAsset('img', bgUrl[1], { url: bgUrl[1], w: Math.round(rect.width), h: Math.round(rect.height), name: '' }) : null
    const bgImg = cs.backgroundImage !== 'none' ? (cs.backgroundImage.includes('gradient') ? cs.backgroundImage.replace(/rgba?\([^)]+\)/g, (m) => toHex(m) || 'transparent') : bgId ? `url({{a:${bgId}}})` : 'url(img)') : null
    const bw = [cs.borderTopWidth, cs.borderRightWidth, cs.borderBottomWidth, cs.borderLeftWidth]
    const hasBorder = bw.some((w) => parseFloat(w) > 0) && cs.borderTopStyle !== 'none'
    const shadow = cs.boxShadow !== 'none' ? cs.boxShadow.replace(/rgba?\([^)]+\)/g, (m) => toHex(m) || 'transparent') : null
    const visible = !!(bg || bgImg || hasBorder || shadow)

    if (REPLACED.has(el.tagName) || visible) {
      if (rect.width > 0) add('width', Math.round(rect.width) + 'px')
      if (rect.height > 0) add('height', Math.round(rect.height) + 'px')
    } else if (cs.maxWidth !== 'none') add('max-width', px(cs.maxWidth))

    const pad = [cs.paddingTop, cs.paddingRight, cs.paddingBottom, cs.paddingLeft]
    if (pad.some((p) => parseFloat(p) > 0)) add('padding', compact4(...pad))
    const mar = [cs.marginTop, cs.marginRight, cs.marginBottom, cs.marginLeft]
    if (mar.some((m) => parseFloat(m) > 0)) add('margin', compact4(...mar))

    if (bg) add('background', bg)
    if (bgImg) add('background-image', bgImg)
    if (hasBorder) {
      const col = toHex(cs.borderTopColor) || 'transparent'
      if (bw.every((w) => w === bw[0])) add('border', `${px(bw[0])} ${cs.borderTopStyle} ${col}`)
      else bw.forEach((w, i) => { if (parseFloat(w) > 0) add('border-' + ['top', 'right', 'bottom', 'left'][i], `${px(w)} ${cs.borderTopStyle} ${toHex(cs['border' + ['Top', 'Right', 'Bottom', 'Left'][i] + 'Color']) || 'transparent'}`) })
    }
    const br = [cs.borderTopLeftRadius, cs.borderTopRightRadius, cs.borderBottomRightRadius, cs.borderBottomLeftRadius]
    if (br.some((r) => parseFloat(r) > 0)) add('border-radius', compact4(...br))
    if (shadow) add('box-shadow', shadow)
    if (cs.opacity !== '1') add('opacity', cs.opacity)
    if (!REPLACED.has(el.tagName.toUpperCase()) && ['hidden', 'auto', 'scroll', 'clip'].includes(cs.overflowX)) add('overflow', 'hidden')

    // inherited typography: only when it differs from the parent
    const diff = (k, v) => !pcs || pcs[k] !== v
    if (diff('color', cs.color)) add('color', toHex(cs.color))
    if (diff('fontFamily', cs.fontFamily)) add('font-family', firstFamily(cs.fontFamily))
    if (diff('fontSize', cs.fontSize)) add('font-size', px(cs.fontSize))
    if (diff('fontWeight', cs.fontWeight)) add('font-weight', cs.fontWeight)
    if (diff('lineHeight', cs.lineHeight) && cs.lineHeight !== 'normal') add('line-height', px(cs.lineHeight))
    if (diff('letterSpacing', cs.letterSpacing) && cs.letterSpacing !== 'normal') add('letter-spacing', px(cs.letterSpacing))
    if (diff('textAlign', cs.textAlign) && !['start', 'left'].includes(cs.textAlign)) add('text-align', cs.textAlign)
    if (diff('textTransform', cs.textTransform) && cs.textTransform !== 'none') add('text-transform', cs.textTransform)
    return out.join(';')
  }

  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')
  const attr = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;')

  // ---- theme: what the page itself uses most ----
  const T = { bg: new Map(), text: new Map(), font: new Map(), size: new Map(), radius: new Map(), border: new Map(), btn: new Map(), btnText: new Map(), link: new Map(), heading: '' }
  const bump = (m, k, n = 1) => { if (k) m.set(k, (m.get(k) || 0) + n) }
  const opaque = (c) => { const h = toHex(c); return h && h.length === 7 ? h : h && h.length === 9 && parseInt(h.slice(7), 16) >= 230 ? h.slice(0, 7) : null }
  const hsl = (hex) => { const n = parseInt(hex.slice(1), 16), r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn; return { l, s: d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1)) } }
  const vivid = (hex) => { const { l, s } = hsl(hex); return s >= 0.45 && l > 0.25 && l < 0.82 }
  const lum = (hex) => { const n = parseInt(hex.slice(1), 16); const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4) }; return 0.2126 * f(n >> 16) + 0.7152 * f((n >> 8) & 255) + 0.0722 * f(n & 255) }
  const top = (m, ok = () => true) => { let best = null, bn = 0; for (const [k, v] of m) if (v > bn && ok(k)) { best = k; bn = v } return best }
  function collect(el, cs, rect, tag) {
    const area = rect.width * rect.height
    const bg = opaque(cs.backgroundColor)
    if (bg && area > 400 && tag !== 'body' && tag !== 'html') bump(T.bg, bg, area)
    const own = Array.from(el.childNodes).reduce((n, c) => n + (c.nodeType === 3 ? c.textContent.trim().length : 0), 0)
    if (own) {
      bump(T.text, opaque(cs.color), own); bump(T.font, cs.fontFamily, own); bump(T.size, Math.round(parseFloat(cs.fontSize)), own)
      if (!T.heading && /^h[1-3]$/.test(tag)) T.heading = cs.fontFamily
      if (tag === 'a') bump(T.link, opaque(cs.color), own)
    }
    if (area >= 576 && rect.width >= 24 && rect.height >= 24) {
      const r = parseFloat(cs.borderTopLeftRadius); if (r >= 0 && r < 200) bump(T.radius, Math.round(r))
    }
    if (parseFloat(cs.borderTopWidth) > 0 && cs.borderTopStyle !== 'none') bump(T.border, opaque(cs.borderTopColor))
    if (bg && area > 300 && (tag === 'button' || el.getAttribute('role') === 'button' || /\b(btn|button)\b/i.test(el.getAttribute('class') || '')) && vivid(bg)) { bump(T.btn, bg); bump(T.btnText, opaque(cs.color) + '|' + bg) }
  }
  const mixHex = (a, b, t) => { const p = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]; const A = p(a), B = p(b); return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join('') }
  const stack = (f) => f.split(',').slice(0, 3).map((x) => x.trim()).join(', ')
  function themeOf(rootBgHex) {
    const bg = rootBgHex && rootBgHex.length >= 7 ? rootBgHex.slice(0, 7) : '#ffffff'
    const surfaceCand = top(T.bg, (c) => c !== bg && !vivid(c))
    const text = top(T.text, (c) => Math.abs(lum(c) - lum(bg)) > 0.35) || (lum(bg) > 0.5 ? '#111111' : '#f5f5f5')
    const muted = top(T.text, (c) => c !== text && Math.abs(lum(c) - lum(bg)) > 0.08 && !vivid(c)) || mixHex(text, bg, 0.45)
    const btn = top(T.btn)
    const primary = btn || top(T.bg, vivid) || top(T.link, vivid) || top(T.text, vivid) || '#5b4cf0'
    const onPrimary = (btn && [...T.btnText.keys()].map((k) => k.split('|')).find((k) => k[1] === btn && k[0] !== 'null')?.[0]) || (lum(primary) > 0.45 ? '#111111' : '#ffffff')
    const border = top(T.border, (c) => !vivid(c)) || mixHex(bg, text, 0.12)
    const radius = T.radius.size ? Math.min(32, top(T.radius, (r) => r < 200) ?? 0) : 12
    const body = top(T.font)
    const size = top(T.size, (n) => n >= 11 && n <= 24)
    return {
      colorBg: bg, colorSurface: surfaceCand || (lum(bg) > 0.9 ? '#ffffff' : mixHex(bg, lum(bg) > 0.5 ? '#ffffff' : '#000000', 0.06)),
      colorText: text, colorMuted: muted, colorPrimary: primary, colorPrimaryText: onPrimary, colorBorder: border,
      radius, ...(body ? { fontBody: stack(body), fontHeading: stack(T.heading || body) } : {}), ...(size ? { baseSize: Math.max(12, Math.min(22, size)) } : {}),
    }
  }

  let count = 0
  function build(el, pcs) {
    if (SKIP.has(el.tagName.toUpperCase()) || count > 6000) return null
    const cs = getComputedStyle(el)
    if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') return null
    const rect = el.getBoundingClientRect()
    const tag = el.tagName.toLowerCase()
    const node = { tag, style: styleOf(el, cs, pcs, rect), attrs: [], children: [], text: '' }
    count++
    collect(el, cs, rect, tag)

    if (tag === 'a' && el.getAttribute('href')) node.attrs.push(['href', el.getAttribute('href').slice(0, 80)])
    if (tag === 'img') {
      const src = el.currentSrc || el.src
      const id = src && rect.width >= 8 && rect.height >= 8 ? addAsset('img', src, { url: src, w: Math.round(rect.width), h: Math.round(rect.height), name: cleanName(el.getAttribute('alt')) }) : null
      if (id) node.attrs.push(['data-a', id])
      node.attrs.push(['alt', (el.getAttribute('alt') || '').slice(0, 60)])
      return node
    }
    if (tag === 'svg') {
      const fam = iconFamily(el)
      const markup = rect.width >= 4 && rect.height >= 4 ? svgMarkup(el) : ''
      if (markup && markup.length <= 6000 && !/<script|<foreignObject|\son\w+\s*=|javascript:/i.test(markup)) {
        const name = iconName(el, fam)
        const st = iconStyle(el)
        const id = addAsset('svg', markup, { markup, w: Math.round(rect.width), h: Math.round(rect.height), name, family: fam, style: st })
        if (id) {
          node.attrs.push(['data-a', id]); if (name) node.attrs.push(['data-name', name]); node.attrs.push(['data-size', String(Math.round(Math.max(rect.width, rect.height)))])
          if (rect.width <= 48) { const k = fam || 'unknown'; famCount[k] = (famCount[k] || 0) + 1; styleCount[st] = (styleCount[st] || 0) + 1 }
        }
      }
      return node
    }
    if (['video', 'canvas', 'picture', 'iframe'].includes(tag)) { node.tag = tag; return node }
    if (['input', 'textarea', 'select'].includes(tag)) {
      for (const a of ['type', 'placeholder']) if (el.getAttribute(a)) node.attrs.push([a, el.getAttribute(a).slice(0, 60)])
      if (el.value && tag !== 'select') node.attrs.push(['value', String(el.value).slice(0, 60)])
      return node
    }
    for (const child of el.childNodes) {
      if (child.nodeType === 3) {
        const t = child.textContent.replace(/\s+/g, ' ').trim()
        if (t) node.children.push({ text: t.length > MAX_TEXT ? t.slice(0, MAX_TEXT) + '…' : t })
      } else if (child.nodeType === 1) {
        const c = build(child, cs)
        if (c) node.children.push(c)
      }
    }
    // collapse pure wrappers: no style, no attrs, one element child
    if (!node.style && !node.attrs.length && node.children.length === 1 && node.children[0].tag) return node.children[0]
    // drop empty, invisible boxes
    if (!node.style && !node.attrs.length && !node.children.length) return null
    return node
  }

  const plain = (n) => (n.text !== undefined && !n.tag ? n.text : n.children.map(plain).join(' '))
  function ser(n, depth, maxDepth) {
    if (!n.tag) return esc(n.text)
    const attrs = n.attrs.map(([k, v]) => ` ${k}="${attr(v)}"`).join('') + (n.style ? ` style="${attr(n.style)}"` : '')
    if (!n.children.length) return ['img', 'input', 'svg', 'video', 'canvas', 'iframe', 'picture'].includes(n.tag) ? `<${n.tag}${attrs}/>` : `<${n.tag}${attrs}></${n.tag}>`
    if (depth >= maxDepth) {
      const t = plain(n).replace(/\s+/g, ' ').trim()
      return `<${n.tag}${attrs}>${esc(t.length > 90 ? t.slice(0, 90) + '…' : t)}</${n.tag}>`
    }
    return `<${n.tag}${attrs}>${n.children.map((c) => ser(c, depth + 1, maxDepth)).join('')}</${n.tag}>`
  }

  const bodyCs = getComputedStyle(document.body)
  const rootBg = toHex(getComputedStyle(document.documentElement).backgroundColor) || toHex(bodyCs.backgroundColor)
  const body = build(document.body, null) || { tag: 'body', style: '', attrs: [], children: [] }
  const shell = Object.assign(body, { tag: 'body' })
  const extra = rootBg ? 'background:' + rootBg : ''
  const rest = shell.style.replace(/(^|;)(background|width):[^;]*/g, '').replace(/^;/, '')
  shell.style = [extra, 'width:' + window.innerWidth + 'px', rest].filter(Boolean).join(';')

  let maxDepth = 40, html = ser(shell, 0, maxDepth)
  while (html.length > CHAR_BUDGET && maxDepth > 3) { maxDepth -= maxDepth > 12 ? 4 : 1; html = ser(shell, 0, maxDepth) }
  const topKey = (m) => Object.entries(m).sort((a, b) => b[1] - a[1])[0]?.[0] || ''
  const fam = topKey(famCount), sty = topKey(styleCount)
  const iconSummary = assets.size && Object.keys(famCount).length ? `${fam && fam !== 'unknown' ? fam : 'unidentified family'}${sty ? ', ' + sty : ''}` : ''
  return { html, nodes: count, maxDepth, truncated: maxDepth < 40, assets: [...assets.values()], iconFamily: iconSummary, theme: themeOf(rootBg) }
}

// Chrome's MHTML export only sees <style> text. CSS-in-JS (insertRule) and adoptedStyleSheets live in the CSSOM, so add temporary
// sibling <style> copies of those rules for the snapshot, then remove them. Never touches the page's own style elements.
export function materializeCss() {
  let n = 0
  const copy = (css, mark) => { const c = document.createElement('style'); c.setAttribute('data-pf-copy', mark); c.textContent = css; return c }
  for (const st of document.querySelectorAll('style')) {
    if (!st.textContent.trim() && st.sheet) {
      try { st.after(copy(Array.from(st.sheet.cssRules).map((r) => r.cssText).join('\n'), 'cssom')); n++ } catch {}
    }
  }
  for (const sheet of document.adoptedStyleSheets || []) {
    try { (document.head || document.documentElement).appendChild(copy(Array.from(sheet.cssRules).map((r) => r.cssText).join('\n'), 'adopted')); n++ } catch {}
  }
  return n
}
export function restoreCss() {
  document.querySelectorAll('[data-pf-copy]').forEach((n) => n.remove())
}
