import { Box, Editor, TLShape, TLShapeId, createShapeId } from 'tldraw'
import type { SectionShape } from './SectionShape'

/** Enter tldraw's editing state so the rename field keeps focus (see FrameLabelInput). */
export function startSectionRename(editor: Editor, section: SectionShape) {
  const shape = editor.getShape(section.id) as SectionShape | undefined
  if (!shape || shape.type !== SECTION_TYPE) return
  if (editor.getEditingShapeId() === shape.id) return
  if (!editor.canEditShape(shape)) return
  editor.markHistoryStoppingPoint('editing shape')
  editor.setEditingShape(shape.id)
  editor.setCurrentTool('select.editing_shape', { target: 'shape', shape })
}

export function stopSectionRename(editor: Editor) {
  editor.setEditingShape(null)
}

export const SECTION_TYPE = 'pf-section' as const
/** Header row inside the section border; fits the default 40px label with padding. */
export const SECTION_TITLE_H = 52
export const SECTION_PAD = 40

export const DEFAULT_SECTION_COLOR = '#a78bfa'
export const DEFAULT_SECTION_LABEL_FONT_SIZE = 40
export const SECTION_LABEL_FONT_SIZES = [
  12, 14, 15, 17, 19, 22, 26, 28, 32, 36, 40, 44, 48, 56, 64, 72,
] as const

export function sectionLabelFontSize(size?: number) {
  const n = size ?? DEFAULT_SECTION_LABEL_FONT_SIZE
  return Math.min(72, Math.max(11, Math.round(n)))
}

export const SECTION_COLOR_PRESETS = [
  '#a78bfa',
  '#60a5fa',
  '#34d399',
  '#fbbf24',
  '#fb7185',
  '#a1a1aa',
] as const

function hexToRgb(hex: string) {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex)
  if (!m) return null
  return { r: Number.parseInt(m[1], 16), g: Number.parseInt(m[2], 16), b: Number.parseInt(m[3], 16) }
}

/** Border, fill, and label tones derived from the section accent color. */
export function sectionChrome(accent?: string) {
  const rgb = hexToRgb(accent || DEFAULT_SECTION_COLOR) ?? hexToRgb(DEFAULT_SECTION_COLOR)!
  const { r, g, b } = rgb
  return {
    accent: `rgb(${r}, ${g}, ${b})`,
    border: `rgba(${r}, ${g}, ${b}, 0.38)`,
    fill: `rgba(${r}, ${g}, ${b}, 0.09)`,
    ring: `rgba(${r}, ${g}, ${b}, 0.5)`,
    label: `rgba(${r}, ${g}, ${b}, 0.95)`,
    sid: `rgba(${r}, ${g}, ${b}, 0.72)`,
  }
}

export const sectionShapes = (editor: Editor) =>
  editor.getCurrentPageShapes().filter((s) => s.type === SECTION_TYPE) as SectionShape[]

export function nextSectionKey(editor: Editor): string {
  const used = sectionShapes(editor).map((s) => s.props.sid)
  let n = 1
  for (const k of used) {
    const m = /^s(\d+)$/.exec(k)
    if (m) n = Math.max(n, Number(m[1]) + 1)
  }
  return `s${n}`
}

const CONTENT_TYPES = new Set(['html-frame', 'browser-frame'])

export function isSectionContent(shape: TLShape | undefined) {
  return !!shape && CONTENT_TYPES.has(shape.type)
}

export function boundsForShapeIds(editor: Editor, ids: TLShapeId[]): Box | null {
  const boxes = ids.map((id) => editor.getShapePageBounds(id)).filter(Boolean) as Box[]
  if (!boxes.length) return null
  return Box.Common(boxes)
}

export function layoutFromContentBounds(bounds: Box) {
  return {
    x: bounds.minX - SECTION_PAD,
    y: bounds.minY - SECTION_PAD - SECTION_TITLE_H,
    w: bounds.width + SECTION_PAD * 2,
    h: bounds.height + SECTION_PAD * 2,
  }
}

function unionSectionLayout(editor: Editor, memberIds: TLShapeId[]) {
  const bounds = boundsForShapeIds(editor, memberIds)
  if (!bounds) return null
  return layoutFromContentBounds(bounds)
}

function uniqueIds(ids: TLShapeId[]) {
  return [...new Set(ids)]
}

/** Remove members from any other sections on the page. */
export function detachMembersFromOtherSections(editor: Editor, memberIds: TLShapeId[], keepSectionId?: TLShapeId) {
  const set = new Set(memberIds.map(String))
  for (const sec of sectionShapes(editor)) {
    if (keepSectionId && sec.id === keepSectionId) continue
    const next = sec.props.memberIds.filter((id) => !set.has(id))
    if (next.length !== sec.props.memberIds.length) {
      editor.updateShape({ id: sec.id, type: SECTION_TYPE, props: { memberIds: next } } as any)
    }
  }
}

