import { useState } from 'react'
import { useEditor, createShapeId } from 'tldraw'
import { focusShapes, htmlFrames, nextKey } from './canvas'
import { harvestLogos } from './logos'
import { glass } from './glass'
import { TOOLBAR_H } from './BrowserShape'
import { BrowserShape } from './BrowserShape'
import { PlusIcon } from '@fluxui-dev/react/icons'
import { Button, Heading, Input, Modal, Select, Text, Textarea } from '@fluxui-dev/react'

const sizes: Record<string, { label: string; w: number; h: number }> = {
  desktop: { label: 'Desktop · 1280 × 800', w: 1280, h: 800 },
  tablet: { label: 'Tablet · 820 × 1100', w: 820, h: 1100 },
  mobile: { label: 'Mobile · 390 × 844', w: 390, h: 844 },
  card: { label: 'Component · 520 × 380', w: 520, h: 380 },
}

export function ImportDialog() {
  const editor = useEditor()
  const [open, setOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [html, setHtml] = useState('')
  const [size, setSize] = useState('desktop')

  function newBrowser() {
    const shapes = editor.getCurrentPageShapes()
    const right = shapes.length ? Math.max(...shapes.map((s) => s.x + ((s.props as any).w || 0))) : 0
    const top = shapes.length ? Math.min(...shapes.map((s) => s.y)) : 0
    const id = createShapeId()
    editor.createShape({ id, type: 'browser-frame', x: right + 60, y: top, props: { w: 1920, h: 1080 + TOOLBAR_H, fid: nextKey(editor, 'b') } } as any)
    editor.select(id)
    focusShapes(editor, [id])
  }

  function addFrame() {
    if (!html.trim()) return
    const frames = htmlFrames(editor)
    const right = frames.length ? Math.max(...frames.map((f) => f.x + f.props.w)) : 0
    const top = frames.length ? Math.min(...frames.map((f) => f.y)) : 0
    const { w, h } = sizes[size]
    const id = createShapeId()
    editor.createShape({
      id, type: 'html-frame', x: right + 60, y: top,
      props: { w, h, title: title.trim() || 'Imported page', html, raw: true, digest: '', fid: nextKey(editor, 'f') },
    } as any)
    editor.select(id)
    focusShapes(editor, [id])
    harvestLogos(html, title.trim() || 'Imported page')
    setOpen(false)
    setHtml('')
    setTitle('')
  }

  return (
    <>
      <div onPointerDown={(e) => e.stopPropagation()} className={`absolute left-1/2 top-3 z-300 flex -translate-x-1/2 gap-1 rounded-2xl p-1 ${glass}`}>
        <Button size="sm" variant="ghost" icon={PlusIcon} onClick={newBrowser}>New browser</Button>
        <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>Import HTML</Button>
      </div>
      <Modal open={open} onOpenChange={setOpen} className="w-[min(640px,92vw)] space-y-5">
        <div className="space-y-1">
          <Heading size="lg" level={2}>Import HTML</Heading>
          <Text size="sm" variant="subtle">
            Paste a page's HTML (e.g. “Copy outerHTML” from DevTools). It renders as-is on the canvas;
            generating from it applies your Foundation.
          </Text>
        </div>
        <Input label="Name" placeholder="Pricing page" value={title} onChange={(e) => setTitle(e.target.value)} />
        <Select label="Frame size" value={size} onValueChange={setSize}>
          {Object.entries(sizes).map(([k, v]) => <Select.Option key={k} value={k}>{v.label}</Select.Option>)}
        </Select>
        <Textarea label="HTML" rows={10} placeholder="<!doctype html>…" value={html} onChange={(e) => setHtml(e.target.value)} />
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
          <Button variant="primary" disabled={!html.trim()} onClick={addFrame}>Add to canvas</Button>
        </div>
      </Modal>
    </>
  )
}
