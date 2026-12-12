import { useEffect, useState } from 'react'
import { useEditor, useValue, type TLShapeId } from 'tldraw'
import type { SectionShape } from './SectionShape'
import { Badge, Input, Select } from '@fluxui-dev/react'
import { LibField, LibHint, LibSection } from './libraryChrome'
import {
  DEFAULT_SECTION_COLOR,
  SECTION_COLOR_PRESETS,
  SECTION_LABEL_FONT_SIZES,
  SECTION_TYPE,
  sectionLabelFontSize,
} from './sections'

export function useSelectedSection(): SectionShape | null {
  const editor = useEditor()
  return useValue(
    'selected section',
    () => {
      const shapes = editor.getSelectedShapes()
      if (shapes.length !== 1) return null
      const s = shapes[0]
      if (s.type !== SECTION_TYPE) return null
      return s as SectionShape
    },
    [editor],
  )
}

export function useSectionSidebarActive() {
  return !!useSelectedSection()
}

function memberSummaries(editor: ReturnType<typeof useEditor>, section: SectionShape) {
  const rows: { key: string; title: string }[] = []
  for (const id of section.props.memberIds) {
    const s = editor.getShape(id as TLShapeId)
    if (!s || (s.type !== 'html-frame' && s.type !== 'browser-frame')) continue
    const props = s.props as { fid?: string; title?: string }
    rows.push({
      key: id,
      title: props.title?.trim() || props.fid || 'Frame',
    })
  }
  return rows
}

export function SectionPanel() {
  const editor = useEditor()
  const section = useSelectedSection()
  const [titleDraft, setTitleDraft] = useState('')

  useEffect(() => {
    if (section) setTitleDraft(section.props.title)
  }, [section?.id, section?.props.title])

  if (!section) return null

  const { sid, color, memberIds, labelFontSize } = section.props
  const accent = color || DEFAULT_SECTION_COLOR
  const titlePx = sectionLabelFontSize(labelFontSize)
  const members = memberSummaries(editor, section)

  const commitTitle = (next: string) => {
    const t = next.trim() || 'Section'
    if (t === section.props.title) return
    editor.updateShape({ id: section.id, type: SECTION_TYPE, props: { title: t } } as any)
  }

  const setColor = (next: string) => {
    editor.updateShape({ id: section.id, type: SECTION_TYPE, props: { color: next } } as any)
  }

  const setLabelFontSize = (next: number) => {
    editor.updateShape({ id: section.id, type: SECTION_TYPE, props: { labelFontSize: next } } as any)
  }

  return (
    <div className="space-y-2" data-testid="section-panel">
      <div className="flex flex-wrap items-center gap-1">
        <Badge size="sm" color="violet" className="max-w-full truncate font-mono">
          {sid || 'section'}
        </Badge>
      </div>

      <LibSection title="Section">
        <LibField label="Name">
          <Input
            size="sm"
            className="w-full"
            value={titleDraft}
            onChange={(e) => setTitleDraft(e.target.value)}
            onBlur={() => commitTitle(titleDraft)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
            }}
          />
        </LibField>
        <LibField label="Label size">
          <Select
            size="sm"
            value={String(titlePx)}
            onValueChange={(v) => setLabelFontSize(Number(v))}
            aria-label="Section label font size"
          >
            {SECTION_LABEL_FONT_SIZES.map((px) => (
              <Select.Option key={px} value={String(px)}>{px}px</Select.Option>
            ))}
            {!SECTION_LABEL_FONT_SIZES.includes(titlePx as (typeof SECTION_LABEL_FONT_SIZES)[number]) && (
              <Select.Option value={String(titlePx)}>{titlePx}px</Select.Option>
            )}
          </Select>
        </LibField>
        <LibField label="Color">
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Section color">
            {SECTION_COLOR_PRESETS.map((preset) => {
              const active = accent.toLowerCase() === preset.toLowerCase()
              return (
                <button
                  key={preset}
                  type="button"
                  title={preset}
                  aria-label={`Color ${preset}`}
                  aria-pressed={active}
                  className="size-6 shrink-0 rounded-full transition-transform hover:scale-105"
                  style={{
                    background: preset,
                    outline: active ? '2px solid rgba(255,255,255,.9)' : '1px solid rgba(255,255,255,.15)',
                    outlineOffset: 1,
                  }}
                  onClick={() => setColor(preset)}
                />
              )
            })}
          </div>
        </LibField>
      </LibSection>

      <LibSection title="Members" className="border-t border-zinc-800/70 pt-2">
        {members.length ? (
          <ul className="space-y-0.5 text-[11px] text-zinc-300">
            {members.map((m) => (
              <li key={m.key} className="truncate">
                {m.title}
              </li>
            ))}
          </ul>
        ) : (
          <LibHint>No frames in this section. Select frames and press ⌘S to add them.</LibHint>
        )}
        {memberIds.length > 0 && members.length !== memberIds.length && (
          <LibHint className="pt-1">{memberIds.length - members.length} missing frame(s) on canvas.</LibHint>
        )}
      </LibSection>

      <LibHint className="border-t border-zinc-800/70 pt-1.5">
        Drag the section header to move grouped frames together.
      </LibHint>
    </div>
  )
}