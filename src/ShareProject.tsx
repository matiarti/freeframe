import { useEffect, useState } from 'react'
import { Button, Callout, Heading, Input, Modal, Text } from '@fluxui-dev/react'
import { api } from './api'
import { shareLinkFor } from './shareSession'

export function ShareProjectModal(p: { projectId: string; open: boolean; onOpenChange: (o: boolean) => void }) {
  const [enabled, setEnabled] = useState(false)
  const [token, setToken] = useState('')
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const [err, setErr] = useState('')

  useEffect(() => {
    if (!p.open) return
    let gone = false
    setErr('')
    void api<{ enabled: boolean; token: string | null }>(`/api/projects/${p.projectId}/share`)
      .then((r) => {
        if (gone) return
        setEnabled(r.enabled)
        setToken(r.token || '')
      })
      .catch((e: unknown) => {
        if (!gone) setErr(e instanceof Error ? e.message : 'Could not load share settings')
      })
    return () => { gone = true }
  }, [p.open, p.projectId])

  async function toggle(next: boolean) {
    setBusy(true)
    setErr('')
    try {
      const r = await api<{ enabled: boolean; token: string | null }>(`/api/projects/${p.projectId}/share`, {
        method: 'POST',
        body: { enabled: next },
      })
      setEnabled(r.enabled)
      setToken(r.token || '')
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : 'Could not update sharing')
    } finally {
      setBusy(false)
    }
  }

  const link = token ? shareLinkFor(token) : ''

  return (
    <Modal open={p.open} onOpenChange={p.onOpenChange}>
      <div className="flex flex-col gap-3">
        <Heading size="base">Share project</Heading>
        <Text variant="subtle" className="text-sm leading-snug">
          Anyone with the link can open this project while signed in. You all see live cursors and edits on the canvas.
        </Text>
        {err ? <Callout variant="danger" text={err} /> : null}
        <div className="flex items-center gap-2">
          <Button size="sm" variant={enabled ? 'ghost' : 'primary'} disabled={busy} onClick={() => void toggle(true)}>
            {enabled ? 'Sharing on' : 'Enable link'}
          </Button>
          {enabled ? (
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => void toggle(false)}>
              Turn off
            </Button>
          ) : null}
        </div>
        {enabled && link ? (
          <div className="flex flex-col gap-2">
            <Input size="sm" readOnly value={link} aria-label="Share link" />
            <Button
              size="sm"
              onClick={() => {
                void navigator.clipboard.writeText(link).then(() => {
                  setCopied(true)
                  setTimeout(() => setCopied(false), 2000)
                })
              }}
            >
              {copied ? 'Copied' : 'Copy link'}
            </Button>
          </div>
        ) : null}
        <div className="flex justify-end">
          <Button variant="ghost" onClick={() => p.onOpenChange(false)}>Close</Button>
        </div>
      </div>
    </Modal>
  )
}