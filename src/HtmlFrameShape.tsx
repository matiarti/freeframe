import { useEffect, useRef } from 'react'
import { BaseBoxShapeUtil, HTMLContainer, T, TLShape, RecordProps, useEditor } from 'tldraw'
import { Skeleton, Text } from '@fluxui-dev/react'
import { buildSrcDoc, stripScriptsForSandbox } from './frameDoc'
import { prepareFrameFontAwesome } from './fontAwesome'
import { useTokens } from './tokens'
import { useBrand } from './logos'
import { useAssetVersion } from './assets'
import { injectComponentSlots, setInstanceField, useComponents } from './components'
import { annotate, commit, iframes, inspect, liveCompField, liveEl, ops, useInspect } from './inspect'
import { FRAME_TITLE_H, MIN_FRAME_H, fitFrameHeightToContent } from './frameSizing'
import { preventDefaultIfPossible } from './domEvents'

declare module 'tldraw' {
  interface TLGlobalShapePropsMap {
    'html-frame': {
      w: number
      h: number
      title: string
      html: string
      /** true while a generation request is in flight */
      loading: boolean
      /** true for imported/captured pages: rendered as-is, without the foundation injected */
      raw: boolean
      /** compact description of a captured page, for the AI (stylesheet-free) */
      digest: string
      /** short id the chat uses: f1, f2 … */
      fid: string
      /** small reference screenshot of a captured page (the AI can look at it once when rebuilding) */
      shot?: string
    }
  }
}

export type HtmlFrameShape = TLShape<'html-frame'>

const TITLE_H = FRAME_TITLE_H

function afterLayout(cb: () => void) {
  requestAnimationFrame(() => requestAnimationFrame(cb))
}

function FrameView({ shape }: { shape: HtmlFrameShape }) {
  const editor = useEditor()
  const tokens = useTokens() // re-renders every frame when the foundation changes
  const brand = useBrand()   // ...and when the logo changes
  useAssetVersion()          // ...and when captured images/icons arrive
  const compRev = useComponents() // ...and when a component master changes
  const { w, h, title, html, loading, raw, fid } = shape.props
  const ref = useRef<HTMLIFrameElement>(null)
  const active = useInspect().frame === shape.id
  const bindIframe = (el: HTMLIFrameElement | null) => {
    ref.current = el
    if (el) iframes.set(shape.id, el)
    else if (iframes.get(shape.id) === ref.current) iframes.delete(shape.id)
  }
  useEffect(() => () => { iframes.delete(shape.id) }, [shape.id])
  const logoOpts = { logo: brand.logo, appearance: tokens.appearance }
  const syncHeight = (doc?: Document | null) => {
    const d = doc ?? ref.current?.contentDocument
    if (!d || loading) return
    if (!raw) injectComponentSlots(d, logoOpts)
    const cur = editor.getShape(shape.id) as HtmlFrameShape | undefined
    if (!cur) return
    afterLayout(() => fitFrameHeightToContent(editor, shape.id, d, cur.props.h))
  }
  useEffect(() => {
    syncHeight()
  }, [html, compRev, raw, tokens.appearance, brand.logo, loading, shape.id, editor])
  const marked = annotate(html)
  const srcDoc = stripScriptsForSandbox(
    raw ? prepareFrameFontAwesome(marked, { allowScripts: false }) : buildSrcDoc(marked, tokens, brand.logo, false),
  )
  const iframeKey = `${shape.id}:${compRev}`
  return (
    <HTMLContainer
      style={{
        width: w,
        height: h,
        borderRadius: 8,
        boxShadow: active ? '0 0 0 2px #3b82f6, 0 6px 24px rgba(0,0,0,.08)' : '0 0 0 1px rgba(0,0,0,.12), 0 6px 24px rgba(0,0,0,.08)',
        background: '#fff',
        overflow: 'hidden',
        pointerEvents: 'all',
        position: 'relative',
      }}
    >
      <div
        className="absolute inset-x-0 top-0 z-10 flex cursor-grab items-center gap-2 border-b border-zinc-200 bg-zinc-50 px-3 active:cursor-grabbing dark:border-white/10 dark:bg-zinc-800"
        style={{ height: TITLE_H }}
        title="Drag from here to move the frame"
      >
        <Text size="sm" variant="subtle" inline className="font-mono">{fid}</Text>
        <Text size="sm" className="truncate">{title}</Text>
        {raw && <Text size="sm" variant="subtle" inline>· {shape.props.digest ? 'captured' : 'imported'}</Text>}
      </div>
      {loading ? (
        <Skeleton.Group animate="shimmer" className="absolute inset-x-0 bottom-0 space-y-4 bg-white p-8 dark:bg-zinc-900" style={{ top: TITLE_H }}>
          <Skeleton.Line size="lg" className="w-1/3" />
          <Skeleton className="h-10 w-3/4" />
          <Skeleton.Line className="w-2/3" />
          <Skeleton.Line className="w-1/2" />
          <Skeleton className="h-24 w-full" />
        </Skeleton.Group>
      ) : (
        // pointer-events none so the canvas can drag/select; interaction toggle comes later
        <>
          {/* same-origin but script-less: the page cannot run code, while the editor can read the DOM to select elements */}
          <iframe
            key={iframeKey}
            ref={bindIframe}
            title={title}
            sandbox="allow-same-origin"
            srcDoc={srcDoc}
            onLoad={(e) => {
              const el = e.target as HTMLIFrameElement
              iframes.set(shape.id, el)
              const doc = el.contentDocument
              if (doc) syncHeight(doc)
              inspect.bump()
            }}
            style={{ position: 'absolute', top: TITLE_H, left: 0, width: '100%', height: h - TITLE_H, border: 0, pointerEvents: 'none' }}
          />
          {active && <PickLayer shape={shape} iframe={ref} />}
        </>
      )}
    </HTMLContainer>
  )
}

