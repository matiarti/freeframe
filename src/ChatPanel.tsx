import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { useEditor, useValue } from 'tldraw'
import { Badge, Button, Callout, Dropdown, Progress, Select, Switch, Text, Tooltip } from '@fluxui-dev/react'
import { ArrowUpIcon, ChevronDownIcon, ChevronUpIcon, Cog6ToothIcon } from '@fluxui-dev/react/icons'
import { tokensToCss, tokenStore } from './tokens'
import { logoMeta } from './logos'
import { engine } from './persist'
import { OPEN_KEY, useKeyStatus } from './ApiKey'
import { api } from './api'
import { getFocus, useInspect } from './inspect'
import { applyOp, browserShapes, collectFrames, collectSections, focusShapes, htmlFrames, placementFor, type Op } from './canvas'
import { componentStore } from './componentStore'
import { CANVAS_BOTTOM, CHAT_W, EDGE_INSET } from './layout'
import { ShellCard } from './shellCard'
import { useStopWheelPropagation } from './domEvents'

type Msg =
  | { id: number; role: 'user' | 'assistant'; text: string }
  | { id: number; role: 'event'; text: string }
  | { id: number; role: 'error'; text: string }
  | { id: number; role: 'usage'; text: string }

type Usage = { units: number; input_tokens: number; output_tokens: number; cache_read_input_tokens: number; cache_creation_input_tokens: number }
const BUDGETS = [50_000, 150_000, 300_000, 1_000_000]
const CHAT_IDLE_MS = 90_000
const CHAT_MAX_MS = 600_000
const k = (n: number) => (n >= 1000 ? (n / 1000).toFixed(n >= 10_000 ? 0 : 1) + 'k' : String(n))

function parseStreamLine(line: string) {
  try {
    return JSON.parse(line) as Record<string, unknown>
  } catch {
    return null
  }
}

function resizeComposer(el: HTMLTextAreaElement | null) {
  if (!el) return
  el.style.height = '0'
  el.style.height = `${Math.min(120, el.scrollHeight)}px`
}

function ChatBusyRow({ status, onCancel }: { status: string; onCancel: () => void }) {
  return (
    <div className="flex items-center gap-2 px-1">
      <Text size="sm" variant="subtle" className="animate-pulse flex-1 text-zinc-500">
        {status || 'Working…'}
      </Text>
      <Button size="xs" variant="ghost" className="shrink-0 text-zinc-500" onClick={onCancel}>
        Cancel
      </Button>
    </div>
  )
}

function UserBubble({ text }: { text: string }) {
  return (
    <div className="flex justify-end">
      <p className="pf-chat-message max-w-[88%] rounded-xl rounded-br-sm border border-zinc-700 bg-zinc-800 px-3 py-2 text-zinc-50">{text}</p>
    </div>
  )
}

function AssistantBubble({ text }: { text: string }) {
  return (
    <div className="flex justify-start">
      <p className="pf-chat-message max-w-[88%] rounded-xl rounded-bl-sm border border-zinc-800 bg-zinc-900 px-3 py-2 text-zinc-100">{text}</p>
    </div>
  )
}

