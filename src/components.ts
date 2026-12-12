import type { Editor, TLShapeId } from 'tldraw'
import type { HtmlFrameShape } from './HtmlFrameShape'
import { fieldDefaultText, parseOverrides, renderWithOverrides, serializeOverrides, stampFields } from './componentFields'
import { componentStore, createComponentSlot, fillComponentSlot, injectComponentSlots } from './componentStore'
import { commit, iframes, inspect, liveEl, sourceSelectableElements } from './inspect'
import { bakeLiveStylesOntoSource } from './foundationApply'
import { layoutFromElement, mergeLayoutIntoMasterHtml, type ComponentLayout } from './componentLayout'
import {
  controlsMismatch,
  inferComponentKitKind,
  mergeEmailBannerKitParts,
  mergeEmailButtonKitParts,
  mergeFeaturedIconKitParts,
  type ComponentKitKind,
} from './componentKit'
import {
  emailButtonComponentKit,
  emailShellComponentKit,
} from './emailComponentKits'
import {
  buttonComponentKit,
  defaultPropValues,
  emailBannerComponentKit,
  featuredIconComponentKit,
  parseInstanceProps,
  serializeInstanceProps,
  textPropField,
  type ComponentControls,
} from './componentVariants'
import { brandStore } from './logos'
import { tokenStore } from './tokens'

export type { ComponentDef } from './componentStore'
export { componentStore, injectComponentSlots, instanceTag, useComponents } from './componentStore'

function liveSlotForSourceIndex(doc: Document, srcEls: Element[], idx: number): Element | null {
  const byPf = doc.querySelector(`[data-pf="${idx}"]`)
  if (byPf?.hasAttribute('data-pf-comp')) return byPf
  const compIdxs = srcEls.map((e, i) => (e.hasAttribute('data-pf-comp') ? i : -1)).filter((i) => i >= 0)
  const pos = compIdxs.indexOf(idx)
  if (pos < 0) return null
  const liveComps = doc.querySelectorAll('[data-pf-comp]')
  return liveComps[pos] ?? null
}

/** Copy instance attrs from saved html onto the live iframe, then re-inject masters + variant props. */
export function syncFrameComponentInjection(editor: Editor, frame: string, onlySlotIndex?: number) {
  const shape = editor.getShape(frame as TLShapeId) as HtmlFrameShape | undefined
  const doc = iframes.get(frame)?.contentDocument
  if (!shape || !doc) return
  const srcEls = sourceSelectableElements(shape.props.html)
  const syncOne = (idx: number) => {
    const src = srcEls[idx]
    if (!src?.hasAttribute('data-pf-comp')) return
    const live = liveSlotForSourceIndex(doc, srcEls, idx)
    if (!live) return
    if (src.hasAttribute('data-pf-props')) live.setAttribute('data-pf-props', src.getAttribute('data-pf-props')!)
    else live.removeAttribute('data-pf-props')
    if (src.hasAttribute('data-pf-override')) live.setAttribute('data-pf-override', src.getAttribute('data-pf-override')!)
    else live.removeAttribute('data-pf-override')
  }
  if (onlySlotIndex != null) syncOne(onlySlotIndex)
  else srcEls.forEach((_, idx) => syncOne(idx))
  const tokens = tokenStore.get()
  injectComponentSlots(doc, { logo: brandStore.get().logo, appearance: tokens.appearance })
  inspect.bump()
}
export { parseOverrides } from './componentFields'

const isRoot = (e: Element) => e.tagName === 'BODY'
const pick = (els: Element[], sel: number[]) => sel.map((i) => els[i]).filter((e): e is Element => !!e && !isRoot(e))
const topOnly = (nodes: Element[]) => nodes.filter((e) => !nodes.some((o) => o !== e && o.contains(e)))

function captureLiveMaster(frame: string, indices: number[], tokens: ReturnType<typeof tokenStore.get>): { html: string; layout?: ComponentLayout } | null {
  const parts: string[] = []
  let layout: ComponentLayout | undefined
  for (const i of indices) {
    const live = liveEl(frame, i)
    if (!live) continue
    const clone = live.cloneNode(true) as HTMLElement
    bakeLiveStylesOntoSource(clone, live, tokens)
    parts.push(clone.outerHTML)
    if (!layout) layout = layoutFromElement(live, tokens)
  }
  if (!parts.length) return null
  let html = parts.join('\n')
  if (layout) html = mergeLayoutIntoMasterHtml(html, layout, tokens)
  return { html: stampFields(html), layout }
}

