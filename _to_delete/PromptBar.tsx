import { useState } from 'react'
import { useEditor, useValue, createShapeId, Box, TLShapeId } from 'tldraw'
import { Button, Callout, Card, Input, Progress, Radio, Text } from '@fluxui-dev/react'
import { focusBounds } from './viewport'
import { tokensToCss, tokenStore } from './tokens'
import type { HtmlFrameShape } from './HtmlFrameShape'

const GAP = 40

export function PromptBar() {
  const editor = useEditor()
  const [text, setText] = useState('')
  const [count, setCount] = useState('3')
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState({ done: 0, total: 0 })
  const [result, setResult] = useState<{ kind: 'success' | 'warning' | 'danger'; message: string } | null>(null)

  const source = useValue(
    'selected frame',
    () => {
      const s = editor.getOnlySelectedShape()
      return s && s.type === 'html-frame' ? (s as HtmlFrameShape) : null
    },
    [editor]
  )

  async function generate() {
    if (!source || !text.trim() || busy) return
    const n = Number(count)
    const instruction = text.trim()
    setBusy(true)
    setResult(null)
    setProgress({ done: 0, total: n })

    // New row of loading frames under everything on the canvas, aligned with the source.
    const frames = editor.getCurrentPageShapes().filter((s) => s.type === 'html-frame') as HtmlFrameShape[]
    const bottom = Math.max(...frames.map((f) => f.y + f.props.h))
    const { w, h } = source.props
    const ids: TLShapeId[] = Array.from({ length: n }, () => createShapeId())
    editor.createShapes(
      ids.map((id, i) => ({
        id, type: 'html-frame', x: source.x + i * (w + GAP), y: bottom + 80,
        props: { w, h, title: n > 1 ? `${instruction.slice(0, 32)} · v${i + 1}` : instruction.slice(0, 40), html: '', loading: true },
      })) as any
    )
    const bounds = Box.Common(ids.map((id) => editor.getShapePageBounds(id)!))
    focusBounds(editor, bounds)

    const tokensCss = tokensToCss(tokenStore.get())
    let warnings = 0
    let failures: string[] = []

    await Promise.all(
      ids.map(async (id, i) => {
        try {
          const res = await fetch('/api/generate', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              sourceHtml: source.props.html, instruction, tokensCss, width: w,
              variantIndex: i, variantCount: n,
            }),
          })
          const data = await res.json()
          if (!res.ok) throw new Error(data.error || 'Request failed')
          if (data.warnings.length) warnings++
          editor.updateShape({ id, type: 'html-frame', props: { html: data.html, loading: false } } as any)
        } catch (e: any) {
          failures.push(e.message)
          editor.deleteShape(id)
        } finally {
          setProgress((p) => ({ ...p, done: p.done + 1 }))
        }
      })
    )

    if (failures.length === n) setResult({ kind: 'danger', message: failures[0] })
    else if (failures.length) setResult({ kind: 'warning', message: `${n - failures.length} of ${n} generated. ${failures[0]}` })
    else if (warnings) setResult({ kind: 'warning', message: `${n} generated; ${warnings} still broke a foundation rule after retries.` })
    else setResult({ kind: 'success', message: `${n} ${n === 1 ? 'variation' : 'variations'} generated, all within the foundation.` })
    setBusy(false)
  }

  return (
    <Card
      size="sm"
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
      className="absolute bottom-18 left-1/2 z-300 w-[min(720px,92vw)] -translate-x-1/2 space-y-3 shadow-xl"
    >
      <div className="flex items-end gap-2">
        <div className="min-w-0 flex-1">
          <Input
            value={text}
            disabled={!source || busy}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') generate() }}
            placeholder={source ? `Describe a variation of “${source.props.title}”…` : 'Select a frame on the canvas first'}
          />
        </div>
        <Radio.Group variant="segmented" size="sm" value={count} onValueChange={(v) => setCount(String(v))} disabled={busy} aria-label="Number of variations">
          {['1', '2', '3', '4'].map((v) => <Radio key={v} value={v} label={v} />)}
        </Radio.Group>
        <Button variant="primary" loading={busy} disabled={!source || !text.trim()} onClick={generate}>
          Generate
        </Button>
      </div>

      {busy && (
        <div className="space-y-1">
          <Progress value={(progress.done / progress.total) * 100} />
          <Text size="sm" variant="subtle">{progress.done} of {progress.total} done</Text>
        </div>
      )}
      {!busy && result && <Callout variant={result.kind} text={result.message} inline />}
    </Card>
  )
}
