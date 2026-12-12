import { useEffect, useMemo, useRef, useState } from 'react'
import { useEditor, useValue, TLShapeId } from 'tldraw'
import { Badge, Button, Input, Text, Tooltip } from '@fluxui-dev/react'
import { ArrowDownIcon, ArrowUpIcon, ChevronDownIcon, ChevronRightIcon, DocumentDuplicateIcon, EyeIcon, EyeSlashIcon, TrashIcon, XMarkIcon } from '@fluxui-dev/react/icons'
import { ShellCard } from './shellCard'
import { focusShapes } from './canvas'
import { CANVAS_TOP, SIDEBAR_CLEARANCE } from './layout'
import { editText } from './HtmlFrameShape'
import { STYLE_ROWS, TOKEN_VARS } from './styleInspector'
import { useTokens } from './tokens'
import {
  componentStore,
  createFromSelection,
  insertInstance,
  placeComponentOnFrame,
  useComponents,
} from './components'
import { applyFoundationOnFrame, applyFoundationToElements } from './foundationApply'
import { commit, inspect, liveEl, liveTree, ops, useInspect, type LNode } from './inspect'
import { applyEmailTemplateToFrame, emailTemplateStore, saveFrameAsEmailTemplate, useEmailTemplates } from './emailTemplates'
import { exportHtmlFrame } from './frameDoc'
import { useBrand } from './logos'

const parentOf = (el: HTMLElement | null) => { let p = el?.parentElement as HTMLElement | null; while (p && p.dataset.pf == null) p = p.parentElement; return p }
const siblingOf = (el: HTMLElement, dir: 1 | -1) => { let s = (dir > 0 ? el.nextElementSibling : el.previousElementSibling) as HTMLElement | null; while (s && s.dataset.pf == null) s = (dir > 0 ? s.nextElementSibling : s.previousElementSibling) as HTMLElement | null; return s }
const childOf = (el: HTMLElement) => el.querySelector('[data-pf]') as HTMLElement | null

