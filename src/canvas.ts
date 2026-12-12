import { Box, Editor, TLShapeId, createShapeId } from 'tldraw'
import type { HtmlFrameShape } from './HtmlFrameShape'
import type { BrowserShape } from './BrowserShape'
import { harvestLogos } from './logos'
import { assetStore } from './assets'
import { componentStore, type ComponentDef } from './componentStore'
import { tokenStore, type Tokens } from './tokens'
import { MIN_FRAME_H } from './frameSizing'
import { createSectionForMemberFids, sectionShapes } from './sections'

export const GAP = 40

export type FrameInfo = { key: string; title: string; w: number; h: number; x: number; y: number; html: string; digest: string; raw: boolean; shot?: string }
export type SectionInfo = { key: string; title: string; members: string[] }

export const htmlFrames = (editor: Editor) => editor.getCurrentPageShapes().filter((s) => s.type === 'html-frame') as HtmlFrameShape[]
export const browserShapes = (editor: Editor) => editor.getCurrentPageShapes().filter((s) => s.type === 'browser-frame') as BrowserShape[]

/** Short ids the model can use: f1, f2 for frames, b1 for browsers. */
export function nextKey(editor: Editor, prefix: 'f' | 'b'): string {
  const used = [...htmlFrames(editor).map((s) => s.props.fid), ...browserShapes(editor).map((s) => s.props.fid)]
  let n = 1
  for (const k of used) { const m = new RegExp(`^${prefix}(\\d+)$`).exec(k); if (m) n = Math.max(n, Number(m[1]) + 1) }
  return prefix + n
}

/** What the server needs to know about the canvas. Captured pages send only their digest, never the (large) inlined HTML. */
export function collectFrames(editor: Editor): FrameInfo[] {
  return htmlFrames(editor).map((s) => {
    const { fid, title, w, h, html, digest, raw, shot } = s.props
    return { key: fid, title, w, h, x: s.x, y: s.y, raw, digest, ...(raw && shot ? { shot } : {}), html: raw && (digest || html.length > 300_000) ? '' : html }
  })
}

export function collectSections(editor: Editor): SectionInfo[] {
  return sectionShapes(editor).map((s) => ({
    key: s.props.sid,
    title: s.props.title,
    members: s.props.memberIds
      .map((id) => {
        const sh = editor.getShape(id as TLShapeId)
        if (!sh || (sh.type !== 'html-frame' && sh.type !== 'browser-frame')) return ''
        return (sh.props as { fid: string }).fid
      })
      .filter(Boolean),
  }))
}

export function deleteFramesByFid(editor: Editor, fids: string[]) {
  const ids: TLShapeId[] = []
  for (const fid of fids) {
    const s = htmlFrames(editor).find((f) => f.props.fid === fid)
      ?? browserShapes(editor).find((b) => b.props.fid === fid)
    if (s) ids.push(s.id)
  }
  if (ids.length) editor.deleteShapes(ids)
  return ids.length
}

export function placementFor(editor: Editor) {
  const frames = htmlFrames(editor)
  const sel = editor.getSelectedShapes().find((s) => s.type === 'html-frame')
  const all = editor.getCurrentPageShapes()
  const bottom = all.length ? Math.max(...all.map((s) => s.y + ((s.props as any).h || 0))) : 0
  const left = sel ? sel.x : frames.length ? Math.min(...frames.map((f) => f.x)) : 0
  return { x: left, y: bottom + 80, created: [] as TLShapeId[], touched: [] as TLShapeId[] }
}

export type Op =
  | { type: 'create'; key: string; title: string; html: string; w: number; h: number; raw?: boolean; digest?: string; shot?: string; assets?: unknown[] }
  | { type: 'replace'; key: string; title: string; html: string; w: number; h: number }
  | { type: 'update'; key: string; html: string }
  | { type: 'move'; key: string; x: number; y: number }
  | { type: 'layout_frames'; moves: { key: string; x: number; y: number }[] }
  | { type: 'update_component'; id: string; html?: string; controls?: ComponentDef['controls'] }
  | { type: 'create_component'; id: string; name: string; html: string; controls?: ComponentDef['controls'] }
  | { type: 'delete_component'; id: string }
  | { type: 'rename_component'; id: string; name: string }
  | { type: 'update_foundation'; patch: Partial<Tokens> }
  | { type: 'delete_frames'; ids: string[] }
  | { type: 'create_sections'; sections: { title: string; members: string[] }[] }

