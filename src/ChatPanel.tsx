import { useEffect, useMemo, useRef, useState } from 'react'
import { useEditor, useValue } from 'tldraw'
import { Badge, Button, Callout, Card, Heading, Progress, Select, Switch, Text, Textarea } from '@fluxui-dev/react'
import { tokensToCss, tokenStore } from './tokens'
import { logoMeta } from './logos'
import { glass } from './glass'
import { applyOp, browserShapes, collectFrames, focusShapes, htmlFrames, placementFor, type Op } from './canvas'

type Msg =
  | { id: number; role: 'user' | 'assistant'; text: string }
  | { id: number; role: 'event'; text: string }
  | { id: number; role: 'error'; text: string }
  | { id: number; role: 'usage'; text: string }

type Usage = { units: number; input_tokens: number; output_tokens: number; cache_read_input_tokens: number; cache_creation_input_tokens: number }
const BUDGETS = [50_000, 150_000, 300_000, 1_000_000]
const k = (n: number) => (n >= 1000 ? (n / 1000).toFixed(n >= 10_000 ? 0 : 1) + 'k' : String(n))

export function ChatPanel() {
  const editor = useEditor()
  const [messages, setMessages] = useState<Msg[]>([])
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const [foundation, setFoundation] = useState(true)
  const [model, setModel] = useState<'fast' | 'balanced'>('balanced')
  const [budget, setBudget] = useState(300_000)
  const [spent, setSpent] = useState(0)
  const chatId = useRef(crypto.randomUUID())
  const idRef = useRef(0)
  const scroller = useRef<HTMLDivElement>(null)

  const selected = useValue('selected frames', () => editor.getSelectedShapes().filter((s) => s.type === 'html-frame').map((s) => (s as any).props as { fid: string; title: string }), [editor])

  useEffect(() => { scroller.current?.scrollTo({ top: scroller.current.scrollHeight }) }, [messages, status])
  const add = (m: Omit<Msg, 'id'>) => setMessages((prev) => [...prev, { ...m, id: ++idRef.current } as Msg])

  async function send() {
    const msg = text.trim()
    if (!msg || busy) return
    setText('')
    add({ role: 'user', text: msg })
    setBusy(true)
    setStatus('Sending…')
    const cursor = placementFor(editor)
    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          chatId: chatId.current, text: msg,
          frames: collectFrames(editor),
          browsers: browserShapes(editor).map((b) => ({ key: b.props.fid, url: '' })),
          selected: selected.map((s) => s.fid),
          mode: foundation ? 'foundation' : 'drift',
          model, budget, logo: logoMeta(),
          tokensCss: tokensToCss(tokenStore.get()),
        }),
      })
      if (!res.ok || !res.body) throw new Error(`Server returned ${res.status}`)
      const reader = res.body.getReader()
      const dec = new TextDecoder()
      let buf = ''
      for (;;) {
        const { value, done } = await reader.read()
        if (done) break
        buf += dec.decode(value, { stream: true })
        let nl
        while ((nl = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, nl).trim()
          buf = buf.slice(nl + 1)
          if (line) handle(JSON.parse(line), cursor)
        }
      }
    } catch (e: any) {
      add({ role: 'error', text: e.message || String(e) })
    } finally {
      setBusy(false)
      setStatus('')
      const ids = cursor.created.length ? cursor.created : cursor.touched
      if (ids.length) { editor.select(...ids); focusShapes(editor, ids) }
    }
  }

  function handle(ev: any, cursor: ReturnType<typeof placementFor>) {
    if (ev.type === 'status') setStatus(ev.text)
    else if (ev.type === 'text') add({ role: 'assistant', text: ev.text })
    else if (ev.type === 'op') add({ role: 'event', text: applyOp(editor, ev.op as Op, cursor) })
    else if (ev.type === 'error') add({ role: 'error', text: ev.message })
    else if (ev.type === 'usage') {
      setSpent(ev.total.units)
      const t = ev.turn as Usage
      add({ role: 'usage', text: `this turn: ${k(t.units)} units · in ${k(t.input_tokens)} · cached ${k(t.cache_read_input_tokens)} · out ${k(t.output_tokens)}${ev.rejected ? ` · validator rejected ${ev.rejected}` : ''}` })
    }
  }

  async function reset() {
    await fetch('/api/chat/reset', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chatId: chatId.current }) }).catch(() => {})
    chatId.current = crypto.randomUUID()
    setMessages([]); setSpent(0)
  }

  const pct = Math.min(100, (spent / budget) * 100)
  const hasFrames = useValue('has frames', () => htmlFrames(editor).length > 0, [editor])
  const placeholder = useMemo(() => (selected.length ? `Ask about ${selected.map((s) => s.fid).join(', ')}…` : hasFrames ? 'Ask for anything, or select a frame first…' : 'Describe something to design…'), [selected, hasFrames])

  return (
    <Card
      size="sm"
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
      className={`absolute bottom-20 right-3 top-14 z-300 flex w-[360px] flex-col gap-3 overflow-y-auto rounded-2xl ${glass}`}
    >
      <div className="flex items-center justify-between">
        <Heading size="lg">Chat</Heading>
        <Button size="xs" variant="ghost" onClick={reset} disabled={busy}>New chat</Button>
      </div>

      <div className="space-y-2">
        <Switch label="Stay on foundation" checked={foundation} onCheckedChange={setFoundation} disabled={busy} />
        <Text size="sm" variant="subtle">{foundation ? 'Colors, fonts and radius must come from the Foundation (checked automatically).' : 'Drift: the Foundation is only a starting point.'}</Text>
        <div className="grid grid-cols-2 gap-2">
          <Select size="sm" value={model} onValueChange={(v) => setModel(v as any)} disabled={busy} aria-label="Model">
            <Select.Option value="balanced">Sonnet</Select.Option>
            <Select.Option value="fast">Haiku · cheapest</Select.Option>
          </Select>
          <Select size="sm" value={String(budget)} onValueChange={(v) => setBudget(Number(v))} aria-label="Budget">
            {BUDGETS.map((b) => <Select.Option key={b} value={String(b)}>Budget {k(b)}</Select.Option>)}
          </Select>
        </div>
        <Progress value={pct} color={pct > 85 ? 'red' : undefined} />
        <Text size="sm" variant="subtle">{k(spent)} of {k(budget)} units (estimated, input-token equivalents)</Text>
      </div>

      <div ref={scroller} className="min-h-[160px] flex-1 space-y-2 overflow-y-auto pr-1">
        {messages.length === 0 && (
          <Text size="sm" variant="subtle">
            Try “make a dashboard header”, select a frame and say “make it denser”, or open a browser, log in, capture a page, then “remix this as a dark mobile version”.
          </Text>
        )}
        {messages.map((m) =>
          m.role === 'user' ? (
            <div key={m.id} className="ml-8 rounded-lg bg-zinc-900 px-3 py-2 text-sm text-white dark:bg-white/15"><span className="whitespace-pre-wrap">{m.text}</span></div>
          ) : m.role === 'assistant' ? (
            <div key={m.id} className="mr-6 text-sm"><Text size="sm" className="whitespace-pre-wrap">{m.text}</Text></div>
          ) : m.role === 'event' ? (
            <div key={m.id}><Badge color="green" size="sm">{m.text}</Badge></div>
          ) : m.role === 'usage' ? (
            <Text key={m.id} size="sm" variant="subtle">{m.text}</Text>
          ) : (
            <Callout key={m.id} variant="danger" text={m.text} />
          )
        )}
        {busy && <Text size="sm" variant="subtle">{status}</Text>}
      </div>

      <div className="space-y-2">
        {selected.length > 0 && <div className="flex flex-wrap gap-1">{selected.map((s) => <Badge key={s.fid} size="sm">{s.fid} · {s.title.slice(0, 24)}</Badge>)}</div>}
        <Textarea
          rows={3} resize="none" value={text} placeholder={placeholder} disabled={busy}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send() } }}
        />
        <Button variant="primary" className="w-full" loading={busy} disabled={!text.trim() || spent >= budget} onClick={send}>Send</Button>
      </div>
    </Card>
  )
}
