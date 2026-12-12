import { useEffect, useRef, useState } from 'react'
import { BaseBoxShapeUtil, HTMLContainer, T, TLShape, RecordProps, useEditor, useValue, createShapeId } from 'tldraw'
import { Button, Callout, Input, Select, Skeleton, Text } from '@fluxui-dev/react'
import { ArrowLeftIcon, ArrowPathIcon, ArrowRightIcon, CameraIcon } from '@fluxui-dev/react/icons'
import { attachImage, capture, ensureConn, send, useBrowserState, viewportOf } from './browserClient'
import { focusShapes, nextKey } from './canvas'
import { harvestLogos } from './logos'
import { assetStore } from './assets'
import { tokenStore } from './tokens'
import { preventDefaultIfPossible } from './domEvents'

declare module 'tldraw' {
  interface TLGlobalShapePropsMap {
    'browser-frame': { w: number; h: number; fid: string; url?: string }
  }
}
export type BrowserShape = TLShape<'browser-frame'>

export const TOOLBAR_H = 48
// Viewport presets: the page is rendered at exactly this size (1 CSS px = 1 stream px), the shape just scales it on the canvas.
export const SIZES: Record<string, [number, number]> = { fhd: [1920, 1080], hd: [1280, 720], laptop: [1440, 900], tablet: [820, 1180], mobile: [390, 844] }