export function applyOp(editor: Editor, op: Op, cursor: ReturnType<typeof placementFor>) {
  if (op.type === 'create_component') {
    componentStore.upsert({ id: op.id, name: op.name, html: op.html, controls: op.controls })
    return `Created component ${op.id} “${op.name}”`
  }
  if (op.type === 'update_component') {
    const c = componentStore.get(op.id)
    if (!c) return `No component ${op.id}`
    componentStore.upsert({
      ...c,
      html: op.html ?? c.html,
      controls: op.controls ?? c.controls,
    })
    return `Updated component ${op.id}`
  }
  if (op.type === 'delete_component') {
    if (!componentStore.get(op.id)) return `No component ${op.id}`
    componentStore.remove(op.id)
    return `Deleted component ${op.id}`
  }
  if (op.type === 'rename_component') {
    if (!componentStore.get(op.id)) return `No component ${op.id}`
    componentStore.rename(op.id, op.name)
    return `Renamed component ${op.id} to “${op.name}”`
  }
  if (op.type === 'update_foundation') {
    tokenStore.set(op.patch)
    return `Updated foundation (${tokenStore.get().appearance})`
  }
  if (op.type === 'create') {
    if (op.assets) assetStore.add(op.assets)
    const id = createShapeId()
    editor.createShape({
      id, type: 'html-frame', x: cursor.x, y: cursor.y,
      props: { w: op.w, h: Math.max(MIN_FRAME_H, op.h), title: op.title, html: op.html, digest: op.digest || '', raw: !!op.raw, fid: op.key, loading: false, ...(op.shot ? { shot: op.shot } : {}) },
    } as any)
    cursor.x += op.w + GAP
    if (op.raw && op.html) harvestLogos(op.html, op.title)
    cursor.created.push(id)
    return `Created ${op.key} “${op.title}”`
  }
  if (op.type === 'move' || op.type === 'layout_frames') {
    const moves = op.type === 'move' ? [{ key: op.key, x: op.x, y: op.y }] : op.moves
    const done: string[] = []
    for (const m of moves) {
      const target = htmlFrames(editor).find((s) => s.props.fid === m.key)
      if (!target) { done.push(`skipped ${m.key} (not found)`); continue }
      editor.updateShape({ id: target.id, type: 'html-frame', x: m.x, y: m.y })
      cursor.touched.push(target.id)
      done.push(`${m.key} → ${Math.round(m.x)},${Math.round(m.y)}`)
    }
    return done.length ? `Moved ${done.join('; ')}` : 'No frames moved.'
  }
  if (op.type === 'replace') {
    const target = htmlFrames(editor).find((s) => s.props.fid === op.key)
    if (!target) return `Could not find ${op.key}`
    editor.updateShape({
      id: target.id,
      type: 'html-frame',
      props: { title: op.title, html: op.html, w: op.w, h: Math.max(MIN_FRAME_H, op.h), raw: false, digest: '', shot: '' },
    } as any)
    cursor.touched.push(target.id)
    return `Replaced ${op.key} “${op.title}”`
  }
  if (op.type === 'update') {
    const target = htmlFrames(editor).find((s) => s.props.fid === op.key)
    if (!target) return `Could not find ${op.key}`
    editor.updateShape({ id: target.id, type: 'html-frame', props: { html: op.html } } as any)
    cursor.touched.push(target.id)
    return `Edited ${op.key} “${target.props.title}”`
  }
  if (op.type === 'delete_frames') {
    const n = deleteFramesByFid(editor, op.ids)
    return n ? `Deleted ${n} frame(s): ${op.ids.join(', ')}` : `No frames deleted (${op.ids.join(', ')})`
  }
  if (op.type === 'create_sections') {
    const made: string[] = []
    for (const sec of op.sections) {
      const shape = createSectionForMemberFids(editor, sec.members, sec.title)
      if (shape) {
        made.push(`${shape.props.sid} “${shape.props.title}” (${sec.members.join(', ')})`)
        cursor.touched.push(shape.id)
      }
    }
    return made.length ? `Created section(s): ${made.join('; ')}` : 'No sections created (check member frame ids).'
  }
  return 'Unknown op'
}

/** Frame `bounds` inside the free area between the Foundation panel (left) and the chat panel (right). */
export function focusBounds(editor: Editor, bounds: Box, animate = true, extraLeft = 0) {
  const LEFT = 290 + extraLeft, RIGHT = 380, TOP = 64, BOTTOM = 70, INSET = 24, MAX_ZOOM = 1.5
  const vp = editor.getViewportScreenBounds()
  const areaW = Math.max(200, vp.w - LEFT - RIGHT - INSET * 2)
  const areaH = Math.max(200, vp.h - TOP - BOTTOM - INSET * 2)
  const z = Math.min(MAX_ZOOM, areaW / bounds.w, areaH / bounds.h)
  const cx = LEFT + INSET + areaW / 2, cy = TOP + INSET + areaH / 2   // screen point the bounds' center should land on
  const camera = { x: cx / z - bounds.midX, y: cy / z - bounds.midY, z }
  editor.setCamera(camera, animate ? { animation: { duration: 300 } } : { immediate: true })
}

export function focusShapes(editor: Editor, ids: TLShapeId[], extraLeft = 0) {
  const boxes = ids.map((id) => editor.getShapePageBounds(id)).filter(Boolean) as Box[]
  if (boxes.length) focusBounds(editor, Box.Common(boxes), true, extraLeft)
}
