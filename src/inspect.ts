import { useSyncExternalStore } from 'react'
import type { Editor, TLShapeId } from 'tldraw'
import type { HtmlFrameShape } from './HtmlFrameShape'
import { componentStore } from './componentStore'

/*
 * Element selection inside frames.
 *
 * Every selectable element of a frame's SOURCE html gets a number: its position in document order (data-pf="n").
 * The number is stamped when the frame is rendered, so the live iframe (same-origin, scripts still disabled) and the
 * source html always agree on what "element 7" is. Edits are applied to the source (placeholders like {{a:ID}} survive)
 * and written back to the shape, so tldraw's undo/redo, saving and the AI all see them.
 */

const SKIP = new Set(['STYLE', 'SCRIPT', 'NOSCRIPT', 'TEMPLATE', 'META', 'LINK', 'TITLE', 'BASE'])

type Parsed = { doc: Document; full: boolean; hadBody: boolean }

function parseSource(html: string): Parsed {
  const full = /^\s*(<!doctype|<html)/i.test(html)
  const hadBody = /^\s*<body[\s>]/i.test(html)
  const doc = new DOMParser().parseFromString(full ? html : '<!doctype html>' + (hadBody ? html : '<body>' + html), 'text/html')
  return { doc, full, hadBody }
}

/** Selectable elements in document order. Inline <svg> icons are atoms; <style>/<script> never show up. */
function elementsOf(p: Parsed): Element[] {
  const out: Element[] = []
  const rec = (el: Element) => {
    if (SKIP.has(el.tagName)) return
    out.push(el)
    if (el.localName === 'svg') return
    for (const c of Array.from(el.children)) rec(c)
  }
  if (p.full || p.hadBody) rec(p.doc.body)
  else for (const c of Array.from(p.doc.body.children)) rec(c)
  return out
}

function serialize(p: Parsed): string {
  if (p.full) return '<!doctype html>' + p.doc.documentElement.outerHTML
  if (p.hadBody) return p.doc.head.innerHTML + p.doc.body.outerHTML
  return p.doc.body.innerHTML
}

const cache = new Map<string, string>()
/** The html to render: same markup with data-pf="n" on every selectable element. */
export function annotate(html: string): string {
  const hit = cache.get(html)
  if (hit !== undefined) return hit
  const p = parseSource(html)
  elementsOf(p).forEach((e, i) => e.setAttribute('data-pf', String(i)))
  const out = serialize(p)
  if (cache.size > 24) cache.delete(cache.keys().next().value as string)
  cache.set(html, out)
  return out
}

/** Run a change against the source html. `fn` returns the elements to keep selected. */
export function edit(html: string, fn: (els: Element[]) => Element[] | void): { html: string; sel: number[] } {
  const p = parseSource(html)
  const keep = fn(elementsOf(p)) || []
  const after = elementsOf(p)
  return { html: serialize(p), sel: keep.map((e) => after.indexOf(e)).filter((i) => i >= 0) }
}

export function snippet(html: string, i: number): string {
  return elementsOf(parseSource(html))[i]?.outerHTML || ''
}

/** Selectable elements in saved frame html (same order as `data-pf` in the live iframe). */
export function sourceSelectableElements(html: string): Element[] {
  return elementsOf(parseSource(annotate(html)))
}

// ---- store -----------------------------------------------------------------------------------------------------------

export type Insp = { frame: string | null; sel: number[]; hover: number | null; compField: string | null; hoverField: string | null; ver: number }
let state: Insp = { frame: null, sel: [], hover: null, compField: null, hoverField: null, ver: 0 }
const subs = new Set<() => void>()
const emit = () => subs.forEach((l) => l())

export const inspect = {
  get: () => state,
  set(p: Partial<Insp>) { state = { ...state, ...p }; emit() },
  /** the iframe (re)loaded or the tree changed: re-read the live DOM */
  bump() { state = { ...state, ver: state.ver + 1 }; emit() },
  enter(frame: string) { if (state.frame !== frame) state = { ...state, frame, sel: [], hover: null, compField: null, hoverField: null }; emit() },
  exit() { if (state.frame) { state = { ...state, frame: null, sel: [], hover: null, compField: null, hoverField: null }; emit() } },
  subscribe(l: () => void) { subs.add(l); return () => { subs.delete(l) } },
}
export const useInspect = () => useSyncExternalStore(inspect.subscribe, inspect.get)

export const iframes = new Map<string, HTMLIFrameElement>()

// ---- reading the live frame ------------------------------------------------------------------------------------------

export const liveEl = (frame: string | null, i: number): HTMLElement | null =>
  (frame && (iframes.get(frame)?.contentDocument?.querySelector(`[data-pf="${i}"]`) as HTMLElement | null)) || null

export const liveCompField = (frame: string | null, slotIndex: number, fieldId: string): HTMLElement | null => {
  const hit = liveEl(frame, slotIndex)
  if (!hit) return null
  const scope = hit.hasAttribute('data-pf-comp') ? hit : (hit.closest('[data-pf-comp]') as HTMLElement | null) ?? hit
  return (scope.querySelector(`[data-pf-field="${CSS.escape(fieldId)}"]`) as HTMLElement | null) || null
}

export type LNode = { i: number; tag: string; label: string; hidden: boolean; kids: LNode[] }