export function createFromSelection(editor: Editor, frame: string, sel: number[], name: string): string | null {
  const shape = editor.getShape(frame as TLShapeId) as HtmlFrameShape | undefined
  if (!shape || !sel.length) return null
  const id = componentStore.nextId()
  const compName = name.trim() || id
  const tokens = tokenStore.get()

  if (shape.props.raw) {
    const cap = captureLiveMaster(frame, sel, tokens)
    if (!cap) return null
    componentStore.upsert({ id, name: compName, html: cap.html, layout: cap.layout })
    ensureComponentControls(id)
    inspect.bump()
    return id
  }

  let made = false
  commit(editor, frame, (els) => {
    const nodes = topOnly(pick(els, sel))
    if (!nodes.length) return []
    let layout: ComponentLayout | undefined
    for (const node of nodes) {
      const i = els.indexOf(node)
      const live = i >= 0 ? liveEl(frame, i) : null
      if (live) {
        bakeLiveStylesOntoSource(node as HTMLElement, live, tokens)
        if (!layout) layout = layoutFromElement(live, tokens)
      }
    }
    let captured = nodes.map((n) => n.outerHTML).join('\n')
    if (layout) captured = mergeLayoutIntoMasterHtml(captured, layout, tokens)
    componentStore.upsert({ id, name: compName, html: stampFields(captured), layout })
    ensureComponentControls(id)
    if (nodes.length === 1) {
      const slot = nodes[0] as HTMLElement
      slot.setAttribute('data-pf-comp', id)
      made = true
      return [slot]
    }
    const slot = createComponentSlot(nodes[0].ownerDocument, id, nodes[0], true)
    nodes[0].before(slot)
    nodes.forEach((n) => n.remove())
    made = true
    return [slot]
  })
  return made ? id : null
}

export function setInstanceField(editor: Editor, frame: string, slotIndex: number, fieldId: string, value: string) {
  commit(editor, frame, (els) => {
    const slot = els[slotIndex] as HTMLElement | undefined
    if (!slot?.hasAttribute('data-pf-comp')) return []
    const compId = slot.getAttribute('data-pf-comp')!
    const master = componentStore.get(compId)?.html || ''
    const o = parseOverrides(slot.getAttribute('data-pf-override'))
    if (value === fieldDefaultText(master, fieldId)) delete o[fieldId]
    else o[fieldId] = value
    const ser = serializeOverrides(o)
    if (ser === '{}') slot.removeAttribute('data-pf-override')
    else slot.setAttribute('data-pf-override', ser)
    return [slot]
  })
  syncFrameComponentInjection(editor, frame)
}

export function resetInstanceField(editor: Editor, frame: string, slotIndex: number, fieldId: string) {
  commit(editor, frame, (els) => {
    const slot = els[slotIndex] as HTMLElement | undefined
    if (!slot?.hasAttribute('data-pf-comp')) return []
    const o = parseOverrides(slot.getAttribute('data-pf-override'))
    delete o[fieldId]
    const ser = serializeOverrides(o)
    if (ser === '{}') slot.removeAttribute('data-pf-override')
    else slot.setAttribute('data-pf-override', ser)
    return [slot]
  })
  syncFrameComponentInjection(editor, frame)
}

export function insertInstance(editor: Editor, frame: string, compId: string, sel: number[]) {
  if (!componentStore.get(compId)) return
  commit(editor, frame, (els) => {
    const doc = els[0]?.ownerDocument
    if (!doc) return []
    const anchor = sel.length === 1 && els[sel[0]] && !isRoot(els[sel[0]]) ? els[sel[0]] : null
    const master = componentStore.get(compId)?.html || ''
    const protoDoc = new DOMParser().parseFromString('<!doctype html><body>' + master + '</body>', 'text/html')
    const protoRoot = protoDoc.body.firstElementChild
    const slot = createComponentSlot(doc, compId, protoRoot ?? anchor, true)
    if (anchor) anchor.after(slot)
    else {
      const body = els.find((e) => e.tagName === 'BODY')
      if (body) body.append(slot)
      else if (els.length) els[els.length - 1].after(slot)
      else return []
    }
    return [slot]
  })
}

