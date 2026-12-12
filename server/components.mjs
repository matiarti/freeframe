import { parse } from 'node-html-parser'

const FIELD_RE = /^f\d+$/
const ID_RE = /^c\d+$/

function parseOverrides(raw) {
  if (!raw?.trim()) return {}
  try {
    const o = JSON.parse(raw)
    const out = {}
    for (const [k, v] of Object.entries(o)) {
      if (FIELD_RE.test(k) && typeof v === 'string' && v !== '') out[k] = v
    }
    return out
  } catch {
    return {}
  }
}

function applyOverrides(root, overrides) {
  for (const [field, text] of Object.entries(overrides)) {
    const el = root.querySelector(`[data-pf-field="${field}"]`)
    if (el && !el.childNodes.some((n) => n.nodeType === 1)) el.set_content(text)
  }
}

const LAYOUT_ATTRS = ['width', 'height', 'align', 'valign', 'style', 'class', 'role', 'cellpadding', 'cellspacing', 'border', 'bgcolor', 'colspan', 'rowspan']
const BLOCKY = new Set(['TABLE', 'THEAD', 'TBODY', 'TFOOT', 'TR', 'TD', 'TH', 'FOOTER', 'HEADER', 'SECTION', 'DIV'])

function inheritLayoutAttrs(el, ref) {
  if (!ref) return
  for (const a of LAYOUT_ATTRS) {
    const v = ref.getAttribute(a)
    if (v) el.setAttribute(a, v)
  }
  const style = el.getAttribute('style') || ''
  if (!el.hasAttribute('width') && !/\bwidth\s*:/i.test(style) && BLOCKY.has(ref.tagName)) {
    el.setAttribute('style', [style, 'width:100%'].filter(Boolean).join(';'))
  }
}

function fillComponentSlot(slot, html) {
  const trimmed = String(html || '').trim()
  if (!trimmed) return
  const wrapped = parse(`<root>${trimmed}</root>`)
  const roots = wrapped.querySelector(':root')?.childNodes.filter((n) => n.nodeType === 1) || []
  if (roots.length === 1 && roots[0].tagName === slot.tagName) {
    const root = roots[0]
    slot.set_content(root.innerHTML)
    for (const [name, value] of Object.entries(root.attributes || {})) {
      if (name === 'data-pf-comp' || name === 'data-pf-override' || name.startsWith('data-pf-field')) continue
      slot.setAttribute(name, value)
    }
    return
  }
  if (roots.length === 1 && slot.tagName === 'DIV' && BLOCKY.has(roots[0].tagName)) {
    inheritLayoutAttrs(slot, roots[0])
    slot.set_content(roots[0].outerHTML)
    return
  }
  slot.set_content(trimmed)
}

/** @param {Map<string, {id:string,name:string,html:string}> | Record<string,{html:string}>} comps */
export function expandComponentsInHtml(html, comps) {
  if (!html?.trim() || !comps) return html
  const map = comps instanceof Map ? comps : new Map(Object.entries(comps).map(([id, c]) => [id, { id, name: id, html: c.html }]))
  if (!map.size) return html
  const full = /^\s*(<!doctype|<html)/i.test(html)
  const hadBody = /^\s*<body[\s>]/i.test(html)
  const doc = parse(full || hadBody ? html : `<body>${html}</body>`, { comment: true })
  const body = doc.querySelector('body') || doc
  body.querySelectorAll('[data-pf-comp]').forEach((slot) => {
    const id = slot.getAttribute('data-pf-comp')
    if (!id) return
    const c = map.get(id)
    if (c?.html) {
      fillComponentSlot(slot, c.html)
      applyOverrides(slot, parseOverrides(slot.getAttribute('data-pf-override')))
    }
  })
  if (full) return '<!doctype html>' + doc.outerHTML
  if (hadBody) return (doc.querySelector('head')?.innerHTML || '') + body.outerHTML
  return body.innerHTML
}

export function normalizeComponents(list) {
  const store = new Map()
  if (!Array.isArray(list)) return store
  for (const c of list) {
    if (!c || !ID_RE.test(c.id) || typeof c.html !== 'string') continue
    store.set(c.id, {
      id: c.id,
      name: String(c.name || c.id).slice(0, 60),
      html: c.html,
      ...(c.controls ? { controls: c.controls } : {}),
    })
  }
  return store
}