export function describe(el: HTMLElement): string {
  const cls = (typeof el.className === 'string' ? el.className : '').trim().split(/\s+/)[0]
  const ident = el.id ? `#${el.id}` : cls ? `.${cls}` : ''
  const text = el.children.length === 0 ? (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 28) : ''
  return text ? `${el.localName} “${text}”` : el.localName + ident
}

export function liveTree(frame: string | null): LNode[] {
  const body = iframes.get(frame || '')?.contentDocument?.body
  if (!body) return []
  const build = (el: HTMLElement): LNode => ({
    i: Number(el.dataset.pf), tag: el.localName, label: describe(el), hidden: el.style.display === 'none',
    kids: el.localName === 'svg' ? [] : collect(el),
  })
  const collect = (el: Element): LNode[] => Array.from(el.children).flatMap((c) => (c as HTMLElement).dataset?.pf != null ? [build(c as HTMLElement)] : collect(c))
  return body.dataset.pf != null ? [build(body)] : collect(body)
}

export type FocusPayload = {
  frame: string
  frameTitle: string
  label: string
  html: string
  /** Frame is likely a variant sheet (e.g. "Button component – foundation"), not a single control. */
  referenceFrame?: boolean
  componentId?: string
  componentName?: string
}

export function getFocus(editor: Editor): FocusPayload | null {
  const s = inspect.get()
  if (!s.frame || s.sel.length !== 1) return null
  const shape = editor.getShape(s.frame as TLShapeId) as HtmlFrameShape | undefined
  const el = liveEl(s.frame, s.sel[0])
  if (!shape || !el) return null
  const frameTitle = shape.props.title || ''
  const referenceFrame = /\b(button|component|foundation|token)\b/i.test(frameTitle)
  const compId = el.getAttribute('data-pf-comp') || undefined
  const master = compId ? componentStore.get(compId) : undefined
  return {
    frame: shape.props.fid,
    frameTitle,
    label: describe(el),
    html: compId && master?.html ? master.html : snippet(shape.props.html, s.sel[0]),
    ...(referenceFrame ? { referenceFrame: true } : {}),
    ...(compId ? { componentId: compId, componentName: master?.name } : {}),
  }
}

// ---- editing ---------------------------------------------------------------------------------------------------------

export function commit(editor: Editor, frame: string, fn: (els: Element[]) => Element[] | void) {
  const shape = editor.getShape(frame as TLShapeId) as HtmlFrameShape | undefined
  if (!shape) return
  const r = edit(shape.props.html, fn)
  if (r.html !== shape.props.html) editor.markHistoryStoppingPoint('edit element') // one undo step per edit
  if (r.html !== shape.props.html) editor.updateShape({ id: shape.id, type: 'html-frame', props: { html: r.html } } as any)
  inspect.set({ sel: r.sel })
  if (r.html !== shape.props.html) inspect.bump()
}

const isRoot = (e: Element) => e.tagName === 'BODY'
const pick = (els: Element[], sel: number[]) => sel.map((i) => els[i]).filter((e): e is Element => !!e && !isRoot(e))
/** drop elements that live inside another selected element (they move/delete with it anyway) */
const top = (list: Element[]) => list.filter((e) => !list.some((o) => o !== e && o.contains(e)))

export const ops = {
  remove: (sel: number[]) => (els: Element[]) => { top(pick(els, sel)).forEach((e) => e.remove()); return [] },
  duplicate: (sel: number[]) => (els: Element[]) => top(pick(els, sel)).map((e) => { const c = e.cloneNode(true) as Element; e.after(c); return c }),
  hide: (sel: number[], hidden: boolean) => (els: Element[]) => {
    const list = pick(els, sel) as HTMLElement[]
    for (const e of list) {
      if (hidden) { e.setAttribute('data-pf-d', e.style.display); e.style.display = 'none' }
      else { const d = e.getAttribute('data-pf-d') || ''; e.removeAttribute('data-pf-d'); if (d) e.style.display = d; else e.style.removeProperty('display'); if (!e.getAttribute('style')) e.removeAttribute('style') }
    }
    return list
  },
  /** move one element before/after/inside another */
  move: (from: number, to: number, where: 'before' | 'after' | 'inside') => (els: Element[]) => {
    const a = els[from], b = els[to]
    if (!a || !b || isRoot(a) || a === b || a.contains(b)) return a ? [a] : []
    if (where === 'inside') b.append(a)
    else if (isRoot(b)) return [a]
    else if (where === 'before') b.before(a)
    else b.after(a)
    return [a]
  },
  step: (i: number, dir: -1 | 1) => (els: Element[]) => {
    const a = els[i]
    if (!a || isRoot(a)) return a ? [a] : []
    if (dir < 0 && a.previousElementSibling) a.previousElementSibling.before(a)
    if (dir > 0 && a.nextElementSibling) a.nextElementSibling.after(a)
    return [a]
  },
  text: (i: number, value: string) => (els: Element[]) => { const a = els[i]; if (a && a.children.length === 0) a.textContent = value; return a ? [a] : [] },
  style: (sel: number[], prop: string, value: string) => (els: Element[]) => {
    const list = pick(els, sel) as HTMLElement[]
    for (const e of list) {
      if (value.trim()) e.style.setProperty(prop, value.trim()); else e.style.removeProperty(prop)
      if (!e.getAttribute('style')) e.removeAttribute('style')
    }
    return list
  },
}
