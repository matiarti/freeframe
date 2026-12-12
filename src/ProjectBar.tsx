import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import { useEditor } from 'tldraw'
import { Badge, Button, Callout, Dropdown, Heading, Input, Modal, Text, Tooltip } from '@fluxui-dev/react'
import { PlusIcon } from '@fluxui-dev/react/icons'
import { htmlFrames } from './canvas'
import { componentStore } from './componentStore'
import { applyEmailProjectMigration, migrateEmailProjectData, type EmailMigrateReport } from './emailProjectMigrate'
import { ShellCard } from './shellCard'
import { engine } from './persist'
import { AccountMenu, type User } from './Auth'
import { ApiKeyDialog, OPEN_KEY } from './ApiKey'

export type ProjectInfo = { id: string; name: string }

const LABEL = { idle: 'Saved', pending: 'Unsaved…', saving: 'Saving…', saved: 'Saved', error: 'Offline · retrying', conflict: 'Conflict' } as const
const COLOR = { idle: 'zinc', pending: 'amber', saving: 'amber', saved: 'green', error: 'red', conflict: 'red' } as const

export function ProjectBar(p: {
  user: User; projects: ProjectInfo[]; currentId: string
  onOpen: (id: string) => void; onNew: () => void; onRename: (name: string) => void; onDelete: () => void; onSignOut: () => void
  embedded?: boolean
}) {
  const st = useSyncExternalStore(engine.subscribe, engine.getState)
  const current = p.projects.find((x) => x.id === p.currentId)
  const [draftName, setDraftName] = useState(current?.name ?? '')
  const [deleting, setDeleting] = useState(false)
  const [keyOpen, setKeyOpen] = useState(false)
  const [migrateOpen, setMigrateOpen] = useState(false)
  const [migratePreview, setMigratePreview] = useState<EmailMigrateReport | null>(null)
  const editor = useEditor()

  const refreshMigratePreview = useCallback(() => {
    const frames = htmlFrames(editor).map((s) => ({
      fid: s.props.fid,
      title: s.props.title,
      html: s.props.html,
      raw: s.props.raw,
    }))
    setMigratePreview(migrateEmailProjectData(componentStore.list(), frames).report)
  }, [editor])

  useEffect(() => { setDraftName(current?.name ?? '') }, [p.currentId, current?.name])
  useEffect(() => { const o = () => setKeyOpen(true); window.addEventListener(OPEN_KEY, o); return () => window.removeEventListener(OPEN_KEY, o) }, [])

  function commitName() {
    const next = draftName.trim()
    if (!next || next === current?.name) {
      setDraftName(current?.name ?? '')
      return
    }
    p.onRename(next)
  }

  const chrome = (
    <div className="space-y-2.5">
      <div className="flex items-center gap-1">
        <div
          className="flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto rounded-xl border border-zinc-800 bg-zinc-950 p-0.5"
          role="tablist"
          aria-label="Projects"
        >
          {p.projects.map((proj) => {
            const active = proj.id === p.currentId
            return (
              <Tooltip key={proj.id} content={proj.name}>
                <button
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-testid={active ? 'project-tab-active' : undefined}
                  onClick={() => { if (!active) p.onOpen(proj.id) }}
                  className={[
                    'max-w-[7.5rem] shrink-0 truncate rounded-lg px-2.5 py-1.5 text-left text-[11px] font-medium transition-colors',
                    active
                      ? 'bg-zinc-800 text-zinc-50 ring-1 ring-zinc-700'
                      : 'text-zinc-500 hover:bg-zinc-900 hover:text-zinc-200',
                  ].join(' ')}
                >
                  {proj.name || 'Untitled'}
                </button>
              </Tooltip>
            )
          })}
        </div>
        <Tooltip content="New project">
          <Button size="sm" variant="ghost" square icon={PlusIcon} aria-label="New project" onClick={p.onNew} />
        </Tooltip>
      </div>

      <Input
        aria-label="Project name"
        size="sm"
        value={draftName}
        maxLength={80}
        placeholder="Untitled"
        className="border-zinc-800! bg-zinc-950! text-[15px]! font-semibold tracking-tight text-zinc-50! shadow-none!"
        onChange={(e: any) => setDraftName(e.target.value)}
        onBlur={commitName}
        onKeyDown={(e: any) => {
          if (e.key === 'Enter') { e.preventDefault(); commitName(); (e.target as HTMLInputElement).blur() }
          if (e.key === 'Escape') { setDraftName(current?.name ?? ''); (e.target as HTMLInputElement).blur() }
        }}
      />

      <div className="flex items-center gap-1.5">
        <Badge color={COLOR[st.status]} data-testid="save-status">{LABEL[st.status]}</Badge>
        <div className="flex-1" />
        <Dropdown>
          <Dropdown.Trigger>
            <Button size="sm" variant="ghost" square aria-label="Project actions">•••</Button>
          </Dropdown.Trigger>
          <Dropdown.Menu>
            <Dropdown.Item
              onClick={() => {
                refreshMigratePreview()
                setMigrateOpen(true)
              }}
            >
              Tune up email project…
            </Dropdown.Item>
            <Dropdown.Item variant="danger" onClick={() => setDeleting(true)}>Delete project…</Dropdown.Item>
          </Dropdown.Menu>
        </Dropdown>
        <AccountMenu user={p.user} onSignOut={p.onSignOut} onApiKey={() => setKeyOpen(true)} />
      </div>
    </div>
  )

  return (
    <>
      {p.embedded ? (
        <div data-testid="project-bar">{chrome}</div>
      ) : (
        <ShellCard className="absolute top-3 right-3 z-[400] px-3 py-2" data-testid="project-bar">
          {chrome}
        </ShellCard>
      )}

      <ApiKeyDialog open={keyOpen} onOpenChange={setKeyOpen} />

      {st.status === 'conflict' && (
        p.embedded ? (
          <Callout className="mt-2" variant="danger" heading="Changed in another tab" text="This project was saved elsewhere, so autosave is paused to avoid overwriting it." actions={<Button size="sm" onClick={() => location.reload()}>Reload</Button>} />
        ) : (
          <div className="absolute top-16 right-3 z-[400] w-80">
            <Callout variant="danger" heading="Changed in another tab" text="This project was saved elsewhere, so autosave is paused to avoid overwriting it." actions={<Button size="sm" onClick={() => location.reload()}>Reload</Button>} />
          </div>
        )
      )}

      <Modal open={migrateOpen} onOpenChange={(o) => { setMigrateOpen(o); if (o) refreshMigratePreview() }}>
        <div className="flex max-h-[70vh] flex-col gap-3">
          <Heading size="base">Tune up email project</Heading>
          <Text variant="subtle" className="text-sm leading-snug">
            Upgrades non-linked buttons to email CTAs, adds named copy fields, merges duplicate accent banners, and wraps imported email HTML with lang and preheader slots. Does not change your Foundation primary color.
          </Text>
          {migratePreview && (
            <ul className="min-h-0 flex-1 list-disc space-y-1 overflow-y-auto pl-4 text-xs text-zinc-300">
              {migratePreview.upgradedButtons.length > 0 && (
                <li>Email CTAs: {migratePreview.upgradedButtons.join(', ')}</li>
              )}
              {migratePreview.copyControlsAttached.length > 0 && (
                <li>Copy fields: {migratePreview.copyControlsAttached.join(', ')}</li>
              )}
              {migratePreview.accentMerged.map((m) => (
                <li key={m.from}>Banner {m.from} → {m.to} ({m.instanceSlots} slots)</li>
              ))}
              {migratePreview.removedComponents.length > 0 && (
                <li>Remove components: {migratePreview.removedComponents.join(', ')}</li>
              )}
              {migratePreview.documentsWrapped.length > 0 && (
                <li>Document shell: frames {migratePreview.documentsWrapped.join(', ')}</li>
              )}
              {migratePreview.manualReview.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setMigrateOpen(false)}>Cancel</Button>
            <Button
              variant="primary"
              data-testid="confirm-email-migrate"
              onClick={() => {
                applyEmailProjectMigration(editor)
                setMigrateOpen(false)
              }}
            >
              Apply
            </Button>
          </div>
        </div>
      </Modal>

      <Modal open={deleting} onOpenChange={setDeleting}>
        <div className="flex flex-col gap-3">
          <Heading size="base">Delete “{current?.name}”?</Heading>
          <Text variant="subtle">The canvas, Foundation, logo and chat history are removed permanently.</Text>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setDeleting(false)}>Cancel</Button>
            <Button variant="primary" onClick={() => { setDeleting(false); p.onDelete() }}>Delete</Button>
          </div>
        </div>
      </Modal>
    </>
  )
}