function memberIdsFromFids(editor: Editor, fids: string[]) {
  const ids: TLShapeId[] = []
  for (const fid of fids) {
    const s = editor.getCurrentPageShapes().find((sh) => {
      if (sh.type !== 'html-frame' && sh.type !== 'browser-frame') return false
      return (sh.props as { fid?: string }).fid === fid
    })
    if (s && isSectionContent(s)) ids.push(s.id)
  }
  return uniqueIds(ids)
}

/** Programmatic section (chat / API): group frames by short ids f1, f2, … */
export function createSectionForMemberFids(editor: Editor, memberFids: string[], title: string): SectionShape | null {
  const memberIds = memberIdsFromFids(editor, memberFids)
  if (!memberIds.length) return null

  detachMembersFromOtherSections(editor, memberIds)
  const layout = unionSectionLayout(editor, memberIds)
  if (!layout) return null

  const id = createShapeId()
  const sid = nextSectionKey(editor)
  const t = title.trim().slice(0, 80) || 'Section'
  editor.createShape({
    id,
    type: SECTION_TYPE,
    x: layout.x,
    y: layout.y,
    props: { w: layout.w, h: layout.h, title: t, sid, memberIds: memberIds.map(String) },
  } as any)
  editor.sendToBack([id])
  return editor.getShape(id) as SectionShape
}

export function createSectionFromSelection(editor: Editor): SectionShape | null {
  const selected = editor.getSelectedShapes()
  const sections = selected.filter((s) => s.type === SECTION_TYPE) as SectionShape[]
  const content = selected.filter((s) => isSectionContent(s))
  if (!content.length) return null

  if (sections.length === 1 && sections[0]) {
    return extendSection(editor, sections[0], content.map((s) => s.id))
  }

  const memberIds = uniqueIds(content.map((s) => s.id))
  const layout = unionSectionLayout(editor, memberIds)
  if (!layout) return null

  detachMembersFromOtherSections(editor, memberIds)

  const id = createShapeId()
  const sid = nextSectionKey(editor)
  editor.createShape({
    id,
    type: SECTION_TYPE,
    x: layout.x,
    y: layout.y,
    props: { w: layout.w, h: layout.h, title: 'Section', sid, memberIds: memberIds.map(String) },
  } as any)
  editor.sendToBack([id])
  editor.select(id)
  return editor.getShape(id) as SectionShape
}

export function extendSection(editor: Editor, section: SectionShape, addIds: TLShapeId[]): SectionShape {
  const memberIds = uniqueIds([...section.props.memberIds as TLShapeId[], ...addIds])
  detachMembersFromOtherSections(editor, addIds, section.id)
  const layout = unionSectionLayout(editor, memberIds)
  if (layout) {
    editor.updateShape({
      id: section.id,
      type: SECTION_TYPE,
      x: layout.x,
      y: layout.y,
      props: { w: layout.w, h: layout.h, memberIds: memberIds.map(String) },
    } as any)
  } else {
    editor.updateShape({ id: section.id, type: SECTION_TYPE, props: { memberIds: memberIds.map(String) } } as any)
  }
  editor.sendToBack([section.id])
  editor.select(section.id)
  return editor.getShape(section.id) as SectionShape
}

const dragOrigin = new Map<TLShapeId, { sx: number; sy: number; members: Map<string, { x: number; y: number }> }>()

export function sectionTranslateStart(editor: Editor, shape: SectionShape) {
  const members = new Map<string, { x: number; y: number }>()
  for (const id of shape.props.memberIds) {
    const s = editor.getShape(id as TLShapeId)
    if (s) members.set(id, { x: s.x, y: s.y })
  }
  dragOrigin.set(shape.id, { sx: shape.x, sy: shape.y, members })
}

export function sectionTranslate(editor: Editor, initial: SectionShape, current: SectionShape) {
  const origin = dragOrigin.get(initial.id)
  if (!origin) return
  const dx = current.x - origin.sx
  const dy = current.y - origin.sy
  const updates: { id: TLShapeId; type: string; x: number; y: number }[] = []
  for (const [id, pos] of origin.members) {
    const s = editor.getShape(id as TLShapeId)
    if (!s || !isSectionContent(s)) continue
    updates.push({ id: id as TLShapeId, type: s.type, x: pos.x + dx, y: pos.y + dy })
  }
  if (updates.length) editor.updateShapes(updates as any)
}

export function sectionTranslateEnd(editor: Editor, shape: SectionShape) {
  dragOrigin.delete(shape.id)
}

export function stripMemberFromAllSections(editor: Editor, memberId: TLShapeId) {
  const key = String(memberId)
  for (const sec of sectionShapes(editor)) {
    if (!sec.props.memberIds.includes(key)) continue
    editor.updateShape({
      id: sec.id,
      type: SECTION_TYPE,
      props: { memberIds: sec.props.memberIds.filter((id) => id !== key) },
    } as any)
  }
}