export function ChatPanel({ projectId, embedded, bare }: { projectId: string; embedded?: boolean; bare?: boolean }) {
  const editor = useEditor()
  const initial = engine.initialMessages() as Msg[]
  const [messages, setMessages] = useState<Msg[]>(() => initial)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const [foundation, setFoundation] = useState(true)
  const [emailMode, setEmailMode] = useState(false)
  const [model, setModel] = useState<'fast' | 'balanced'>('balanced')
  const [budget, setBudget] = useState(300_000)
  const [spent, setSpent] = useState(() => engine.initialSpent())
  const [transcriptOpen, setTranscriptOpen] = useState(() => initial.length > 0)
  const [optsOpen, setOptsOpen] = useState(false)
  const [apiStale, setApiStale] = useState(false)
  const chatId = useRef(projectId)
  const idRef = useRef(Math.max(0, ...initial.map((m) => m.id)))
  const scroller = useRef<HTMLDivElement>(null)
  const composer = useRef<HTMLTextAreaElement>(null)
  const chatRoot = useRef<HTMLDivElement>(null)
  const chatAbort = useRef<AbortController | null>(null)
  const streamActivity = useRef(Date.now())

  useStopWheelPropagation(chatRoot)

  useEffect(() => () => chatAbort.current?.abort(), [])

  useEffect(() => {
    const root = chatRoot.current
    if (!root) return
    const doc = root.ownerDocument
    if (!doc?.addEventListener) return

    const selectionInChat = () => {
      const sel = doc.getSelection()
      if (!sel || sel.isCollapsed) return false
      const node = sel.anchorNode
      return !!(node && root.contains(node))
    }

    const chatClaimsClipboard = (e: Event) => {
      const t = e.target
      if (t && root.contains(t as Node)) return true
      return selectionInChat()
    }

    const keepNativeClipboard = (e: Event) => {
      if (!chatClaimsClipboard(e)) return
      e.stopImmediatePropagation()
    }

    doc.addEventListener('copy', keepNativeClipboard, true)
    doc.addEventListener('cut', keepNativeClipboard, true)
    return () => {
      doc.removeEventListener('copy', keepNativeClipboard, true)
      doc.removeEventListener('cut', keepNativeClipboard, true)
    }
  }, [])

  const selected = useValue('selected frames', () => editor.getSelectedShapes().filter((s) => s.type === 'html-frame').map((s) => (s as any).props as { fid: string; title: string }), [editor])

  const insp = useInspect()
  const focusNow = insp.frame && insp.sel.length === 1 ? getFocus(editor) : null
  const keySt = useKeyStatus()
  const needsKey = !!keySt && !keySt.mock && !keySt.hasKey && !keySt.serverKey
  const first = useRef(true)
  useEffect(() => {
    let gone = false
    fetch('/api/health')
      .then((r) => r.json())
      .then((h) => {
        if (gone) return
        const tools = h.chatTools as string[] | undefined
        setApiStale(!Array.isArray(tools) || !tools.includes('layout_frames'))
      })
      .catch(() => {})
    return () => { gone = true }
  }, [])
  useEffect(() => { if (first.current) { first.current = false; return } engine.setMessages(messages as any, spent) }, [messages, spent])
  useEffect(() => { scroller.current?.scrollTo({ top: scroller.current.scrollHeight }) }, [messages, status, transcriptOpen])
  useEffect(() => { resizeComposer(composer.current) }, [text, transcriptOpen])

  const add = (m: Omit<Msg, 'id'>) => setMessages((prev) => [...prev, { ...m, id: ++idRef.current } as Msg])

  function stopChat(reason?: string) {
    chatAbort.current?.abort()
    if (reason) add({ role: 'error', text: reason })
  }

  async function send() {
    const msg = text.trim()
    if (!msg || busy) return
    chatAbort.current?.abort()
    const ac = new AbortController()
    chatAbort.current = ac
    setText('')
    if (!transcriptOpen) setTranscriptOpen(true)
    add({ role: 'user', text: msg })
    setBusy(true)
    setStatus('Sending…')
    streamActivity.current = Date.now()
    const cursor = placementFor(editor)
    const idleWatch = window.setInterval(() => {
      if (Date.now() - streamActivity.current > CHAT_IDLE_MS) stopChat('No response from the server for a while. Try again — say "continue" if the canvas already updated.')
    }, 5000)
    const maxTimer = window.setTimeout(() => stopChat('This reply is taking too long. Try again with a shorter ask, or switch to Haiku in chat settings.'), CHAT_MAX_MS)
    const body = {
      chatId: chatId.current,
      text: msg,
      frames: collectFrames(editor),
      sections: collectSections(editor),
      browsers: browserShapes(editor).map((b) => ({ key: b.props.fid, url: '' })),
      selected: selected.map((s) => s.fid),
      focus: getFocus(editor),
      mode: emailMode ? 'email' : foundation ? 'foundation' : 'drift',
      model,
      budget,
      logo: logoMeta(),
      tokensCss: tokensToCss(tokenStore.get()),
      foundation: tokenStore.snapshot(),
      components: componentStore.snapshot(),
    }
    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        signal: ac.signal,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      })
      if (res.status === 409) {
        const j = await res.json().catch(() => null)
        throw new Error(j?.error || 'A reply is already in progress. Wait a moment, or cancel the stuck reply.')
      }
      if (!res.ok || !res.body) throw new Error(`Server returned ${res.status}`)
      const reader = res.body.getReader()
      const dec = new TextDecoder()
      let buf = ''
      let turnDone = false
      const onEvent = (ev: any) => {
        streamActivity.current = Date.now()
        if (ev.type === 'ping') return
        if (ev.type === 'done') {
          turnDone = true
          setStatus('')
          return
        }
        if (ev.type === 'status') setStatus(ev.text)
        else if (ev.type === 'text') add({ role: 'assistant', text: ev.text })
        else if (ev.type === 'op') add({ role: 'event', text: applyOp(editor, ev.op as Op, cursor) })
        else if (ev.type === 'error') add({ role: 'error', text: ev.message })
        else if (ev.type === 'usage') {
          setSpent(ev.total.units)
          const t = ev.turn as Usage
          add({
            role: 'usage',
            text: `this turn: ${k(t.units)} units · in ${k(t.input_tokens)} · cached ${k(t.cache_read_input_tokens)} · out ${k(t.output_tokens)}${ev.rejected ? ` · validator rejected ${ev.rejected}` : ''}`,
          })
        }
      }
      for (;;) {
        const { value, done } = await reader.read()
        if (done) break
        streamActivity.current = Date.now()
        buf += dec.decode(value, { stream: true })
        let nl
        while ((nl = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, nl).trim()
          buf = buf.slice(nl + 1)
          if (!line) continue
          const ev = parseStreamLine(line)
          if (ev) onEvent(ev)
        }
      }
      const tail = buf.trim()
      if (tail) {
        const ev = parseStreamLine(tail)
        if (ev) onEvent(ev)
      }
      if (!turnDone) throw new Error('The connection closed before the reply finished. Try again, or say "continue" if the canvas already updated.')
    } catch (e: any) {
      if (e?.name === 'AbortError') return
      add({ role: 'error', text: e.message || String(e) })
    } finally {
      window.clearInterval(idleWatch)
      window.clearTimeout(maxTimer)
      if (chatAbort.current === ac) chatAbort.current = null
      setBusy(false)
      setStatus('')
      const ids = cursor.created.length ? cursor.created : cursor.touched
      if (ids.length) {
        editor.select(...ids)
        focusShapes(editor, ids)
      }
    }
  }

  async function reset() {
    await api('/api/chat/reset', { method: 'POST', body: { chatId: chatId.current } }).catch(() => {})
    setMessages([]); setSpent(0)
  }

  const pct = Math.min(100, (spent / budget) * 100)
  const hasFrames = useValue('has frames', () => htmlFrames(editor).length > 0, [editor])
  const placeholder = useMemo(() => {
    if (selected.length) return `Message about ${selected.map((s) => s.fid).join(', ')}…`
    if (hasFrames) return 'Ask for anything…'
    return 'Describe what to design…'
  }, [selected, hasFrames])

  const contextBadges = (selected.length > 0 || focusNow) && (
    <div className="flex flex-wrap gap-1 px-0.5">
      {selected.map((s) => <Badge key={s.fid} size="sm" color="zinc">{s.fid}</Badge>)}
      {focusNow && <Badge size="sm" color="blue" data-testid="focus-badge">{focusNow.frame} › {focusNow.label}</Badge>}
    </div>
  )

  const stopCanvas = {
    onPointerDown: (e: PointerEvent) => e.stopPropagation(),
    onPointerMove: (e: PointerEvent) => e.stopPropagation(),
    onPointerUp: (e: PointerEvent) => e.stopPropagation(),
    onKeyDown: (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey
      const k = e.key.toLowerCase()
      if (mod && ['a', 'c', 'x'].includes(k)) {
        e.stopPropagation()
        return
      }
      if (e.key !== 'Escape') e.stopPropagation()
    },
  }

  const inner = (
    <>
      {transcriptOpen && (
        <div
          ref={scroller}
          className={`pf-chat-transcript space-y-2.5 overflow-y-auto ${embedded ? 'min-h-0 flex-1 px-0.5 py-1' : 'max-h-[min(40vh,280px)] px-3 py-3'}`}
          onPointerDown={(e) => e.stopPropagation()}
        >
          {apiStale && (
            <Callout
              variant="warning"
              heading="Restart the API server"
              text="Canvas layout tools (move_frame, layout_frames) are not loaded. Stop and run npm run dev again so the api process reloads server/chat.mjs."
            />
          )}
          {needsKey && (
            <Callout variant="warning" heading="Add your API key" text="Chats use your Anthropic account." actions={<Button size="sm" onClick={() => window.dispatchEvent(new Event(OPEN_KEY))}>Add API key</Button>} />
          )}
          {messages.length === 0 && !busy && (
            <div className="space-y-2.5 px-0.5">
              <Text size="sm" variant="subtle" className="text-center text-zinc-500">
                Select a frame, or start with a prompt below.
              </Text>
              <div className="flex flex-col gap-1.5">
                {[
                  'Create a hero section with headline, subcopy, and primary CTA',
                  'Add an email template with preheader, body, and footer links',
                  'Apply Foundation colors to the selected frame',
                ].map((hint) => (
                  <button
                    key={hint}
                    type="button"
                    className="rounded-lg border border-zinc-800 bg-zinc-950/80 px-2.5 py-2 text-left text-[11px] leading-snug text-zinc-400 transition-colors hover:border-[color-mix(in_srgb,var(--pf-accent)_35%,#3f3f46)] hover:bg-zinc-900 hover:text-zinc-200"
                    onClick={() => {
                      setText(hint)
                      composer.current?.focus()
                      resizeComposer(composer.current)
                    }}
                  >
                    {hint}
                  </button>
                ))}
              </div>
            </div>
          )}
          {messages.map((m) => {
            if (m.role === 'user') return <UserBubble key={m.id} text={m.text} />
            if (m.role === 'assistant') return <AssistantBubble key={m.id} text={m.text} />
            if (m.role === 'event') {
              return (
                <Text key={m.id} size="sm" variant="subtle" className="text-center text-zinc-500">
                  {m.text}
                </Text>
              )
            }
            if (m.role === 'usage') {
              return <Text key={m.id} size="sm" variant="subtle" className="px-1 text-zinc-600">{m.text}</Text>
            }
            return <Callout key={m.id} variant="danger" text={m.text} className="pf-chat-message select-text" />
          })}
          {busy && (
            <ChatBusyRow status={status} onCancel={() => stopChat('Cancelled.')} />
          )}
        </div>
      )}

      <div className={`shrink-0 ${embedded ? 'pt-2' : 'px-2.5 pb-2.5 pt-2'} ${transcriptOpen && !embedded ? 'border-t border-zinc-800' : ''}`}>
        {transcriptOpen && contextBadges && <div className="mb-2">{contextBadges}</div>}
        <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-2.5">
          {!transcriptOpen && contextBadges && <div className="mb-2">{contextBadges}</div>}
          <textarea
            ref={composer}
            rows={1}
            value={text}
            disabled={busy}
            placeholder={placeholder}
            className="pf-chat-composer block w-full resize-none bg-transparent text-sm leading-5 text-zinc-100 placeholder:text-zinc-500 focus:outline-none disabled:opacity-60"
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                send()
              }
            }}
          />
          <div className="mt-1.5 flex items-center gap-1">
            <Tooltip content={transcriptOpen ? 'Hide messages' : 'Show messages'}>
              <Button
                size="xs"
                variant="ghost"
                square
                className="text-zinc-400"
                icon={transcriptOpen ? ChevronDownIcon : ChevronUpIcon}
                aria-label="Toggle messages"
                onClick={() => setTranscriptOpen((o) => !o)}
              />
            </Tooltip>
            <Dropdown open={optsOpen} onOpenChange={setOptsOpen} align="start">
              <Dropdown.Trigger>
                <Button size="xs" variant="ghost" square className="text-zinc-400" icon={Cog6ToothIcon} aria-label="Chat settings" />
              </Dropdown.Trigger>
              <Dropdown.Menu className="w-72 p-3" keepOpen>
                <div className="space-y-3" onPointerDown={(e) => e.stopPropagation()}>
                  <Switch label="Stay on foundation" checked={foundation} onCheckedChange={setFoundation} disabled={busy || emailMode} />
                  <Switch
                    label="Email project mode"
                    checked={emailMode}
                    onCheckedChange={(v) => {
                      setEmailMode(v)
                      if (v) setFoundation(true)
                    }}
                    disabled={busy}
                  />
                  <Select size="sm" value={model} onValueChange={(v) => setModel(v as any)} disabled={busy} aria-label="Model">
                    <Select.Option value="balanced">Sonnet</Select.Option>
                    <Select.Option value="fast">Haiku · cheapest</Select.Option>
                  </Select>
                  <Select size="sm" value={String(budget)} onValueChange={(v) => setBudget(Number(v))} disabled={busy} aria-label="Budget">
                    {BUDGETS.map((b) => <Select.Option key={b} value={String(b)}>Budget {k(b)}</Select.Option>)}
                  </Select>
                  <Progress value={pct} color={pct > 85 ? 'red' : undefined} />
                  <Text size="sm" variant="subtle">{k(spent)} of {k(budget)} units</Text>
                  <Button size="xs" variant="ghost" onClick={reset} disabled={busy}>New chat</Button>
                </div>
              </Dropdown.Menu>
            </Dropdown>
            <div className="flex-1" />
            <Tooltip content="Send (Enter)">
              <Button
                size="sm"
                variant="primary"
                square
                icon={ArrowUpIcon}
                aria-label="Send"
                loading={busy}
                disabled={!text.trim() || spent >= budget || needsKey}
                onClick={send}
              />
            </Tooltip>
          </div>
        </div>
      </div>
    </>
  )

  const shell = (
    <div
      ref={chatRoot}
      data-testid="chat-panel"
      className="pf-chat flex min-h-0 flex-1 flex-col"
      {...stopCanvas}
    >
      {inner}
    </div>
  )

  if (embedded || bare) return shell

  return (
    <ShellCard
      variant="filled"
      body="flush"
      className="pf-chat absolute isolate z-[380] w-[min(92vw,var(--pf-chat-w))] max-w-full"
      style={{
        ['--pf-chat-w' as string]: `${CHAT_W}px`,
        right: EDGE_INSET,
        bottom: CANVAS_BOTTOM,
      }}
      onPointerDown={stopCanvas.onPointerDown}
      onPointerMove={stopCanvas.onPointerMove}
      onPointerUp={stopCanvas.onPointerUp}
    >
      {shell}
    </ShellCard>
  )
}