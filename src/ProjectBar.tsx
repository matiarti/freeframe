import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useEditor } from 'tldraw'
import { Badge, Button, Callout, Dropdown, Heading, Input, Modal, Text, Tooltip } from '@fluxui-dev/react'
import { PlusIcon } from '@fluxui-dev/react/icons'
import { readProjectOrder } from './projectOrder'
import { ProjectsFlyout } from './ProjectsFlyout'
import { api } from './api'
import { htmlFrames } from './canvas'
import { componentStore } from './componentStore'
import { applyEmailProjectMigration, migrateEmailProjectData, type EmailMigrateReport } from './emailProjectMigrate'
import { ShellCard } from './shellCard'
import { downloadProjectFile, resolveExportCanvas, snapshotProjectMeta } from './projectFile'
import { downloadWorkspaceFile, stripProjectMetaUi } from './workspaceFile'
import { engine, type SavedProject } from './persist'
import { readLocalBackup, flushLocalProjectBackup } from './localProjectBackup'
import { flushUserFoundation } from './userFoundation'
import { AccountMenu, type User } from './Auth'
import { ApiKeyDialog, OPEN_KEY } from './ApiKey'
import { ShareProjectModal } from './ShareProject'
import { getCollabPeers, getCollabPeersServerSnapshot, subscribePeers } from './collab'

export type ProjectInfo = { id: string; name: string }

const LABEL = {
  idle: 'Saved',
  pending: 'Unsaved…',
  saving: 'Saving…',
  saved: 'Saved',
  error: 'Offline · retrying',
  conflict: 'Conflict',
  missing: 'Not on server',
} as const
const COLOR = {
  idle: 'zinc',
  pending: 'amber',
  saving: 'amber',
  saved: 'green',
  error: 'red',
  conflict: 'red',
  missing: 'red',
} as const

function saveStatusLabel(st: { status: keyof typeof LABEL; message: string }) {
  if (st.status === 'missing') return LABEL.missing
  if (st.status === 'error') {
    const m = st.message.toLowerCase()
    if (m.includes('timed out') || m.includes('network')) return LABEL.error
    if (m.includes('not found') || m.includes('(404)')) return LABEL.missing
    if (st.message && st.message.length <= 48) return st.message
    return 'Save failed'
  }
  return LABEL[st.status]
}

