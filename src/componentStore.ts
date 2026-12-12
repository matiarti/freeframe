import { useSyncExternalStore } from 'react'
import { applyOverrides, parseOverrides, stampFields } from './componentFields'
import { inferComponentKitKind } from './componentKit'
import type { ComponentLayout } from './componentLayout'
import type { ComponentControls } from './componentVariants'
import {
  applyComponentControls,
  BUTTON_CONTROLS,
  buttonComponentKit,
  featuredIconComponentKit,
  normalizeComponentParts,
  parseInstanceProps,
  usesButtonIconToggle,
  usesFaIconProps,
  ensureFaIconPart,
} from './componentVariants'
import { applyLogo, type Logo, type LogoRenderOpts } from './logos'

export type InjectComponentOpts = Pick<LogoRenderOpts, 'appearance'> & { logo: Logo | null }

export type ComponentDef = { id: string; name: string; html: string; layout?: ComponentLayout; controls?: ComponentControls }

let list: ComponentDef[] = []
let rev = 0
const listeners = new Set<() => void>()
const emit = () => { rev++; listeners.forEach((l) => l()) }

const ID_RE = /^c\d+$/

function repairComponentDef(c: ComponentDef): ComponentDef {
  let out = c
  if (out.controls?.props.length) {
    let touched = false
    const props = out.controls.props.map((p) => {
      if (p.type === 'text' && p.key === 'label' && !p.field) {
        touched = true
        return { ...p, field: 'f0' }
      }
      return p
    })
    if (touched) out = { ...out, controls: { ...out.controls!, props } }
  }
  const probe = new DOMParser().parseFromString('<!doctype html><body>' + out.html + '</body>', 'text/html')
  if (!probe.body.querySelector('[data-pf-field]') && inferComponentKitKind(out.html, out.name)) {
    out = { ...out, html: stampFields(out.html) }
  }
  if (out.controls?.props.some((p) => p.key === 'icon' && p.type === 'boolean')) {
    const have = new Set(out.controls.props.map((p) => p.key))
    const missing = BUTTON_CONTROLS.props.filter((p) => (p.key === 'iconName' || p.key === 'iconStyle') && !have.has(p.key))
    if (missing.length) {
      out = { ...out, controls: { ...out.controls, props: [...out.controls.props, ...missing] } }
    }
  }
  return out
}

export const componentStore = {
  list: () => list,
  get: (id: string) => {
    const c = list.find((x) => x.id === id)
    return c ? repairComponentDef(c) : undefined
  },
  subscribe(l: () => void) {
    listeners.add(l)
    return () => listeners.delete(l)
  },
  hydrate(saved: ComponentDef[] | undefined) {
    list = Array.isArray(saved)
      ? saved.filter((c) => c && ID_RE.test(c.id) && typeof c.html === 'string').map(repairComponentDef)
      : []
    rev++
    emit()
  },
  snapshot: () => list.map((c) => ({ ...c })),
  nextId(extra: string[] = []) {
    const used = new Set([...list.map((c) => c.id), ...extra])
    let n = 1
    while (used.has('c' + n)) n++
    return 'c' + n
  },
  upsert(c: ComponentDef) {
    const i = list.findIndex((x) => x.id === c.id)
    const repaired = repairComponentDef(c)
    const row: ComponentDef = {
      id: repaired.id,
      name: repaired.name.slice(0, 60) || repaired.id,
      html: stampFields(repaired.html),
      ...(repaired.layout ? { layout: repaired.layout } : {}),
      ...(repaired.controls ? { controls: repaired.controls } : {}),
    }
    if (i >= 0) list = [...list.slice(0, i), row, ...list.slice(i + 1)]
    else list = [...list, row]
    emit()
  },
  setLayout(id: string, layout: ComponentLayout) {
    const c = list.find((x) => x.id === id)
    if (c) componentStore.upsert({ ...c, layout })
  },
  setHtml(id: string, html: string) {
    const c = list.find((x) => x.id === id)
    if (!c) return
    componentStore.upsert({ ...c, html })
  },
  rename(id: string, name: string) {
    const c = list.find((x) => x.id === id)
    if (c) componentStore.upsert({ ...c, name })
  },
  remove(id: string) {
    list = list.filter((c) => c.id !== id)
    emit()
  },
}