const BLUE = '#3b82f6'

/** Transparent layer over the iframe while a frame is "entered": hover/click pick elements, double-click edits text. */
function PickLayer({ shape, iframe }: { shape: HtmlFrameShape; iframe: React.RefObject<HTMLIFrameElement | null> }) {
  const editor = useEditor()
  const st = useInspect()
  const layer = useRef<HTMLDivElement>(null)
  const frame = shape.id as string

  useEffect(() => {
    editor.interrupt()
    const el = layer.current
    if (!el) return
    const at = (e: MouseEvent) => {
      const r = el.getBoundingClientRect()
      const k = r.width / el.offsetWidth || 1
      const hit = iframe.current?.contentDocument?.elementFromPoint((e.clientX - r.left) / k, (e.clientY - r.top) / k) as HTMLElement | null
      const fieldEl = hit?.closest('[data-pf-field]') as HTMLElement | null
      const slot = hit?.closest('[data-pf-comp]') as HTMLElement | null
      if (fieldEl && slot) {
        const root = slot.closest('[data-pf]') as HTMLElement | null
        if (root?.dataset.pf != null) {
          return { i: Number(root.dataset.pf), field: fieldEl.getAttribute('data-pf-field') }
        }
      }
      const n = hit?.closest('[data-pf]') as HTMLElement | null
      return { i: n ? Number(n.dataset.pf) : null, field: null as string | null }
    }
    const halt = (e: Event) => {
      preventDefaultIfPossible(e)
      e.stopPropagation()
    }
    const down = (e: PointerEvent) => {
      halt(e)
      if (e.button !== 0) return
      // Own the gesture so tldraw never enters translating (and pointerup is not swallowed later).
      try { el.setPointerCapture(e.pointerId) } catch { /* ignore */ }
      editor.interrupt()
      const { i, field } = at(e)
      editor.select(shape.id)
      const cur = inspect.get().sel
      inspect.set({
        sel: i == null ? [] : e.shiftKey ? (cur.includes(i) ? cur.filter((x) => x !== i) : [...cur, i]) : [i],
        compField: i != null && field && !e.shiftKey ? field : null,
      })
    }
    const move = (e: PointerEvent) => {
      halt(e)
      const { i, field } = at(e)
      const s = inspect.get()
      if (i !== s.hover || field !== s.hoverField) inspect.set({ hover: i, hoverField: field })
    }
    const up = (e: PointerEvent) => {
      halt(e)
      if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId)
      editor.interrupt()
    }
    const leave = () => inspect.set({ hover: null, hoverField: null })
    const dbl = (e: MouseEvent) => { halt(e); const { i, field } = at(e); if (i != null) editText(editor, frame, i, field) }
    el.addEventListener('pointerdown', down, true)
    el.addEventListener('pointermove', move, true)
    el.addEventListener('pointerup', up, true)
    el.addEventListener('pointerleave', leave)
    el.addEventListener('dblclick', dbl, true)
    el.addEventListener('click', halt, true)
    return () => {
      el.removeEventListener('pointerdown', down, true)
      el.removeEventListener('pointermove', move, true)
      el.removeEventListener('pointerup', up, true)
      el.removeEventListener('pointerleave', leave)
      el.removeEventListener('dblclick', dbl, true)
      el.removeEventListener('click', halt, true)
    }
  }, [editor, shape.id, frame, iframe])

  const box = (i: number | null, field: string | null) => {
    if (i == null) return null
    const e = field ? liveCompField(frame, i, field) : liveEl(frame, i)
    if (!e) return null
    const r = e.getBoundingClientRect()
    return { left: r.left, top: r.top, width: r.width, height: r.height }
  }
  const hoverTarget = st.hover != null && !(st.sel.length === 1 && st.sel[0] === st.hover && st.compField === st.hoverField) ? box(st.hover, st.hoverField) : null
  return (
    <div
      ref={layer}
      data-testid="pick-layer"
      onWheel={(e) => e.stopPropagation()}
      style={{ position: 'absolute', top: TITLE_H, left: 0, width: '100%', height: shape.props.h - TITLE_H, pointerEvents: 'all', cursor: 'default', touchAction: 'none' }}
    >
      {hoverTarget && <div style={{ position: 'absolute', ...hoverTarget, outline: `1px dashed ${BLUE}`, background: 'rgba(59,130,246,.06)', pointerEvents: 'none' }} />}
      {st.sel.map((i) => {
        const b = box(i, st.sel.length === 1 ? st.compField : null)
        return b && (
          <div key={i} data-testid="pick-box" style={{ position: 'absolute', ...b, outline: `2px solid ${BLUE}`, pointerEvents: 'none' }}>
            <span style={{ position: 'absolute', left: 0, top: b.top < 18 ? b.height : -18, background: BLUE, color: '#fff', font: '10px/16px ui-monospace, monospace', padding: '0 5px', borderRadius: 3, whiteSpace: 'nowrap' }}>
              {Math.round(b.width)}×{Math.round(b.height)}
            </span>
          </div>
        )
      })}
    </div>
  )
}

