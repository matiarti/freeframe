import { Box, Editor, TLShapeId, createShapeId } from 'tldraw'
import type { HtmlFrameShape } from './HtmlFrameShape'
import type { BrowserShape } from './BrowserShape'
import { harvestLogos } from './logos'

export const GAP = 40

export type FrameInfo = { key: string; title: string; w: number; h: number; html: string; digest: string; raw: boolean }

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
    const { fid, title, w, h, html, digest, raw } = s.props
    return { key: fid, title, w, h, raw, digest, html: raw && (digest || html.length > 300_000) ? '' : html }
  })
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
  | { type: 'create'; key: string; title: string; html: string; w: number; h: number; raw?: boolean; digest?: string }
  | { type: 'update'; key: string; html: string }

export function applyOp(editor: Editor, op: Op, cursor: ReturnType<typeof placementFor>) {
  if (op.type === 'create') {
    const id = createShapeId()
    editor.createShape({
      id, type: 'html-frame', x: cursor.x, y: cursor.y,
      props: { w: op.w, h: op.h, title: op.title, html: op.html, digest: op.digest || '', raw: !!op.raw, fid: op.key, loading: false },
    } as any)
    cursor.x += op.w + GAP
    if (op.raw && op.html) harvestLogos(op.html, op.title)
    cursor.created.push(id)
    return `Created ${op.key} “${op.title}”`
  }
  const target = htmlFrames(editor).find((s) => s.props.fid === op.key)
  if (!target) return `Could not find ${op.key}`
  editor.updateShape({ id: target.id, type: 'html-frame', props: { html: op.html } } as any)
  cursor.touched.push(target.id)
  return `Edited ${op.key} “${target.props.title}”`
}

/** Frame `bounds` inside the free area between the Foundation panel (left) and the chat panel (right). */
export function focusBounds(editor: Editor, bounds: Box, animate = true) {
  const LEFT = 290, RIGHT = 380, TOP = 64, BOTTOM = 70, INSET = 24, MAX_ZOOM = 1.5
  const vp = editor.getViewportScreenBounds()
  const areaW = Math.max(200, vp.w - LEFT - RIGHT - INSET * 2)
  const areaH = Math.max(200, vp.h - TOP - BOTTOM - INSET * 2)
  const z = Math.min(MAX_ZOOM, areaW / bounds.w, areaH / bounds.h)
  const cx = LEFT + INSET + areaW / 2, cy = TOP + INSET + areaH / 2   // screen point the bounds' center should land on
  const camera = { x: cx / z - bounds.midX, y: cy / z - bounds.midY, z }
  editor.setCamera(camera, animate ? { animation: { duration: 300 } } : { immediate: true })
}

export function focusShapes(editor: Editor, ids: TLShapeId[]) {
  const boxes = ids.map((id) => editor.getShapePageBounds(id)).filter(Boolean) as Box[]
  if (boxes.length) focusBounds(editor, Box.Common(boxes))
}