function BrowserView({ shape }: { shape: BrowserShape }) {
  const editor = useEditor()
  const { w, h, fid } = shape.props
  const sw = w, sh = h - TOOLBAR_H // the remote viewport has the size of the screen area
  const state = useBrowserState(shape.id)
  const editing = useValue('editing', () => editor.getEditingShapeId() === shape.id, [editor, shape.id])
  const [address, setAddress] = useState('')
  const [mode, setMode] = useState<'view' | 'full' | 'image'>('view')
  const [note, setNote] = useState('')
  // what a capture does with the Foundation: keep it (restyle the page later) or take the page's own colors, fonts and radius
  const [theme, setThemeState] = useState<'keep' | 'page'>(() => { try { return localStorage.getItem('pf:capture-theme') === 'page' ? 'page' : 'keep' } catch { return 'keep' } })
  const setTheme = (v: 'keep' | 'page') => { setThemeState(v); try { localStorage.setItem('pf:capture-theme', v) } catch { /* private mode */ } }
  const sizeKey = Object.entries(SIZES).find(([, [pw, ph]]) => pw === sw && ph === sh)?.[0] ?? 'custom'
  const setSize = (k: string) => {
    const dims = SIZES[k]
    if (dims) editor.updateShape({ id: shape.id, type: 'browser-frame', props: { w: dims[0], h: dims[1] + TOOLBAR_H } })
  }
  const imgRef = useRef<HTMLImageElement>(null)
  const screenRef = useRef<HTMLDivElement>(null)
  const lastSize = useRef({ w: sw, h: sh })

  // connect once per shape (the connection outlives this component, see browserClient)
  useEffect(() => { ensureConn(shape.id, fid, sw, sh, false, shape.props.url) }, [shape.id])
  // remember the page so reopening the project restores it (debounced; only real http(s) pages)
  useEffect(() => {
    if (!/^https?:/i.test(state.url) || state.url === shape.props.url) return
    const t = setTimeout(() => editor.updateShape({ id: shape.id, type: 'browser-frame', props: { url: state.url } }), 1200)
    return () => clearTimeout(t)
  }, [state.url])
  useEffect(() => { attachImage(shape.id, imgRef.current); return () => attachImage(shape.id, null) }, [shape.id, state.hasFrame])
  useEffect(() => { if (state.url && document.activeElement?.tagName !== 'INPUT') setAddress(state.url) }, [state.url])

  // resizing the shape resizes the remote viewport too (responsive testing), debounced
  useEffect(() => {
    if (lastSize.current.w === sw && lastSize.current.h === sh) return
    const t = setTimeout(() => { lastSize.current = { w: sw, h: sh }; send(shape.id, { t: 'resize', w: sw, h: sh }) }, 400)
    return () => clearTimeout(t)
  }, [sw, sh])

  // screen coordinates -> remote page coordinates
  const toRemote = (e: { clientX: number; clientY: number }) => {
    const r = imgRef.current!.getBoundingClientRect()
    const v = viewportOf(shape.id)
    return { x: ((e.clientX - r.left) / r.width) * v.w, y: ((e.clientY - r.top) / r.height) * v.h }
  }

  // wheel must be a non-passive native listener so the canvas doesn't zoom/pan while you scroll the page
  useEffect(() => {
    const el = screenRef.current
    if (!el || !editing) return
    const onWheel = (e: WheelEvent) => {
      preventDefaultIfPossible(e)
      e.stopPropagation()
      send(shape.id, { t: 'mouse', type: 'wheel', ...toRemote(e), dx: e.deltaX, dy: e.deltaY })
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [editing, shape.id])
  useEffect(() => { if (editing) screenRef.current?.focus() }, [editing])

  const moveRaf = useRef(0)
  const button = (e: React.PointerEvent) => (e.button === 2 ? 'right' : e.button === 1 ? 'middle' : 'left')

  const go = () => send(shape.id, { t: 'goto', url: address })
  const doCapture = async () => {
    setNote('')
    try {
      const cap = await capture(shape.id, mode)
      const id = createShapeId()
      editor.createShape({
        id, type: 'html-frame', x: shape.x + w + 60, y: shape.y,
        props: { w: cap.w, h: Math.min(cap.h, 6000), title: cap.title || cap.url, html: cap.html, digest: cap.digest, raw: true, fid: nextKey(editor, 'f'), loading: false, ...(cap.shot ? { shot: cap.shot } : {}) },
      } as any)
      editor.select(id)
      focusShapes(editor, [id])
      assetStore.add(cap.assets)
      const bits: string[] = []
      if (cap.assets?.length) bits.push(`${cap.assets.filter((a: any) => a.kind === 'svg').length} icons, ${cap.assets.filter((a: any) => a.kind === 'img').length} images saved`)
      if (theme === 'page' && cap.theme) { tokenStore.set(cap.theme); bits.push('Foundation set from this page (Reset in the Foundation panel to undo)') }
      setNote([cap.note, ...bits].filter(Boolean).join(' · '))
      if (cap.kind === 'html') harvestLogos(cap.html, cap.title || cap.url)
    } catch (e: any) { setNote(e.message) }
  }

  return (
    <HTMLContainer
      style={{ width: w, height: h, borderRadius: 8, overflow: 'hidden', background: '#fff', pointerEvents: 'all', position: 'relative',
        boxShadow: editing ? '0 0 0 2px #3b82f6, 0 6px 24px rgba(0,0,0,.12)' : '0 0 0 1px rgba(0,0,0,.12), 0 6px 24px rgba(0,0,0,.08)' }}
    >
      {/* toolbar: empty space drags the shape, controls stop the pointer so they stay clickable */}
      <div className="absolute inset-x-0 top-0 flex items-center gap-2 border-b border-zinc-200 bg-zinc-50 px-2 dark:border-white/10 dark:bg-zinc-800" style={{ height: TOOLBAR_H }}>
        <Text size="sm" variant="subtle" inline className="cursor-grab px-1 font-mono">{fid}</Text>
        <div className="flex min-w-0 flex-1 items-center gap-1" onPointerDown={(e) => e.stopPropagation()}>
          <Button size="xs" variant="ghost" square icon={ArrowLeftIcon} aria-label="Back" onClick={() => send(shape.id, { t: 'back' })} />
          <Button size="xs" variant="ghost" square icon={ArrowRightIcon} aria-label="Forward" onClick={() => send(shape.id, { t: 'forward' })} />
          <Button size="xs" variant="ghost" square icon={ArrowPathIcon} aria-label="Reload" onClick={() => send(shape.id, { t: 'reload' })} />
          <div className="min-w-0 flex-1">
            <Input
              size="sm" value={address} placeholder="Enter a URL and press Enter" aria-label="Address"
              onChange={(e) => setAddress(e.target.value)}
              onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') go() }}
            />
          </div>
          <div className="w-36 shrink-0">
            <Select size="sm" value={sizeKey} onValueChange={setSize} aria-label="Viewport size">
              <Select.Option value="fhd">1920×1080 Full HD</Select.Option>
              <Select.Option value="laptop">1440×900 Laptop</Select.Option>
              <Select.Option value="hd">1280×720 HD</Select.Option>
              <Select.Option value="tablet">820×1180 Tablet</Select.Option>
              <Select.Option value="mobile">390×844 Mobile</Select.Option>
              {sizeKey === 'custom' && <Select.Option value="custom">{sw}×{sh} Custom</Select.Option>}
            </Select>
          </div>
          <div className="w-32 shrink-0">
            <Select size="sm" value={mode} onValueChange={(v) => setMode(v as any)} aria-label="Capture mode">
              <Select.Option value="view">Visible area</Select.Option>
              <Select.Option value="full">Full page</Select.Option>
              <Select.Option value="image">Screenshot</Select.Option>
            </Select>
          </div>
          <div className="w-40 shrink-0">
            <Select size="sm" value={theme} onValueChange={(v) => setTheme(v as 'keep' | 'page')} aria-label="Capture theme">
              <Select.Option value="keep">Keep my theme</Select.Option>
              <Select.Option value="page">Use page theme</Select.Option>
            </Select>
          </div>
          <Button size="sm" variant="primary" icon={CameraIcon} loading={state.capturing} disabled={state.status !== 'live'} onClick={doCapture}>Capture</Button>
        </div>
      </div>

      <div
        ref={screenRef}
        tabIndex={0}
        className="absolute inset-x-0 bottom-0 bg-white outline-none"
        style={{ top: TOOLBAR_H, cursor: editing ? 'default' : 'inherit' }}
        onPointerDown={(e) => {
          if (!editing) return
          e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); screenRef.current?.focus()
          send(shape.id, { t: 'mouse', type: 'down', ...toRemote(e), button: button(e), clickCount: e.detail || 1 })
        }}
        onPointerMove={(e) => {
          if (!editing) return
          e.stopPropagation()
          const p = toRemote(e)
          cancelAnimationFrame(moveRaf.current)
          moveRaf.current = requestAnimationFrame(() => send(shape.id, { t: 'mouse', type: 'move', ...p }))
        }}
        onPointerUp={(e) => { if (!editing) return; e.stopPropagation(); send(shape.id, { t: 'mouse', type: 'up', ...toRemote(e), button: button(e), clickCount: e.detail || 1 }) }}
        onContextMenu={(e) => { if (editing) e.preventDefault() }}
        onKeyDown={(e) => {
          if (!editing || e.key === 'Escape') return // Escape leaves interaction mode (tldraw handles it)
          if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v') return // let the paste event deliver the text
          e.preventDefault(); e.stopPropagation()
          send(shape.id, { t: 'key', down: true, key: e.key, ctrl: e.ctrlKey, meta: e.metaKey })
        }}
        onKeyUp={(e) => { if (!editing || e.key === 'Escape') return; e.preventDefault(); e.stopPropagation(); send(shape.id, { t: 'key', down: false, key: e.key }) }}
        onPaste={(e) => { if (!editing) return; e.preventDefault(); e.stopPropagation(); send(shape.id, { t: 'text', text: e.clipboardData.getData('text') }) }}
      >
        {state.hasFrame ? (
          <img ref={imgRef} alt="" draggable={false} className="block h-full w-full select-none" style={{ pointerEvents: 'none' }} />
        ) : state.status === 'error' || state.status === 'closed' ? (
          <div className="p-6"><Callout variant="danger" heading="Browser unavailable" text={state.error || 'Disconnected'} actions={<Button size="sm" onClick={() => ensureConn(shape.id, fid, sw, sh, true, shape.props.url)}>Reconnect</Button>} /></div>
        ) : (
          <Skeleton.Group animate="shimmer" className="space-y-4 p-8"><Skeleton.Line size="lg" className="w-1/3" /><Skeleton className="h-10 w-2/3" /><Skeleton className="h-40 w-full" /></Skeleton.Group>
        )}
        {state.hasFrame && state.status !== 'live' && (
          <div className="absolute inset-0 flex items-center justify-center bg-white/70"><Button onClick={() => ensureConn(shape.id, fid, sw, sh, true, shape.props.url)}>Disconnected · Reconnect</Button></div>
        )}
        {state.status === 'live' && !editing && (
          <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-zinc-900/80 px-3 py-1"><Text size="sm" className="!text-white">Double-click to interact · Esc to leave</Text></div>
        )}
        {(note || state.error) && state.status === 'live' && (
          <div className="absolute inset-x-3 top-3"><Callout variant={note ? 'default' : 'warning'} text={note || state.error} /></div>
        )}
      </div>
    </HTMLContainer>
  )
}

export class BrowserShapeUtil extends BaseBoxShapeUtil<BrowserShape> {
  static override type = 'browser-frame' as const
  static override props: RecordProps<BrowserShape> = { w: T.number, h: T.number, fid: T.string, url: T.string.optional() }
  getDefaultProps(): BrowserShape['props'] { return { w: 1920, h: 1080 + TOOLBAR_H, fid: 'b1', url: '' } }
  override canEdit() { return true }
  component(shape: BrowserShape) { return <BrowserView shape={shape} /> }
  override getIndicatorPath(shape: BrowserShape) { const p = new Path2D(); p.rect(0, 0, shape.props.w, shape.props.h); return p }
}
