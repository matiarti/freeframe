import { createShapeId, type Editor, type TLShapeId } from 'tldraw'
import type { HtmlFrameShape } from './HtmlFrameShape.tsx'
import { htmlFrames, nextKey } from './canvas.ts'
import { componentStore, injectComponentSlots } from './componentStore.ts'
import { createEmailShellComponent } from './components.ts'
import { engine } from './persist.ts'
import { inspect } from './inspect.ts'
import { brandStore } from './logos.ts'
import { tokenStore } from './tokens.ts'

function parseBody(html: string) {
  const full = /^\s*(<!doctype|<html)/i.test(html)
  const doc = new DOMParser().parseFromString(full ? html : '<!doctype html><body>' + html + '</body>', 'text/html')
  return { doc, full }
}

/** Wrap frame body in an email-shell component slot (inner markup lands in the shell body region). */
export function wrapFrameWithEmailShell(editor: Editor, frameId: string): boolean {
  const shape = editor.getShape(frameId as TLShapeId) as HtmlFrameShape | undefined
  if (!shape || shape.type !== 'html-frame' || shape.props.raw) return false
  let shell = componentStore.list().find((c) => c.controls?.preset === 'email-shell')
  let shellId = shell?.id
  if (!shellId) shellId = createEmailShellComponent('Email shell')
  const { doc, full } = parseBody(shape.props.html)
  if (doc.body.querySelector(`[data-pf-comp="${shellId}"]`)) return false
  const inner = doc.body.innerHTML.trim()
  doc.body.innerHTML = `<div data-pf-comp="${shellId}"></div>`
  const tokens = tokenStore.get()
  const logo = brandStore.get().logo
  injectComponentSlots(doc, { logo, appearance: tokens.appearance })
  const body = doc.body.querySelector('[data-pf-part="body"]')
  if (body) body.innerHTML = inner
  else return false
  const html = full ? '<!doctype html>\n' + doc.documentElement.outerHTML : doc.body.innerHTML
  editor.markHistoryStoppingPoint('wrap email shell')
  editor.updateShape({ id: shape.id, type: 'html-frame', props: { html } } as any)
  engine.dirty()
  inspect.bump()
  return true
}

export function duplicateFrameGroups(editor: Editor): Array<{ title: string; shapes: HtmlFrameShape[] }> {
  const map = new Map<string, HtmlFrameShape[]>()
  for (const s of htmlFrames(editor)) {
    const t = s.props.title.trim().toLowerCase()
    if (!t) continue
    const list = map.get(t) || []
    list.push(s)
    map.set(t, list)
  }
  return [...map.entries()]
    .filter(([, v]) => v.length > 1)
    .map(([, shapes]) => ({ title: shapes[0].props.title.trim(), shapes }))
}

export function archiveDuplicateFrame(editor: Editor, keepFid: string, removeFid: string): boolean {
  const keep = htmlFrames(editor).find((s) => s.props.fid === keepFid)
  const remove = htmlFrames(editor).find((s) => s.props.fid === removeFid)
  if (!keep || !remove) return false
  editor.markHistoryStoppingPoint('archive duplicate frame')
  editor.deleteShape(remove.id)
  engine.dirty()
  return true
}

export function generateIndexFrameHtml(editor: Editor): string {
  const frames = htmlFrames(editor).filter((s) => !/^(index|map)$/i.test(s.props.title.trim()))
  const items = frames
    .map((s) => `<li style="margin:0 0 8px"><a href="#" style="color:var(--color-primary);text-decoration:none">${s.props.fid} · ${escapeHtml(s.props.title)}</a></li>`)
    .join('\n')
  return `<div data-pf-section="index" style="padding:24px;font-family:var(--font-body)"><h1 style="font-size:1.25em;margin:0 0 16px">Email templates</h1><ul style="margin:0;padding-left:20px">${items}</ul></div>`
}

function escapeHtml(s: string) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

export function upsertIndexMapFrames(editor: Editor) {
  const body = generateIndexFrameHtml(editor)
  for (const title of ['Index', 'Map']) {
    let shape = htmlFrames(editor).find((s) => s.props.title.trim() === title)
    if (!shape) {
      const id = createShapeId()
      editor.createShape({
        id,
        type: 'html-frame',
        x: 0,
        y: 0,
        props: { w: 600, h: 800, title, html: body, raw: false, fid: nextKey(editor, 'f'), loading: false, digest: '' },
      } as any)
    } else {
      editor.updateShape({ id: shape.id, type: 'html-frame', props: { html: body, raw: false } } as any)
    }
  }
  engine.dirty()
}

export function remixLocalePrefix(editor: Editor, fromPrefix: string, toPrefix: string): number {
  let n = 0
  for (const shape of htmlFrames(editor)) {
    const t = shape.props.title
    if (!t.startsWith(fromPrefix)) continue
    const next = toPrefix + t.slice(fromPrefix.length)
    editor.updateShape({ id: shape.id, type: 'html-frame', props: { title: next } } as any)
    n++
  }
  if (n) engine.dirty()
  return n
}

export type FrameSlotRow = {
  slotIndex: number
  compId: string
  compName: string
  props: Record<string, string | boolean>
  overrides: Record<string, string>
}

export function listFrameComponentSlots(html: string): FrameSlotRow[] {
  const doc = new DOMParser().parseFromString('<!doctype html><body>' + html + '</body>', 'text/html')
  const slots = [...doc.body.querySelectorAll('[data-pf-comp]')]
  return slots.map((slot, slotIndex) => {
    const compId = slot.getAttribute('data-pf-comp') || ''
    const master = componentStore.get(compId)
    let props: Record<string, string | boolean> = {}
    try {
      props = JSON.parse(slot.getAttribute('data-pf-props') || '{}')
    } catch { /* ignore */ }
    let overrides: Record<string, string> = {}
    try {
      overrides = JSON.parse(slot.getAttribute('data-pf-override') || '{}')
    } catch { /* ignore */ }
    return { slotIndex, compId, compName: master?.name || compId, props, overrides }
  })
}

export function writeFrameSlotProps(editor: Editor, frameId: string, slotIndex: number, props: Record<string, string | boolean>, overrides: Record<string, string>) {
  const shape = editor.getShape(frameId as TLShapeId) as HtmlFrameShape | undefined
  if (!shape) return
  const doc = new DOMParser().parseFromString('<!doctype html><body>' + shape.props.html + '</body>', 'text/html')
  const slot = doc.body.querySelectorAll('[data-pf-comp]')[slotIndex]
  if (!slot) return
  slot.setAttribute('data-pf-props', JSON.stringify(props))
  if (Object.keys(overrides).length) slot.setAttribute('data-pf-override', JSON.stringify(overrides))
  else slot.removeAttribute('data-pf-override')
  editor.updateShape({ id: shape.id, type: 'html-frame', props: { html: doc.body.innerHTML } } as any)
  engine.dirty()
  inspect.bump()
}