export function LayersPanel({ embedded }: { embedded?: boolean } = {}) {
  const editor = useEditor()
  const st = useInspect()
  const tokens = useTokens()
  const brand = useBrand()
  useComponents()
  useEmailTemplates()
  const comps = componentStore.list()
  const templates = emailTemplateStore.list()
  const [collapsed, setCollapsed] = useState<Set<number>>(new Set())
  const [drop, setDrop] = useState<{ i: number; where: 'before' | 'after' | 'inside' } | null>(null)
  const dragging = useRef<number | null>(null)
  const frame = st.frame
  const shape = useValue('active frame', () => (frame ? editor.getShape(frame as TLShapeId) : undefined), [editor, frame]) as any
  const selected = useValue('selected ids', () => editor.getSelectedShapeIds(), [editor])
  const tree = useMemo(() => liveTree(frame), [frame, st.ver, shape?.props.html])

  // leaving the frame: it was deselected on the canvas, deleted, or reloaded as something else
  useEffect(() => { if (frame && (!shape || !selected.includes(frame as TLShapeId))) inspect.exit() }, [frame, shape, selected])
  useEffect(() => { setCollapsed(new Set()) }, [frame])
  // make room: the panel sits next to the Foundation panel, so bring the frame into the clear area to its right
  useEffect(() => { if (frame) focusShapes(editor, [frame as TLShapeId], SIDEBAR_CLEARANCE) }, [frame, editor])

  const sel = st.sel
  const go = (el: HTMLElement | null) => { if (el) inspect.set({ sel: [Number(el.dataset.pf)], compField: null }) }

  useEffect(() => {
    if (!frame) return
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)) return
      const mod = e.metaKey || e.ctrlKey
      const cur = sel.length === 1 ? liveEl(frame, sel[0]) : null
      const eat = () => { e.preventDefault(); e.stopPropagation() }
      if (e.key === 'Escape') { eat(); if (sel.length) inspect.set({ sel: [], compField: null }); else inspect.exit() }
      else if (sel.length && (e.key === 'Delete' || e.key === 'Backspace')) { eat(); commit(editor, frame, ops.remove(sel)) }
      else if (sel.length && mod && e.key.toLowerCase() === 'd') { eat(); commit(editor, frame, ops.duplicate(sel)) }
      else if (cur && e.altKey && e.key === 'ArrowUp') { eat(); commit(editor, frame, ops.step(sel[0], -1)) }
      else if (cur && e.altKey && e.key === 'ArrowDown') { eat(); commit(editor, frame, ops.step(sel[0], 1)) }
      else if (cur && !mod && e.key === 'ArrowUp') { eat(); go(parentOf(cur)) }
      else if (cur && !mod && e.key === 'ArrowDown') { eat(); go(childOf(cur)) }
      else if (cur && !mod && e.key === 'ArrowLeft') { eat(); go(siblingOf(cur, -1)) }
      else if (cur && !mod && e.key === 'ArrowRight') { eat(); go(siblingOf(cur, 1)) }
      else if (cur && e.key === 'Enter') { eat(); editText(editor, frame, sel[0]) }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [frame, sel, editor])

  // drag & drop reordering. tldraw swallows drag/drop events that bubble out of non-canvas UI, so listen on the list itself
  useEffect(() => {
    const el = box.current
    if (!el || !frame) return
    const rowOf = (e: DragEvent) => (e.target as HTMLElement | null)?.closest?.('[data-layer]') as HTMLElement | null
    const whereOf = (e: DragEvent, row: HTMLElement): 'before' | 'after' | 'inside' => {
      const r = row.getBoundingClientRect(), y = (e.clientY - r.top) / r.height
      return y < 0.28 ? 'before' : y > 0.72 ? 'after' : 'inside'
    }
    const over = (e: DragEvent) => {
      const row = rowOf(e)
      if (dragging.current == null || !row) return
      e.preventDefault()
      setDrop({ i: Number(row.dataset.layer), where: whereOf(e, row) })
    }
    const dropped = (e: DragEvent) => {
      const row = rowOf(e), from = dragging.current
      dragging.current = null; setDrop(null)
      if (!row || from == null) return
      e.preventDefault()
      const to = Number(row.dataset.layer)
      if (to !== from) commit(editor, frame, ops.move(from, to, whereOf(e, row)))
    }
    el.addEventListener('dragover', over); el.addEventListener('drop', dropped)
    return () => { el.removeEventListener('dragover', over); el.removeEventListener('drop', dropped) }
  }, [frame, editor, !!shape])

  // keep the selected row visible
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => { box.current?.querySelector('[data-sel="1"]')?.scrollIntoView({ block: 'nearest' }) }, [sel, st.ver])

  if (!frame || !shape) {
    if (embedded) {
      return (
        <Text size="sm" className="text-zinc-500">
          Double-click a frame on the canvas to edit its layers, text, and styles here.
        </Text>
      )
    }
    return null
  }

  const flat: { n: LNode; depth: number }[] = []
  const walk = (list: LNode[], depth: number) => list.forEach((n) => { flat.push({ n, depth }); if (!collapsed.has(n.i)) walk(n.kids, depth + 1) })
  walk(tree, 0)

  const toggleCollapse = (i: number) => setCollapsed((c) => { const x = new Set(c); x.has(i) ? x.delete(i) : x.add(i); return x })
  const pickRow = (i: number, e: React.MouseEvent) => inspect.set({ sel: e.shiftKey ? (sel.includes(i) ? sel.filter((x) => x !== i) : [...sel, i]) : [i], compField: null })

  const one = sel.length === 1 ? liveEl(frame, sel[0]) : null
  const isInstance = sel.length === 1 && !!one?.hasAttribute('data-pf-comp')
  const anyHidden = sel.some((i) => liveEl(frame, i)?.style.display === 'none')
  const applyTokens = () => (sel.length ? applyFoundationToElements(editor, frame, sel, tokens) : applyFoundationOnFrame(editor, frame, tokens, st))

  const shell = embedded
    ? 'flex min-h-0 flex-1 flex-col gap-2 overflow-hidden'
    : 'absolute bottom-20 z-300 flex w-[260px] flex-col gap-2 overflow-hidden'
  const shellPos = embedded ? undefined : { left: SIDEBAR_CLEARANCE, top: CANVAS_TOP }

  const body = (
    <>
      <div className="flex items-center justify-between">
        <Text className={`font-semibold ${embedded ? 'text-white' : ''}`}>Layers · {shape.props.fid}</Text>
        <Tooltip content="Done (Esc)"><Button size="xs" variant="ghost" square icon={XMarkIcon} aria-label="Done" onClick={() => inspect.exit()} /></Tooltip>
      </div>

      {!shape.props.raw && (
        <div
          className="rounded-lg border border-dashed border-zinc-600 bg-zinc-900/40 px-2 py-2 text-center text-[11px] text-zinc-500"
          onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy' }}
          onDrop={(e) => {
            e.preventDefault()
            const id = e.dataTransfer.getData('application/x-pf-comp')
            if (id) placeComponentOnFrame(editor, frame, id)
          }}
        >
          Drag a component from Library here, or use Place while this frame is open
        </div>
      )}

      <div ref={box} className={`min-h-[120px] flex-1 overflow-y-auto rounded-lg border py-1 ${embedded ? 'border-zinc-800' : 'border-zinc-200/70 dark:border-white/10'}`} onPointerLeave={() => inspect.set({ hover: null })}>
        {flat.length === 0 && <Text size="sm" variant="subtle" className="px-3 py-2">Nothing selectable in this frame.</Text>}
        {flat.map(({ n, depth }) => {
          const on = sel.includes(n.i)
          const dz = drop?.i === n.i ? drop.where : null
          return (
            <div
              key={n.i}
              role="treeitem"
              aria-selected={on}
              data-sel={on ? 1 : 0}
              data-layer={n.i}
              draggable={depth > 0 || n.tag !== 'body'}
              onDragStart={(e) => { dragging.current = n.i; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(n.i)) }}
              onDragLeave={() => setDrop((d) => (d?.i === n.i ? null : d))}
              onDragEnd={() => { dragging.current = null; setDrop(null) }}
              onClick={(e) => pickRow(n.i, e)}
              onDoubleClick={() => editText(editor, frame, n.i)}
              onMouseEnter={() => inspect.set({ hover: n.i })}
              className={`group flex h-7 cursor-default items-center gap-1 pr-1 text-sm ${on ? 'bg-blue-500/15' : 'hover:bg-black/5 dark:hover:bg-white/10'} ${n.hidden ? 'opacity-50' : ''}`}
              style={{ paddingLeft: 6 + depth * 12, boxShadow: dz === 'before' ? 'inset 0 2px 0 #3b82f6' : dz === 'after' ? 'inset 0 -2px 0 #3b82f6' : dz === 'inside' ? 'inset 0 0 0 1.5px #3b82f6' : undefined }}
            >
              <span className="flex w-4 shrink-0 justify-center">
                {n.kids.length > 0 && (
                  <button type="button" aria-label={collapsed.has(n.i) ? 'Expand' : 'Collapse'} className="flex size-4 items-center justify-center rounded text-zinc-500 hover:text-zinc-900 dark:hover:text-white" onClick={(e) => { e.stopPropagation(); toggleCollapse(n.i) }}>
                    {collapsed.has(n.i) ? <ChevronRightIcon className="size-3" /> : <ChevronDownIcon className="size-3" />}
                  </button>
                )}
              </span>
              <span className="min-w-0 flex-1 truncate font-mono text-[12px]">{n.label}</span>
              <button
                type="button"
                aria-label={n.hidden ? 'Show' : 'Hide'}
                className={`flex size-5 shrink-0 items-center justify-center rounded text-zinc-500 hover:text-zinc-900 dark:hover:text-white ${n.hidden ? '' : 'opacity-0 group-hover:opacity-100'}`}
                onClick={(e) => { e.stopPropagation(); commit(editor, frame, ops.hide([n.i], !n.hidden)); inspect.set({ sel: [n.i] }) }}
              >
                {n.hidden ? <EyeSlashIcon className="size-3.5" /> : <EyeIcon className="size-3.5" />}
              </button>
            </div>
          )
        })}
      </div>

      {sel.length === 0 ? (
        <div className="space-y-2">
          <Text size="sm" variant="subtle">Click an element on the frame or in the list. ↑ parent · ↓ child · ←→ siblings · double-click text to edit · Esc to leave.</Text>
          <div className="flex flex-wrap gap-1">
            <Button
              size="xs"
              variant="subtle"
              data-testid="layers-save-template"
              onClick={() => {
                const n = prompt('Template name', shape.props.title || 'Email template') || ''
                if (n.trim()) saveFrameAsEmailTemplate(editor, frame, n)
              }}
            >
              Save as template
            </Button>
            <Button
              size="xs"
              variant="subtle"
              data-testid="layers-export-html"
              disabled={shape.props.loading}
              onClick={() => exportHtmlFrame(shape.props, tokens, brand.logo)}
            >
              Export HTML
            </Button>
            {templates.length > 0 && (
              <select
                className="max-w-[140px] rounded border border-zinc-200 bg-white px-1 py-0.5 text-xs dark:border-white/15 dark:bg-zinc-900"
                data-testid="layers-apply-template"
                defaultValue=""
                onChange={(e) => {
                  const id = e.target.value
                  if (id) {
                    applyEmailTemplateToFrame(editor, frame, id)
                    e.target.value = ''
                  }
                }}
              >
                <option value="">Apply template…</option>
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>{t.id} · {t.name}</option>
                ))}
              </select>
            )}
          </div>
        </div>
      ) : (
        <div className="max-h-[48%] space-y-2 overflow-y-auto" data-testid="inspector">
          <div className="flex items-center justify-between gap-1">
            <Badge size="sm">{sel.length > 1 ? `${sel.length} elements` : one?.localName || '…'}</Badge>
            <div className="flex gap-0.5">
              <Tooltip content={sel.length ? 'Map selection to foundation variables' : 'Apply foundation across this frame'}>
                <Button size="xs" variant="subtle" data-testid="apply-foundation" onClick={applyTokens}>Foundation</Button>
              </Tooltip>
              <Tooltip content="Move up (⌥↑)"><Button size="xs" variant="ghost" square icon={ArrowUpIcon} aria-label="Move up" disabled={sel.length !== 1} onClick={() => commit(editor, frame, ops.step(sel[0], -1))} /></Tooltip>
              <Tooltip content="Move down (⌥↓)"><Button size="xs" variant="ghost" square icon={ArrowDownIcon} aria-label="Move down" disabled={sel.length !== 1} onClick={() => commit(editor, frame, ops.step(sel[0], 1))} /></Tooltip>
              <Tooltip content={anyHidden ? 'Show' : 'Hide'}><Button size="xs" variant="ghost" square icon={anyHidden ? EyeSlashIcon : EyeIcon} aria-label="Toggle visibility" onClick={() => commit(editor, frame, ops.hide(sel, !anyHidden))} /></Tooltip>
              <Tooltip content="Duplicate (⌘D)"><Button size="xs" variant="ghost" square icon={DocumentDuplicateIcon} aria-label="Duplicate" onClick={() => commit(editor, frame, ops.duplicate(sel))} /></Tooltip>
              <Tooltip content="Delete (⌫)"><Button size="xs" variant="ghost" square icon={TrashIcon} aria-label="Delete" onClick={() => commit(editor, frame, ops.remove(sel))} /></Tooltip>
            </div>
          </div>

          {sel.length > 0 && !isInstance && (
            <div className="flex flex-wrap gap-1">
              <Button
                size="xs"
                variant="subtle"
                data-testid="make-component"
                onClick={() => {
                  const n = prompt('Component name') || 'Component'
                  if (!n) return
                  createFromSelection(editor, frame, sel, n)
                  inspect.bump()
                }}
              >Make component</Button>
              {shape.props.raw && (
                <Text size="sm" variant="subtle" className="w-full">Captures: adds to Library only (page stays read-only).</Text>
              )}
              {comps.length > 0 && (
                <select
                  className="max-w-[120px] rounded border border-zinc-200 bg-white px-1 py-0.5 text-xs dark:border-white/15 dark:bg-zinc-900"
                  data-testid="insert-component"
                  defaultValue=""
                  onChange={(e) => { const id = e.target.value; if (id) { insertInstance(editor, frame, id, sel); e.target.value = '' } }}
                >
                  <option value="">Insert…</option>
                  {comps.map((c) => <option key={c.id} value={c.id}>{c.id} · {c.name}</option>)}
                </select>
              )}
            </div>
          )}
          {isInstance && (
            <Text size="sm" className="text-[11px] leading-snug text-zinc-500" data-testid="instance-layer-hint">
              <span className="font-mono text-zinc-400">{one?.getAttribute('data-pf-comp')}</span>
              {st.compField ? ` › ${st.compField}` : ''} — variants and content live in the right <span className="text-zinc-400">Component</span> panel.
            </Text>
          )}
          {one && !isInstance && one.children.length === 0 && (
            <Field label="Text">
              <Input key={`t${sel[0]}-${st.ver}`} size="sm" defaultValue={one.textContent || ''} onBlur={(e) => { if (e.target.value !== (one.textContent || '')) commit(editor, frame, ops.text(sel[0], e.target.value)) }} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }} />
            </Field>
          )}
          {!isInstance && STYLE_ROWS.map(([prop, label, colors]) => {
            const el = liveEl(frame, sel[0])
            const inline = el?.style.getPropertyValue(prop) || ''
            const computed = el ? el.ownerDocument.defaultView?.getComputedStyle(el).getPropertyValue(prop) || '' : ''
            return (
              <Field key={prop} label={label}>
                <div className="flex items-center gap-1.5">
                  <Input
                    key={`${prop}${sel.join()}-${st.ver}`}
                    size="sm"
                    data-prop={prop}
                    placeholder={computed}
                    defaultValue={inline}
                    onBlur={(e) => { if (e.target.value.trim() !== inline) commit(editor, frame, ops.style(sel, prop, e.target.value)) }}
                    onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }}
                  />
                </div>
                {colors && (
                  <div className="mt-1 flex flex-wrap gap-1">
                    {TOKEN_VARS.map(([k, v, name]) => (
                      <Tooltip key={v} content={`${name} · var(${v})`}>
                        <button type="button" aria-label={`${label}: ${name}`} data-token={v} onClick={() => commit(editor, frame, ops.style(sel, prop, `var(${v})`))} className="size-5 rounded-full border border-black/15 dark:border-white/25" style={{ background: tokens[k] as string }} />
                      </Tooltip>
                    ))}
                  </div>
                )}
              </Field>
            )
          })}
          <Text size="sm" variant="subtle">Tip: the chat now sees this selection — try “make this bigger”.</Text>
        </div>
      )}
    </>
  )

  if (embedded) {
    return (
      <div data-testid="layers-panel" className={shell}>
        {body}
      </div>
    )
  }

  return (
    <ShellCard data-testid="layers-panel" onPointerDown={(e) => e.stopPropagation()} onWheel={(e) => e.stopPropagation()} className={shell} style={shellPos}>
      {body}
    </ShellCard>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <Text size="sm" variant="subtle" className="mb-0.5">{label}</Text>
      {children}
    </div>
  )
}
