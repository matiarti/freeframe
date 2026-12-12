import type { Editor, TLShapeId } from 'tldraw'

/** Chrome height of the html-frame title bar (must match HtmlFrameShape). */
export const FRAME_TITLE_H = 32

/** Minimum total frame height on the canvas (including title bar). */
export const MIN_FRAME_H = 380

const MIN_CONTENT_H = MIN_FRAME_H - FRAME_TITLE_H

export function measureDocumentContentHeight(doc: Document): number {
  const root = doc.documentElement
  const body = doc.body
  return Math.ceil(
    Math.max(root?.scrollHeight ?? 0, root?.offsetHeight ?? 0, body?.scrollHeight ?? 0, body?.offsetHeight ?? 0),
  )
}

export function frameHeightForContent(contentPx: number): number {
  const content = Math.max(0, contentPx)
  return Math.max(MIN_FRAME_H, content <= MIN_CONTENT_H ? MIN_FRAME_H : FRAME_TITLE_H + content)
}

/** Sync frame height to rendered content (min height, grow when content is taller). */
export function fitFrameHeightToContent(editor: Editor, shapeId: TLShapeId, doc: Document, currentH: number) {
  const nextH = frameHeightForContent(measureDocumentContentHeight(doc))
  if (Math.abs(nextH - currentH) < 2) return
  editor.updateShape({ id: shapeId, type: 'html-frame', props: { h: nextH } } as any)
}