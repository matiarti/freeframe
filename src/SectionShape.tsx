import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react'
import { Rectangle2d } from '@tldraw/editor'
import { BaseBoxShapeUtil, HTMLContainer, RecordProps, T, TLShape, useEditor, useValue } from 'tldraw'
import {
  DEFAULT_SECTION_COLOR,
  DEFAULT_SECTION_LABEL_FONT_SIZE,
  SECTION_TITLE_H,
  SECTION_TYPE,
  sectionChrome,
  sectionLabelFontSize,
  sectionTranslate,
  sectionTranslateEnd,
  sectionTranslateStart,
  startSectionRename,
  stopSectionRename,
} from './sections'

declare module 'tldraw' {
  interface TLGlobalShapePropsMap {
    'pf-section': {
      w: number
      h: number
      title: string
      sid: string
      memberIds: string[]
      color?: string
      labelFontSize?: number
    }
  }
}

export type SectionShape = TLShape<typeof SECTION_TYPE>

function SectionView({ shape }: { shape: SectionShape }) {
  const editor = useEditor()
  const { w, h, title, sid, color, labelFontSize } = shape.props
  const chrome = sectionChrome(color)
  const titlePx = sectionLabelFontSize(labelFontSize)
  const selected = useValue('section selected', () => editor.getSelectedShapeIds().includes(shape.id), [editor, shape.id])
  const editing = useValue('section editing', () => editor.getEditingShapeId() === shape.id, [editor, shape.id])
  const [draft, setDraft] = useState(title)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => { setDraft(title) }, [title])

  const commitTitle = useCallback((next: string) => {
    const t = next.trim() || 'Section'
    const shapeNow = editor.getShape(shape.id) as SectionShape | undefined
    if (shapeNow && shapeNow.props.title !== t) {
      editor.updateShape({ id: shape.id, type: SECTION_TYPE, props: { title: t } } as any)
    }
    stopSectionRename(editor)
  }, [editor, shape.id])

  const beginRename = useCallback((e?: { stopPropagation?: () => void }) => {
    e?.stopPropagation?.()
    editor.select(shape.id)
    startSectionRename(editor, shape)
  }, [editor, shape])

  const interactive = (e: MouseEvent | PointerEvent) =>
    (e.target as HTMLElement).closest('input')

  const handleInputPointerDown = useCallback((e: PointerEvent<HTMLInputElement>) => {
    if (editing) {
      editor.markEventAsHandled(e)
    }
    e.stopPropagation()
  }, [editor, editing])

  const handleInputKeyDown = useCallback((e: KeyboardEvent<HTMLInputElement>) => {
    e.stopPropagation()
    if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
      editor.markEventAsHandled(e)
      commitTitle(draft)
      e.currentTarget.blur()
    }
    if (e.key === 'Escape') {
      editor.markEventAsHandled(e)
      setDraft(title)
      stopSectionRename(editor)
    }
  }, [editor, commitTitle, draft, title])

  const totalH = h + SECTION_TITLE_H

  return (
    <HTMLContainer
      style={{
        width: w,
        height: totalH,
        pointerEvents: 'none',
        position: 'relative',
      }}
    >
      <div
        className="absolute inset-0 flex flex-col overflow-hidden rounded-xl border"
        style={{
          borderColor: chrome.border,
          background: chrome.fill,
          boxShadow: selected ? `0 0 0 1px ${chrome.ring}` : undefined,
        }}
      >
        <div
          className="flex shrink-0 cursor-grab items-center gap-2 border-b px-3 active:cursor-grabbing"
          style={{
            minHeight: SECTION_TITLE_H,
            borderColor: chrome.border,
            pointerEvents: 'all',
          }}
          title="Select in sidebar to configure · drag to move section and frames"
          onPointerDown={(e) => {
            if (interactive(e)) return
            if (!selected) editor.select(shape.id)
          }}
          onDoubleClick={(e) => {
            if (interactive(e)) return
            beginRename(e)
          }}
        >
          {editing ? (
            <input
              ref={inputRef}
              className="min-w-0 flex-1 rounded-md border px-2.5 py-1 font-semibold outline-none"
              style={{
                borderColor: chrome.border,
                background: 'rgba(24,24,27,.95)',
                color: '#fafafa',
                fontSize: titlePx,
              }}
              value={draft}
              autoFocus
              onChange={(e) => setDraft(e.target.value)}
              onBlur={() => commitTitle(draft)}
              onKeyDown={handleInputKeyDown}
              onPointerDown={handleInputPointerDown}
            />
          ) : (
            <>
              <span
                className="shrink-0 font-mono font-medium tabular-nums"
                style={{ color: chrome.sid, fontSize: Math.max(11, Math.round(titlePx * 0.35)) }}
              >
                {sid}
              </span>
              <span
                className="min-w-0 flex-1 truncate font-semibold leading-tight"
                style={{ color: selected ? '#fafafa' : chrome.label, fontSize: titlePx }}
              >
                {title}
              </span>
            </>
          )}
        </div>
      </div>
    </HTMLContainer>
  )
}

export class SectionShapeUtil extends BaseBoxShapeUtil<SectionShape> {
  static override type = SECTION_TYPE
  static override props: RecordProps<SectionShape> = {
    w: T.number,
    h: T.number,
    title: T.string,
    sid: T.string,
    memberIds: T.arrayOf(T.string),
    color: T.string.optional(),
    labelFontSize: T.number.optional(),
  }

  getDefaultProps(): SectionShape['props'] {
    return {
      w: 400,
      h: 300,
      title: 'Section',
      sid: '',
      memberIds: [],
      color: DEFAULT_SECTION_COLOR,
      labelFontSize: DEFAULT_SECTION_LABEL_FONT_SIZE,
    }
  }

  override canEdit() {
    return true
  }

  override onTranslateStart(shape: SectionShape) {
    sectionTranslateStart(this.editor, shape)
  }

  override onTranslate(initial: SectionShape, current: SectionShape) {
    sectionTranslate(this.editor, initial, current)
  }

  override onTranslateEnd(_initial: SectionShape, current: SectionShape) {
    sectionTranslateEnd(this.editor, current)
  }

  override getGeometry(shape: SectionShape) {
    const { w, h } = shape.props
    return new Rectangle2d({ width: w, height: h + SECTION_TITLE_H, isFilled: true })
  }

  override getIndicatorPath(shape: SectionShape) {
    const path = new Path2D()
    path.roundRect(0, 0, shape.props.w, shape.props.h + SECTION_TITLE_H, 12)
    return path
  }

  component(shape: SectionShape) {
    return <SectionView shape={shape} />
  }
}