export function setInstanceProp(editor: Editor, frame: string, slotIndex: number, controls: ComponentControls, values: Record<string, string | boolean>) {
  const merged = { ...defaultPropValues(controls), ...values }
  commit(editor, frame, (els) => {
    const slot = els[slotIndex] as HTMLElement | undefined
    if (!slot?.hasAttribute('data-pf-comp')) return []
    const ser = serializeInstanceProps(merged)
    if (ser === '{}') slot.removeAttribute('data-pf-props')
    else slot.setAttribute('data-pf-props', ser)
    const compId = slot.getAttribute('data-pf-comp')!
    const master = componentStore.get(compId)?.html || ''
    const o = parseOverrides(slot.getAttribute('data-pf-override'))
    for (const p of controls.props) {
      const field = textPropField(p)
      if (!field) continue
      const v = merged[p.key]
      if (typeof v !== 'string') continue
      if (v === fieldDefaultText(master, field)) delete o[field]
      else o[field] = v
    }
    const oSer = serializeOverrides(o)
    if (oSer === '{}') slot.removeAttribute('data-pf-override')
    else slot.setAttribute('data-pf-override', oSer)
    return [slot]
  })
  syncFrameComponentInjection(editor, frame, slotIndex)
}

export function instancePropValues(slot: HTMLElement | null | undefined, controls: ComponentControls | undefined) {
  if (!controls) return {}
  return parseInstanceProps(slot?.getAttribute('data-pf-props'), controls)
}

export function instancePropValuesFromSource(
  html: string,
  slotIndex: number,
  controls: ComponentControls | undefined,
) {
  if (!controls) return {}
  const slot = sourceSelectableElements(html)[slotIndex]
  if (!slot?.hasAttribute('data-pf-comp')) return defaultPropValues(controls)
  const vals = parseInstanceProps(slot.getAttribute('data-pf-props'), controls)
  const overrides = parseOverrides(slot.getAttribute('data-pf-override'))
  for (const p of controls.props) {
    const field = textPropField(p)
    if (field && overrides[field] != null) vals[p.key] = overrides[field]
  }
  return vals
}

export function createButtonSystemComponent(name = 'Button'): string {
  const id = componentStore.nextId()
  const kit = buttonComponentKit()
  componentStore.upsert({ id, name, html: kit.html, controls: kit.controls, layout: undefined })
  return id
}

export function createEmailButtonComponent(name = 'Email CTA'): string {
  const id = componentStore.nextId()
  const kit = emailButtonComponentKit()
  componentStore.upsert({ id, name, html: kit.html, controls: kit.controls, layout: undefined })
  return id
}

export { attachEmailCopyControls, looksLikeLegacyEmailButton, upgradeLegacyEmailButton } from './emailUpgrade'

export function createEmailShellComponent(name = 'Email shell'): string {
  const id = componentStore.nextId()
  const kit = emailShellComponentKit()
  componentStore.upsert({ id, name, html: kit.html, controls: kit.controls, layout: undefined })
  return id
}

function mergeButtonKitParts(html: string, kitHtml: string): string {
  const doc = new DOMParser().parseFromString('<!doctype html><body>' + html + '</body>', 'text/html')
  const kitDoc = new DOMParser().parseFromString('<!doctype html><body>' + kitHtml + '</body>', 'text/html')
  const root = doc.body.firstElementChild
  const kitRoot = kitDoc.body.firstElementChild
  if (!root || !kitRoot) return html
  const insertBeforeRef = (): ChildNode | null => {
    const field = root.querySelector('[data-pf-field]')
    if (field instanceof Element) {
      let el: Element | null = field
      while (el && el.parentElement !== root) el = el.parentElement
      if (el?.parentElement === root) return el
    }
    return root.firstChild
  }
  for (const part of ['spinner', 'icon'] as const) {
    const existing = root.querySelector(`[data-pf-part="${part}"]`)
    const template = kitRoot.querySelector(`[data-pf-part="${part}"]`)
    if (!template) continue
    if (!existing) {
      root.insertBefore(template.cloneNode(true), insertBeforeRef())
      continue
    }
    if (part === 'icon') {
      if (existing.tagName !== 'I') existing.replaceWith(template.cloneNode(true))
      else {
        existing.className = template.className
        for (const attr of ['style', 'hidden', 'aria-hidden']) {
          const v = template.getAttribute(attr)
          if (v == null) existing.removeAttribute(attr)
          else existing.setAttribute(attr, v)
        }
      }
    }
  }
  return doc.body.innerHTML
}

