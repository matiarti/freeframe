import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useEditor } from 'tldraw'
import { Badge, Button, Callout, Dropdown, Heading, Input, Modal, Text, Tooltip } from '@fluxui-dev/react'
import { PlusIcon, XMarkIcon } from '@fluxui-dev/react/icons'
import { useListDragReorder } from './listDragReorder'
import { readProjectOrder, reorderIds } from './projectOrder'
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

export type ProjectInfo = { id: string; name: string }

const LABEL = { idle: 'Saved', pending: 'Unsaved…', saving: 'Saving…', saved: 'Saved', error: 'Offline · retrying', conflict: 'Conflict' } as const
const COLOR = { idle: 'zinc', pending: 'amber', saving: 'amber', saved: 'green', error: 'red', conflict: 'red' } as const

export function ProjectBar(p: {
  user: User; projects: ProjectInfo[]; currentId: string
  switching?: boolean; switchError?: string; onDismissSwitchError?: () => void
  onOpen: (id: string) => void; onNew: () => void
  onRename: (id: string, name: string) => void; onDelete: (id: string) => void; onReorder?: (ids: string[]) => void
  onSignOut: () => void
  crmAdmin?: boolean
  onImportFp?: (file: File) => Promise<void>
  /** @deprecated use variant */
  embedded?: boolean
  variant?: 'rail' | 'panel' | 'floating'
}) {
  const st = useSyncExternalStore(engine.subscribe, engine.getState)
  const current = p.projects.find((x) => x.id === p.currentId)
  const [draftName, setDraftName] = useState(current?.name ?? '')
  const [renaming, setRenaming] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const tabStripRef = useRef<HTMLDivElement>(null)
  const skipTabClick = useRef(false)
  const [keyOpen, setKeyOpen] = useState(false)
  const [migrateOpen, setMigrateOpen] = useState(false)
  const [migratePreview, setMigratePreview] = useState<EmailMigrateReport | null>(null)
  const [exportBusy, setExportBusy] = useState(false)
  const [importBusy, setImportBusy] = useState(false)
  const [importError, setImportError] = useState('')
  const [localBackupAt, setLocalBackupAt] = useState<number | null>(null)
  const renameInputRef = useRef<HTMLInputElement>(null)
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
    setRenaming(false)
  }, [p.currentId, current?.name])
  useEffect(() => {
    if (renaming) {
      requestAnimationFrame(() => {
        renameInputRef.current?.focus()
        renameInputRef.current?.select()
      })
    }
  }, [renaming])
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

  const onTabReorder = useCallback(
    (fromId: string, toId: string, where: 'before' | 'after') => {
      if (!p.onReorder) return
      p.onReorder(reorderIds(projectIds, fromId, toId, where))
    },
    [p.onReorder, projectIds],
  )

  const tabDrag = useListDragReorder({
    containerRef: tabStripRef,
    enabled: !!p.onReorder && p.projects.length > 1,
    axis: 'x',
    onDrop: onTabReorder,
  })

  function commitName(forId?: string) {
    const id = forId ?? renamingId ?? p.currentId
    const proj = p.projects.find((x) => x.id === id)
    setRenaming(false)
    setRenamingId(null)
    const next = draftName.trim()
    if (!next || next === proj?.name) {
      setDraftName(proj?.name ?? current?.name ?? '')
      return
    }
    p.onRename(id, next)
  }

  const variant = p.variant ?? (p.embedded ? 'panel' : 'floating')

  const browserTabs = (
    <div className="flex h-full min-w-0 flex-1 items-end">
      <div
        ref={tabStripRef}
        className="pf-tab-strip flex h-full min-w-0 items-end overflow-x-auto px-2.5"
        role="tablist"
        aria-label="Projects"
      >
        {p.projects.map((proj) => {
          const active = proj.id === p.currentId
          const renamingTab = renamingId === proj.id || (active && renaming && !renamingId)
          return (
            <div
              key={proj.id}
              data-active={active ? 'true' : 'false'}
              className={[
                'pf-browser-tab group flex min-w-[7.5rem] max-w-[13rem] shrink-0 items-center transition-colors',
                tabDrag.dropMarker(proj.id),
              ].join(' ')}
              {...tabDrag.rowProps(proj.id, !!p.onReorder && !renamingTab)}
              onDragStart={(e) => {
                tabDrag.rowProps(proj.id).onDragStart(e)
                skipTabClick.current = false
              }}
              onDragEnd={(e) => {
                tabDrag.rowProps(proj.id).onDragEnd()
                skipTabClick.current = true
              }}
            >
              {renamingTab ? (
                <div className="flex w-full items-center gap-1.5 px-2.5">
                  <span
                    className="size-1.5 shrink-0 rounded-full"
                    style={{ background: 'var(--pf-accent)' }}
                    aria-hidden
                  />
                  <input
                    ref={renameInputRef}
                    aria-label="Project name"
                    value={draftName}
                    maxLength={80}
                    placeholder="Untitled"
                    className="min-w-0 flex-1 rounded bg-zinc-900 px-1 py-0.5 text-xs font-medium text-zinc-50 outline-none ring-1 ring-zinc-700"
                    onChange={(e) => setDraftName(e.target.value)}
                    onBlur={() => commitName(proj.id)}
                    onKeyDown={(e) => {
                      e.stopPropagation()
                      if (e.key === 'Enter') { e.preventDefault(); commitName(proj.id) }
                      if (e.key === 'Escape') { setDraftName(proj.name ?? ''); setRenaming(false); setRenamingId(null) }
                    }}
                  />
                </div>
              ) : (
                <>
                  <Tooltip content={`${proj.name || 'Untitled'} · Drag to reorder`}>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={active}
                      data-testid={active ? 'project-tab-active' : undefined}
                      onClick={() => {
                        if (skipTabClick.current) { skipTabClick.current = false; return }
                        if (!active && !p.switching) p.onOpen(proj.id)
                      }}
                      onDoubleClick={(e) => {
                        e.preventDefault()
                        setRenamingId(proj.id)
                        setRenaming(true)
                        setDraftName(proj.name ?? '')
                      }}
                      className={[
                        'flex h-full min-w-0 flex-1 items-center gap-1.5 pl-3 pr-1 text-left text-xs font-medium transition-colors',
                        active ? 'text-zinc-50' : 'text-zinc-400 hover:text-zinc-200',
                      ].join(' ')}
                    >
                      {active && (
                        <span
                          className="size-1.5 shrink-0 rounded-full"
                          style={{ background: 'var(--pf-accent)' }}
                          aria-hidden
                        />
                      )}
                      <span className="min-w-0 flex-1 truncate">{proj.name || 'Untitled'}</span>
                    </button>
                  </Tooltip>
                  {!p.switching && (
                    <Tooltip content="Close project">
                      <button
                        type="button"
                        aria-label={`Delete ${proj.name || 'Untitled'}`}
                        className="mr-1.5 flex size-5 shrink-0 items-center justify-center rounded text-zinc-500 opacity-0 transition-opacity group-hover:opacity-100 hover:bg-zinc-800 hover:text-zinc-200"
                        onClick={(e) => { e.stopPropagation(); setDeletingId(proj.id) }}
                      >
                        <XMarkIcon className="size-3" aria-hidden />
                      </button>
                    </Tooltip>
                  )}
                </>
              )}
            </div>
          )
        })}
      </div>
      <Tooltip content="New project">
        <button
          type="button"
          aria-label="New project"
          onClick={p.onNew}
          className="mb-1 ml-0.5 flex size-6 shrink-0 items-center justify-center rounded-md text-zinc-400 transition-colors hover:bg-zinc-800/80 hover:text-zinc-100"
        >
          <PlusIcon className="size-3.5" aria-hidden />
        </button>
      </Tooltip>
    </div>
  )

  const projectTabs = (
    <div
      className="flex min-w-0 max-w-[min(40vw,14rem)] items-center gap-0.5 overflow-x-auto rounded-lg border border-zinc-800 bg-zinc-950 p-0.5"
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
              onClick={() => { if (!active && !p.switching) p.onOpen(proj.id) }}
              className={[
                'max-w-[6.5rem] shrink-0 truncate rounded-md px-2 py-1 text-left text-[11px] font-medium transition-colors',
                active ? 'pf-segment-active ring-1' : 'text-zinc-500 hover:bg-zinc-900 hover:text-zinc-200',
              ].join(' ')}
            >
              {proj.name || 'Untitled'}
            </button>
          </Tooltip>
        )
      })}
    </div>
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
      {LABEL[st.status]}
    </span>
  ) : (
    <Badge color={COLOR[st.status]} data-testid="save-status">{LABEL[st.status]}</Badge>
  )

  const actions = (
    <>
      {statusEl}
      <Dropdown>
        <Dropdown.Trigger>
          <Button size="sm" variant="ghost" square aria-label="Project actions">•••</Button>
        </Dropdown.Trigger>
        <Dropdown.Menu>
          {variant === 'rail' && (
            <Dropdown.Item
              onClick={() => {
                setRenamingId(p.currentId)
                setRenaming(true)
                setDraftName(current?.name ?? '')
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
          <Dropdown.Item
            onClick={() => {
              refreshMigratePreview()
              setMigrateOpen(true)
            }}
          >
            Tune up email project…
          </Dropdown.Item>
          <Dropdown.Item variant="danger" onClick={() => setDeletingId(p.currentId)}>Delete project…</Dropdown.Item>
        </Dropdown.Menu>
      </Dropdown>
      <AccountMenu user={p.user} onSignOut={p.onSignOut} onApiKey={() => setKeyOpen(true)} crmAdmin={p.crmAdmin} />
    </>
  )

  const chrome =
    variant === 'rail' ? (
      <div className="flex h-full min-w-0 flex-1 items-end justify-between gap-3">
        {browserTabs}
        <div className="flex h-full shrink-0 items-center gap-1">{actions}</div>
      </div>
    ) : (
      <div className="space-y-2.5">
        <div className="flex items-center gap-1">
          <div className="min-w-0 flex-1">{projectTabs}</div>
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
        <div data-testid="project-bar" className="flex h-full min-w-0 flex-1 items-end">{chrome}</div>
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