export const useComponents = () => useSyncExternalStore(componentStore.subscribe, () => rev)

export function instanceTag(id: string) {
  return `<div data-pf-comp="${id}"></div>`
}

const LAYOUT_ATTRS = ['width', 'height', 'align', 'valign', 'style', 'class', 'role', 'cellpadding', 'cellspacing', 'border', 'bgcolor', 'colspan', 'rowspan']
const BLOCKY = new Set(['TABLE', 'THEAD', 'TBODY', 'TFOOT', 'TR', 'TD', 'TH', 'FOOTER', 'HEADER', 'SECTION', 'DIV'])

/** Slot element for a new instance — match email/table layout instead of a bare shrinking div. */
export function createComponentSlot(doc: Document, id: string, prototype?: Element | null, multi = false): HTMLElement {
  if (prototype && !multi && prototype.tagName !== 'BODY') {
    const el = doc.createElement(prototype.tagName.toLowerCase()) as HTMLElement
    el.setAttribute('data-pf-comp', id)
    inheritLayoutAttrs(el, prototype)
    return el
  }
  const el = doc.createElement('div')
  el.setAttribute('data-pf-comp', id)
  inheritLayoutAttrs(el, prototype)
  return el
}

export function inheritLayoutAttrs(el: HTMLElement, ref: Element | null | undefined) {
  if (ref) {
    for (const a of LAYOUT_ATTRS) {
      const v = ref.getAttribute(a)
      if (v) el.setAttribute(a, v)
    }
  }
  const style = el.getAttribute('style') || ''
  if (!el.hasAttribute('width') && !/\bwidth\s*:/i.test(style) && (!ref || BLOCKY.has(ref.tagName))) {
    el.style.width = '100%'
  }
}

/** Fill a slot without nesting duplicate wrappers (e.g. footer inside footer). */
export function fillComponentSlot(slot: Element, html: string) {
  const doc = slot.ownerDocument
  if (!doc) {
    slot.innerHTML = html
    return
  }
  const t = doc.createElement('template')
  t.innerHTML = html.trim()
  const roots = Array.from(t.content.children)
  if (roots.length === 1 && roots[0].tagName === slot.tagName) {
    const root = roots[0]
    slot.innerHTML = root.innerHTML
    for (const attr of Array.from(root.attributes)) {
      const name = attr.name
      if (name === 'data-pf-comp' || name === 'data-pf-override' || name.startsWith('data-pf-field')) continue
      slot.setAttribute(name, attr.value)
    }
    return
  }
  if (roots.length === 1 && slot.tagName === 'DIV' && BLOCKY.has(roots[0].tagName)) {
    inheritLayoutAttrs(slot as HTMLElement, roots[0])
    slot.innerHTML = roots[0].outerHTML
    return
  }
  slot.innerHTML = html
}

export function injectComponentSlots(doc: Document, logoOpts?: InjectComponentOpts) {
  doc.querySelectorAll('[data-pf-comp]').forEach((slot) => {
    const id = slot.getAttribute('data-pf-comp')
    if (!id) return
    const c = componentStore.get(id)
    if (c) {
      const html = logoOpts ? applyLogo(c.html, logoOpts.logo, { appearance: logoOpts.appearance }) : c.html
      fillComponentSlot(slot, html)
      if (c.controls && usesButtonIconToggle(c.controls)) {
        normalizeComponentParts(slot, buttonComponentKit().html)
      } else if (c.controls?.preset !== 'email-banner' && c.controls && usesFaIconProps(c.controls)) {
        ensureFaIconPart(slot, featuredIconComponentKit().html)
      }
      if (c.controls) {
        const props = parseInstanceProps(slot.getAttribute('data-pf-props'), c.controls)
        applyComponentControls(slot, c.controls, props)
      }
      applyOverrides(slot, parseOverrides(slot.getAttribute('data-pf-override')))
    } else slot.innerHTML = `<span style="font:12px system-ui;color:var(--color-muted)">Missing component ${id}</span>`
  })
}