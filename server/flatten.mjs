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
    const bgImg = cs.backgroundImage !== 'none' ? (cs.backgroundImage.includes('gradient') ? cs.backgroundImage.replace(/rgba?\([^)]+\)/g, (m) => toHex(m) || 'transparent') : 'url(img)') : null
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

  let count = 0
  function build(el, pcs) {
    if (SKIP.has(el.tagName.toUpperCase()) || count > 6000) return null
    const cs = getComputedStyle(el)
    if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') return null
    const rect = el.getBoundingClientRect()
    const tag = el.tagName.toLowerCase()
    const node = { tag, style: styleOf(el, cs, pcs, rect), attrs: [], children: [], text: '' }
    count++

    if (tag === 'a' && el.getAttribute('href')) node.attrs.push(['href', el.getAttribute('href').slice(0, 80)])
    if (tag === 'img') { node.attrs.push(['alt', (el.getAttribute('alt') || '').slice(0, 60)]); return node }
    if (['svg', 'video', 'canvas', 'picture', 'iframe'].includes(tag)) { node.tag = tag === 'svg' ? 'svg' : tag; return node }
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
  return { html, nodes: count, maxDepth, truncated: maxDepth < 40 }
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
