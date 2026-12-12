import type { Editor, TLShapeId } from 'tldraw'
import type { HtmlFrameShape } from './HtmlFrameShape'
import { applyCopyToExpandedBody, fieldDefaultText, orderedTextLeaves, parseOverrides, serializeOverrides } from './componentFields'
import { componentStore, injectComponentSlots } from './componentStore'
import { parseInstanceProps, serializeInstanceProps, textPropField } from './componentVariants'
import { emailTemplateStore, type EmailTemplateDef } from './emailTemplateStore'
import { inspect } from './inspect'
import { bakeLogoForTemplate, brandStore, templateHtmlForLiveFrame } from './logos'
import { tokenStore } from './tokens'
import { emailProjectSettings } from './emailProjectSettings.ts'

export type { EmailTemplateDef } from './emailTemplateStore'
export { emailTemplateStore, listTemplateSections, useEmailTemplates } from './emailTemplateStore'

function parseFrameDoc(html: string) {
  const full = /^\s*(<!doctype|<html)/i.test(html)
  const hadBody = /^\s*<body[\s>]/i.test(html)
  const doc = new DOMParser().parseFromString(full ? html : '<!doctype html>' + (hadBody ? html : '<body>' + html), 'text/html')
  return { doc, full, hadBody }
}

function serializeFrame(p: ReturnType<typeof parseFrameDoc>): string {
  if (p.full) return '<!doctype html>' + p.doc.documentElement.outerHTML
  if (p.hadBody) return p.doc.head.innerHTML + p.doc.body.outerHTML
  return p.doc.body.innerHTML
}

/** Resolve component slots so copy extraction matches what people see in the frame. */
export function expandComponentsInHtml(html: string): string {
  const p = parseFrameDoc(html)
  injectComponentSlots(p.doc)
  return serializeFrame(p)
}

function replaceBodyHtml(html: string, inner: string): string {
  const p = parseFrameDoc(html)
  p.doc.body.innerHTML = inner
  return serializeFrame(p)
}

export function collectFrameCopy(html: string): string[] {
  return orderedTextLeaves(expandComponentsInHtml(html))
}

export function applyTemplateHtml(frameHtml: string, templateHtml: string): string {
  const copy = collectFrameCopy(frameHtml)
  const liveTemplate = templateHtmlForLiveFrame(templateHtml)
  const body = applyCopyToTemplateBody(liveTemplate, copy)
  return replaceBodyHtml(frameHtml, body)
}

/** Map frame copy onto a template while keeping component slots empty; button text lives in `data-pf-override`. */
export function applyCopyToTemplateBody(templateInner: string, sourceTexts: string[]): string {
  const p = parseFrameDoc(templateInner)
  injectComponentSlots(p.doc)
  applyCopyToExpandedBody(p.doc.body, sourceTexts, (slot, field, text) => {
    const compId = slot.getAttribute('data-pf-comp') || ''
    const master = componentStore.get(compId)?.html || ''
    const o = parseOverrides(slot.getAttribute('data-pf-override'))
    if (text === fieldDefaultText(master, field)) delete o[field]
    else o[field] = text
    const ser = serializeOverrides(o)
    if (ser === '{}') slot.removeAttribute('data-pf-override')
    else slot.setAttribute('data-pf-override', ser)
    const controls = componentStore.get(compId)?.controls
    const label = controls?.props.find((prop) => textPropField(prop) === field)
    if (controls && label) {
      const props = parseInstanceProps(slot.getAttribute('data-pf-props'), controls)
      props[label.key] = text
      const propSer = serializeInstanceProps(props)
      if (propSer === '{}') slot.removeAttribute('data-pf-props')
      else slot.setAttribute('data-pf-props', propSer)
    }
  })
  p.doc.querySelectorAll('[data-pf-comp]').forEach((slot) => { slot.innerHTML = '' })
  return serializeFrame(p)
}

export function applyEmailTemplateToFrame(editor: Editor, frameId: string, templateId: string): boolean {
  const template = emailTemplateStore.get(templateId)
  const shape = editor.getShape(frameId as TLShapeId) as HtmlFrameShape | undefined
  if (!template || !shape || shape.type !== 'html-frame') return false
  const html = applyTemplateHtml(shape.props.html, template.html)
  if (html === shape.props.html && shape.props.w === template.w && shape.props.h === template.h) return false
  editor.markHistoryStoppingPoint('apply email template')
  editor.updateShape({
    id: shape.id,
    type: 'html-frame',
    props: {
      html,
      w: template.w,
      h: template.h,
      raw: false,
    },
  } as any)
  inspect.bump()
  return true
}

export function saveFrameAsEmailTemplate(
  editor: Editor,
  frameId: string,
  name: string,
  opts?: { w?: number; h?: number; derivedFromTemplateId?: string },
): string | null {
  const shape = editor.getShape(frameId as TLShapeId) as HtmlFrameShape | undefined
  if (!shape || shape.type !== 'html-frame') return null
  const id = emailTemplateStore.nextId()
  const p = parseFrameDoc(shape.props.html)
  const tokens = tokenStore.get()
  const logo = brandStore.get().logo
  const inner = bakeLogoForTemplate(p.doc.body.innerHTML, logo, { appearance: tokens.appearance })
  const savedAt = Date.now()
  emailTemplateStore.upsert({
    id,
    name: name.trim() || id,
    html: inner,
    w: opts?.w ?? shape.props.w,
    h: opts?.h ?? shape.props.h,
    savedAt,
    sourceFrameFid: shape.props.fid,
    ...(opts?.derivedFromTemplateId ? { derivedFromTemplateId: opts.derivedFromTemplateId } : {}),
  })
  emailProjectSettings.setFrameMeta(shape.props.fid, {
    templateId: id,
    templateSavedAt: savedAt,
    subject: emailProjectSettings.frameMeta(shape.props.fid).subject,
    preheader: emailProjectSettings.frameMeta(shape.props.fid).preheader,
  })
  return id
}

export function selectedHtmlFrame(editor: Editor): HtmlFrameShape | null {
  const id = editor.getOnlySelectedShapeId()
  if (!id) return null
  const s = editor.getShape(id) as HtmlFrameShape | undefined
  return s?.type === 'html-frame' ? s : null
}

/** Frame being edited in Layers, or any html-frame in the current canvas selection. */
export function targetHtmlFrame(editor: Editor, enteredFrameId: string | null): HtmlFrameShape | null {
  const list = exportTargetHtmlFrames(editor, enteredFrameId)
  return list[0] ?? null
}

/** Frames to export: Layers focus exports one; multi-select on canvas exports all selected html-frames. */
export function exportTargetHtmlFrames(editor: Editor, enteredFrameId: string | null): HtmlFrameShape[] {
  if (enteredFrameId) {
    const entered = editor.getShape(enteredFrameId as TLShapeId) as HtmlFrameShape | undefined
    if (entered?.type === 'html-frame' && !entered.props.loading) return [entered]
    return []
  }
  const frames: HtmlFrameShape[] = []
  for (const id of editor.getSelectedShapeIds()) {
    const s = editor.getShape(id) as HtmlFrameShape | undefined
    if (s?.type === 'html-frame' && !s.props.loading) frames.push(s)
  }
  frames.sort((a, b) => a.props.fid.localeCompare(b.props.fid, undefined, { numeric: true }))
  return frames
}