function kitForKind(kind: ComponentKitKind) {
  if (kind === 'featured-icon') return featuredIconComponentKit()
  if (kind === 'email-banner') return emailBannerComponentKit()
  if (kind === 'email-button') return emailButtonComponentKit()
  if (kind === 'email-shell') return emailShellComponentKit()
  return buttonComponentKit()
}

export function attachComponentControls(
  id: string,
  mode: 'preserve' | 'replace' = 'preserve',
  kind?: ComponentKitKind,
): ComponentKitKind | null {
  const c = componentStore.get(id)
  if (!c) return null
  const resolved = kind ?? inferComponentKitKind(c.html, c.name)
  if (!resolved) return null
  const kit = kitForKind(resolved)
  if (mode === 'replace') {
    componentStore.upsert({ ...c, html: kit.html, controls: kit.controls })
    return resolved
  }
  let html =
    resolved === 'featured-icon'
      ? mergeFeaturedIconKitParts(c.html, kit.html)
      : resolved === 'email-banner'
        ? mergeEmailBannerKitParts(c.html, kit.html)
        : resolved === 'email-button'
          ? mergeEmailButtonKitParts(c.html, kit.html)
          : mergeButtonKitParts(c.html, kit.html)
  if (resolved === 'button') {
    const doc = new DOMParser().parseFromString('<!doctype html><body>' + html + '</body>', 'text/html')
    const root = doc.body.firstElementChild as HTMLElement | null
    if (root && !root.hasAttribute('data-pf-root')) root.setAttribute('data-pf-root', '1')
    html = doc.body.innerHTML
  }
  componentStore.upsert({ ...c, html, controls: kit.controls })
  return resolved
}

/** Attach variant props when a master has none (or the wrong kit), inferred from name/HTML. Returns whether the store was updated. */
export function ensureComponentControls(id: string): boolean {
  const c = componentStore.get(id)
  if (!c) return false
  const kind = inferComponentKitKind(c.html, c.name)
  if (!kind) return false
  if (c.controls && !controlsMismatch(c.html, c.name, c.controls)) return false
  return attachComponentControls(id, 'preserve', kind) != null
}

export function attachButtonControls(id: string, mode: 'preserve' | 'replace' = 'preserve') {
  attachComponentControls(id, mode, 'button')
}

export function applyButtonKitToComponent(id: string) {
  attachComponentControls(id, 'replace', 'button')
}

export function placeComponentOnFrame(editor: Editor, frame: string, compId: string): boolean {
  const shape = editor.getShape(frame as TLShapeId) as HtmlFrameShape | undefined
  if (!shape || shape.type !== 'html-frame' || shape.props.raw) return false
  if (!componentStore.get(compId)) return false
  insertInstance(editor, frame, compId, [])
  inspect.enter(frame)
  inspect.bump()
  return true
}

export function detachInstance(editor: Editor, frame: string, index: number) {
  commit(editor, frame, (els) => {
    const e = els[index] as HTMLElement | undefined
    if (!e?.hasAttribute('data-pf-comp')) return e ? [e] : []
    const id = e.getAttribute('data-pf-comp')!
    const c = componentStore.get(id)
    const baked = c ? renderWithOverrides(c.html, parseOverrides(e.getAttribute('data-pf-override'))) : e.innerHTML
    fillComponentSlot(e, baked)
    e.removeAttribute('data-pf-comp')
    e.removeAttribute('data-pf-override')
    e.removeAttribute('data-pf-props')
    e.querySelectorAll('[data-pf-field]').forEach((n) => n.removeAttribute('data-pf-field'))
    return [e]
  })
}