/** Edit a text element in place (leaf elements only); Enter saves, Esc cancels. */
export function editText(editor: ReturnType<typeof useEditor>, frame: string, i: number, field: string | null = inspect.get().compField) {
  const el = field ? liveCompField(frame, i, field) : liveEl(frame, i)
  if (!el || el.children.length > 0) return
  const before = el.textContent || ''
  el.contentEditable = 'plaintext-only'
  if (el.contentEditable !== 'plaintext-only') el.contentEditable = 'true'
  el.focus()
  const doc = el.ownerDocument, range = doc.createRange()
  range.selectNodeContents(el)
  doc.getSelection()?.removeAllRanges(); doc.getSelection()?.addRange(range)
  let cancelled = false
  const done = () => {
    el.removeEventListener('blur', done); el.removeEventListener('keydown', key)
    el.removeAttribute('contenteditable')
    const next = el.textContent || ''
    if (cancelled || next === before) { el.textContent = before; return }
    if (field) {
      inspect.set({ compField: field })
      setInstanceField(editor, frame, i, field, next)
    } else commit(editor, frame, ops.text(i, next))
  }
  const key = (e: KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); el.blur() }
    else if (e.key === 'Escape') { e.preventDefault(); cancelled = true; el.blur() }
    else if (e.key === ' ') { e.preventDefault(); doc.execCommand('insertText', false, ' ') } // a <button> would treat Space as a click
    e.stopPropagation()
  }
  el.addEventListener('blur', done); el.addEventListener('keydown', key)
}

export class HtmlFrameShapeUtil extends BaseBoxShapeUtil<HtmlFrameShape> {
  static override type = 'html-frame' as const
  static override props: RecordProps<HtmlFrameShape> = {
    w: T.number,
    h: T.number,
    title: T.string,
    html: T.string,
    loading: T.boolean,
    raw: T.boolean,
    digest: T.string,
    fid: T.string,
    shot: T.string.optional(),
  }

  getDefaultProps(): HtmlFrameShape['props'] {
    return { w: 480, h: MIN_FRAME_H, title: 'Frame', html: '', loading: false, raw: false, digest: '', fid: '' }
  }

  component(shape: HtmlFrameShape) {
    return <FrameView shape={shape} />
  }

  // double-clicking a selected frame is tldraw's "edit" gesture: use it to enter the frame
  override canEdit(shape: HtmlFrameShape) { return !shape.props.loading }
  override hideSelectionBoundsFg(shape: HtmlFrameShape) {
    return inspect.get().frame === shape.id
  }
  override onEditStart(shape: HtmlFrameShape) {
    this.editor.interrupt()
    inspect.enter(shape.id)
    queueMicrotask(() => this.editor.setEditingShape(null))
  }
  override onDoubleClick(shape: HtmlFrameShape) {
    if (!shape.props.loading) {
      this.editor.interrupt()
      inspect.enter(shape.id)
    }
  }

  override getIndicatorPath(shape: HtmlFrameShape) {
    const path = new Path2D()
    path.rect(0, 0, shape.props.w, shape.props.h)
    return path
  }
}