export function ProjectBar(p: {
  user: User; projects: ProjectInfo[]; currentId: string
  collaborator?: boolean
  switching?: boolean; switchError?: string; onDismissSwitchError?: () => void
  onOpen: (id: string) => void; onNew: () => void
  onRename: (id: string, name: string) => void; onDelete: (id: string) => void; onReorder?: (ids: string[]) => void
  onSignOut: () => void
  crmAdmin?: boolean
  onImportFp?: (file: File) => Promise<void>
  onSaveAsNew?: () => Promise<void>
  /** @deprecated use variant */
  embedded?: boolean
  variant?: 'rail' | 'panel' | 'floating'
}) {
  const st = useSyncExternalStore(engine.subscribe, engine.getState)
  const current = p.projects.find((x) => x.id === p.currentId)
  const [draftName, setDraftName] = useState(current?.name ?? '')
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [projectsOpen, setProjectsOpen] = useState(false)
  const [projectsRenameId, setProjectsRenameId] = useState<string | null>(null)
  const [keyOpen, setKeyOpen] = useState(false)
  const [migrateOpen, setMigrateOpen] = useState(false)
  const [migratePreview, setMigratePreview] = useState<EmailMigrateReport | null>(null)
  const [exportBusy, setExportBusy] = useState(false)
  const [importBusy, setImportBusy] = useState(false)
  const [importError, setImportError] = useState('')
  const [localBackupAt, setLocalBackupAt] = useState<number | null>(null)
  const [shareOpen, setShareOpen] = useState(false)
  const collabPeers = useSyncExternalStore(subscribePeers, getCollabPeers, getCollabPeersServerSnapshot)
  const importInputRef = useRef<HTMLInputElement>(null)
  const editor = useEditor()

  useEffect(() => {
    let gone = false
    void readLocalBackup(p.currentId).then((row) => {
      if (!gone) setLocalBackupAt(row?.savedAt ?? null)
    })
    const off = engine.subscribe(() => {
      void readLocalBackup(p.currentId).then((row) => {
        if (!gone) setLocalBackupAt(row?.savedAt ?? null)
      })
    })
    return () => { gone = true; off() }
  }, [p.currentId])

  const refreshMigratePreview = useCallback(() => {
    const frames = htmlFrames(editor).map((s) => ({
      fid: s.props.fid,
      title: s.props.title,
      html: s.props.html,
      raw: s.props.raw,
    }))
    setMigratePreview(migrateEmailProjectData(componentStore.list(), frames).report)
  }, [editor])

  useEffect(() => {
    setDraftName(current?.name ?? '')
  }, [p.currentId, current?.name])
  useEffect(() => { const o = () => setKeyOpen(true); window.addEventListener(OPEN_KEY, o); return () => window.removeEventListener(OPEN_KEY, o) }, [])

  const projectIds = p.projects.map((x) => x.id)

  const exportAllProjects = useCallback(async () => {
    if (exportBusy || p.projects.length === 0) return
    setExportBusy(true)
    try {
      await engine.flush()
      await flushUserFoundation()
      await flushLocalProjectBackup()
      const savedOrder = readProjectOrder(p.user.id).filter((id) => projectIds.includes(id))
      const projectOrder = [...savedOrder, ...projectIds.filter((id) => !savedOrder.includes(id))]
      const payloads = await Promise.all(
        p.projects.map(async (proj) => {
          if (proj.id === p.currentId) {
            return {
              id: proj.id,
              name: proj.name,
              canvas: await resolveExportCanvas(editor, proj.id),
              meta: snapshotProjectMeta(),
            }
          }
          const full = await api<SavedProject>(`/api/projects/${proj.id}`)
          return {
            id: full.id,
            name: full.name,
            canvas: full.canvas,
            meta: stripProjectMetaUi(full.meta),
          }
        }),
      )
      const label = p.projects.length === 1 ? (current?.name || 'project') : `${p.user.name || 'My'} workspace`
      downloadWorkspaceFile(label, projectOrder, payloads)
    } finally {
      setExportBusy(false)
    }
  }, [current?.name, editor, exportBusy, p.currentId, p.projects, p.user.id, p.user.name, projectIds])

  function commitName(forId?: string) {
    const id = forId ?? p.currentId
    const proj = p.projects.find((x) => x.id === id)
    const next = draftName.trim()
    if (!next || next === proj?.name) {
      setDraftName(proj?.name ?? current?.name ?? '')
      return
    }
    p.onRename(id, next)
  }

  const variant = p.variant ?? (p.embedded ? 'panel' : 'floating')

  const projectsPicker = p.collaborator ? (
    <span className="truncate px-1 text-sm font-semibold text-zinc-100">{current?.name || 'Shared project'}</span>
  ) : (
    <ProjectsFlyout
      trigger={variant === 'rail' ? 'rail' : 'chip'}
      projects={p.projects}
      currentId={p.currentId}
      switching={p.switching}
      open={projectsOpen}
      onOpenChange={(o) => {
        setProjectsOpen(o)
        if (!o) setProjectsRenameId(null)
      }}
      focusRenameId={projectsRenameId}
      onOpen={p.onOpen}
      onNew={p.onNew}
      onRename={p.onRename}
      onRequestDelete={setDeletingId}
      onReorder={p.onReorder}
    />
  )

  const nameInput = (
    <Input
      aria-label="Project name"
      size="sm"
      value={draftName}
      maxLength={80}
      placeholder="Untitled"
      className="border-zinc-800! bg-zinc-950! text-[15px]! font-semibold tracking-tight text-zinc-50! shadow-none!"
      onChange={(e: any) => setDraftName(e.target.value)}
      onBlur={() => commitName(p.currentId)}
      onKeyDown={(e: any) => {
        if (e.key === 'Enter') { e.preventDefault(); commitName(p.currentId); (e.target as HTMLInputElement).blur() }
        if (e.key === 'Escape') { setDraftName(current?.name ?? ''); (e.target as HTMLInputElement).blur() }
      }}
    />
  )

  const quietSaved = variant === 'rail' && (st.status === 'saved' || st.status === 'idle')
  const statusEl = quietSaved ? (
    <span
      data-testid="save-status"
      className="inline-flex shrink-0 items-center gap-1.5 px-1.5 text-[11px] font-medium text-zinc-400"
    >
      <span className="size-1.5 rounded-full bg-emerald-500/90" aria-hidden />
      {saveStatusLabel(st)}
    </span>
  ) : (
    <Badge color={COLOR[st.status]} data-testid="save-status" title={st.message || undefined}>
      {saveStatusLabel(st)}
    </Badge>
  )

  const online = collabPeers.length > 0 ? (
    <Badge color="blue" title={collabPeers.map((x) => x.name).join(', ')}>
      {collabPeers.length + 1} online
    </Badge>
  ) : null

  const actions = (
    <>
      {online}
      {statusEl}
      {!p.collaborator ? (
        <Button size="sm" variant="ghost" onClick={() => setShareOpen(true)}>Share</Button>
      ) : null}
      <Dropdown>
        <Dropdown.Trigger>
          <Button size="sm" variant="ghost" square aria-label="Project actions">•••</Button>
        </Dropdown.Trigger>
        <Dropdown.Menu>
          {variant === 'rail' && (
            <Dropdown.Item
              onClick={() => {
                setProjectsRenameId(p.currentId)
                setProjectsOpen(true)
              }}
            >
              Rename project
            </Dropdown.Item>
          )}
          <Dropdown.Item
            data-testid="export-fp"
            disabled={exportBusy}
            onClick={() => {
              void (async () => {
                await engine.flush()
                await flushUserFoundation()
                await flushLocalProjectBackup()
                await downloadProjectFile(editor, current?.name || 'Untitled', p.currentId)
              })()
            }}
          >
            Download project (.fp)…
          </Dropdown.Item>
          {p.projects.length > 1 ? (
            <Dropdown.Item data-testid="export-workspace-fp" disabled={exportBusy} onClick={() => void exportAllProjects()}>
              Download all projects (.fp)…
            </Dropdown.Item>
          ) : null}
          <Dropdown.Item
            data-testid="import-fp"
            onClick={() => importInputRef.current?.click()}
          >
            Import project (.fp)…
          </Dropdown.Item>
          <Dropdown.Item
            data-testid="restore-local-backup"
            disabled={!localBackupAt}
            onClick={() => {
              void engine.restoreFromLocalBackup(editor)
            }}
          >
            Restore browser backup…
            {localBackupAt ? ` (${new Date(localBackupAt).toLocaleString()})` : ''}
          </Dropdown.Item>
          {st.status === 'missing' && p.onSaveAsNew ? (
            <Dropdown.Item
              data-testid="save-as-new-project"
              onClick={() => void p.onSaveAsNew?.()}
            >
              Save as new project…
            </Dropdown.Item>
          ) : null}
          <Dropdown.Item
            onClick={() => {
              refreshMigratePreview()
              setMigrateOpen(true)
            }}
          >
            Tune up email project…
          </Dropdown.Item>
          {!p.collaborator ? (
            <Dropdown.Item variant="danger" onClick={() => setDeletingId(p.currentId)}>Delete project…</Dropdown.Item>
          ) : null}
        </Dropdown.Menu>
      </Dropdown>
      <AccountMenu user={p.user} onSignOut={p.onSignOut} onApiKey={() => setKeyOpen(true)} crmAdmin={p.crmAdmin} />
    </>
  )

  const chrome =
    variant === 'rail' ? (
      <div className="flex h-full min-w-0 flex-1 items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          {projectsPicker}
          {!p.collaborator ? (
            <Tooltip content="New project">
              <Button size="sm" variant="ghost" square icon={PlusIcon} aria-label="New project" onClick={p.onNew} />
            </Tooltip>
          ) : null}
        </div>
        <div className="flex h-full shrink-0 items-center gap-1">{actions}</div>
      </div>
    ) : (
      <div className="space-y-2.5">
        <div className="flex items-center gap-1">
          <div className="min-w-0 flex-1">{projectsPicker}</div>
          <Tooltip content="New project">
            <Button size="sm" variant="ghost" square icon={PlusIcon} aria-label="New project" onClick={p.onNew} />
          </Tooltip>
        </div>
        {nameInput}
        <div className="flex items-center gap-1.5">
          {actions}
          <div className="flex-1" />
        </div>
      </div>
    )

  const switchFailed = !!p.switchError && (
    variant === 'rail' ? (
      <div className="pointer-events-auto absolute left-[var(--pf-shell-left)] right-[var(--pf-shell-right)] top-[var(--pf-shell-content-top,64px)] z-[375] flex justify-center px-1">
        <div className="w-full max-w-lg">
          <Callout
            variant="danger"
            heading="Could not open project"
            text={p.switchError}
            actions={
              <>
                <Button size="sm" variant="ghost" onClick={() => p.onDismissSwitchError?.()}>Dismiss</Button>
                <Button size="sm" onClick={() => location.reload()}>Reload</Button>
              </>
            }
          />
        </div>
      </div>
    ) : (
      <Callout className="mt-2" variant="danger" heading="Could not open project" text={p.switchError} actions={<Button size="sm" onClick={() => p.onDismissSwitchError?.()}>Dismiss</Button>} />
    )
  )

  const missingOnServer = st.status === 'missing' && (
    variant === 'rail' ? (
      <div className="pointer-events-auto absolute left-[var(--pf-shell-left)] right-[var(--pf-shell-right)] top-[var(--pf-shell-content-top,64px)] z-[375] flex justify-center px-1">
        <div className="w-full max-w-lg">
          <Callout
            variant="danger"
            heading="Project not on server"
            text={st.message}
            actions={
              p.onSaveAsNew ? (
                <>
                  <Button size="sm" variant="ghost" onClick={() => location.reload()}>Reload</Button>
                  <Button
                    size="sm"
                    onClick={() => {
                      void p.onSaveAsNew?.()
                    }}
                  >
                    Save as new project
                  </Button>
                </>
              ) : (
                <Button size="sm" onClick={() => location.reload()}>Reload</Button>
              )
            }
          />
        </div>
      </div>
    ) : (
      <Callout
        className="mt-2"
        variant="danger"
        heading="Project not on server"
        text={st.message}
        actions={
          p.onSaveAsNew ? (
            <Button size="sm" onClick={() => void p.onSaveAsNew?.()}>Save as new project</Button>
          ) : undefined
        }
      />
    )
  )

  const conflict = st.status === 'conflict' && (
    variant === 'rail' ? (
      <div className="pointer-events-auto absolute left-[var(--pf-shell-left)] right-[var(--pf-shell-right)] top-[var(--pf-shell-content-top,64px)] z-[375] flex justify-center px-1">
        <div className="w-full max-w-lg">
          <Callout variant="danger" heading="Changed in another tab" text="Autosave is paused so you don't overwrite another session." actions={<Button size="sm" onClick={() => location.reload()}>Reload</Button>} />
        </div>
      </div>
    ) : variant === 'panel' ? (
      <Callout className="mt-2" variant="danger" heading="Changed in another tab" text="This project was saved elsewhere, so autosave is paused to avoid overwriting it." actions={<Button size="sm" onClick={() => location.reload()}>Reload</Button>} />
    ) : (
      <div className="absolute top-16 right-3 z-[400] w-80">
        <Callout variant="danger" heading="Changed in another tab" text="This project was saved elsewhere, so autosave is paused to avoid overwriting it." actions={<Button size="sm" onClick={() => location.reload()}>Reload</Button>} />
      </div>
    )
  )

  return (
    <>
      {variant === 'rail' ? (
        <div data-testid="project-bar" className="flex h-full min-w-0 flex-1 items-center">{chrome}</div>
      ) : variant === 'panel' ? (
        <div data-testid="project-bar" className="min-w-0 flex-1">{chrome}</div>
      ) : (
        <ShellCard className="absolute top-3 right-3 z-[400] px-3 py-2" data-testid="project-bar">
          {chrome}
        </ShellCard>
      )}

      <input
        ref={importInputRef}
        type="file"
        accept=".fp,application/zip"
        className="hidden"
        aria-hidden
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (!file || !p.onImportFp) return
          setImportError('')
          setImportBusy(true)
          void p.onImportFp(file).catch((err: unknown) => {
            setImportError(err instanceof Error ? err.message : 'Could not import project')
          }).finally(() => setImportBusy(false))
        }}
      />

      <ApiKeyDialog open={keyOpen} onOpenChange={setKeyOpen} />
      <ShareProjectModal projectId={p.currentId} open={shareOpen} onOpenChange={setShareOpen} />

      <Modal open={!!importError} onOpenChange={(o) => { if (!o) setImportError('') }}>
        <div className="flex flex-col gap-3">
          <Heading size="base">Could not import project</Heading>
          <Text variant="subtle">{importError}</Text>
          <div className="flex justify-end">
            <Button onClick={() => setImportError('')}>OK</Button>
          </div>
        </div>
      </Modal>

      {importBusy && (
        <div className="pointer-events-none fixed inset-0 z-[500] flex items-end justify-center pb-8">
          <Badge color="amber">Importing project…</Badge>
        </div>
      )}

      {switchFailed}
      {missingOnServer}
      {conflict}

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

      <Modal open={!!deletingId} onOpenChange={(o) => { if (!o) setDeletingId(null) }}>
        <div className="flex flex-col gap-3">
          <Heading size="base">Delete “{p.projects.find((x) => x.id === deletingId)?.name || 'Untitled'}”?</Heading>
          <Text variant="subtle">The canvas, Foundation, logo and chat history are removed permanently.</Text>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setDeletingId(null)}>Cancel</Button>
            <Button
              variant="primary"
              onClick={() => {
                const id = deletingId
                setDeletingId(null)
                if (id) p.onDelete(id)
              }}
            >
              Delete
            </Button>
          </div>
        </div>
      </Modal>
    </>
  )
}