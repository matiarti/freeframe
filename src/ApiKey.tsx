import { useCallback, useEffect, useState } from 'react'
import { Button, Callout, Heading, Input, Modal, Text } from '@fluxui-dev/react'
import { api } from './api'

export type KeyStatus = { hasKey: boolean; last4: string | null; serverKey: boolean; requireOwn: boolean; mock: boolean }
export const OPEN_KEY = 'pf:open-api-key'
const CHANGED = 'pf:key-changed'

/** Whether chats can run right now, and on whose key. Refreshes when the key is saved or removed. */
export function useKeyStatus() {
  const [st, setSt] = useState<KeyStatus | null>(null)
  const load = useCallback(() => { api<KeyStatus>('/api/settings/key').then(setSt, () => {}) }, [])
  useEffect(() => { load(); window.addEventListener(CHANGED, load); return () => window.removeEventListener(CHANGED, load) }, [load])
  return st
}

export function ApiKeyDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const st = useKeyStatus()
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  useEffect(() => { if (open) { setKey(''); setErr('') } }, [open])

  const save = async () => {
    setBusy(true); setErr('')
    try { await api('/api/settings/key', { method: 'PUT', body: { key } }); window.dispatchEvent(new Event(CHANGED)); setKey(''); onOpenChange(false) }
    catch (e: any) { setErr(e.message) } finally { setBusy(false) }
  }
  const remove = async () => {
    setBusy(true); setErr('')
    try { await api('/api/settings/key', { method: 'DELETE' }); window.dispatchEvent(new Event(CHANGED)) }
    catch (e: any) { setErr(e.message) } finally { setBusy(false) }
  }

  return (
    <Modal open={open} onOpenChange={onOpenChange}>
      <div className="flex w-[26rem] max-w-full flex-col gap-3">
        <Heading size="base">Your Anthropic API key</Heading>
        <Text variant="subtle">Chats run on your own Anthropic account, so the tokens are billed to you. The key is stored encrypted on this server and is never shown again.</Text>
        {st?.hasKey && <Callout variant="success" text={<>A key ending in <code>{st.last4}</code> is saved. Saving a new one replaces it.</>} actions={<Button size="sm" variant="ghost" loading={busy} onClick={remove}>Remove key</Button>} />}
        {st && !st.hasKey && st.serverKey && <Callout text="No personal key yet: chats use the server's shared key." />}
        {st && !st.hasKey && st.requireOwn && <Callout variant="warning" text="This server requires you to add your own key before chatting." />}
        <Input type="password" autoComplete="off" spellCheck={false} aria-label="API key" placeholder="sk-ant-…" value={key} onChange={(e: any) => setKey(e.target.value)}
          onKeyDown={(e: any) => { if (e.key === 'Enter' && key.trim()) save() }} />
        {err && <Callout variant="danger" text={err} />}
        <Text size="sm" variant="subtle">Create one in the Anthropic Console under API keys.</Text>
        <div className="flex justify-end gap-2">
          <Button variant="primary" loading={busy} disabled={!key.trim()} onClick={save}>Save key</Button>
        </div>
      </div>
    </Modal>
  )
}
