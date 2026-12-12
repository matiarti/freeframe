import { useCallback, useEffect, useRef, useState } from 'react'
import { Tldraw, Editor, Box, createShapeId, type TLComponents } from 'tldraw'
import { Callout, Button, Skeleton, Text } from '@fluxui-dev/react'
import { HtmlFrameShapeUtil } from './HtmlFrameShape'
import { BrowserShapeUtil } from './BrowserShape'
import { SectionShapeUtil } from './SectionShape'
import { CanvasShortcuts } from './CanvasShortcuts'
import { stripMemberFromAllSections } from './sections'
import { ImportProvider } from './ImportDialog'
import { LeftShell } from './LeftShell'
import { RightShell } from './RightShell'
import { ShellInsets } from './ShellInsets'
import { ShellChromeVars } from './ShellChromeVars'
import { ShellTopRail } from './ShellTopRail'
import { useShellCollapse } from './shellCollapse'
import { ProjectBar, type ProjectInfo } from './ProjectBar'
import { sampleHero, samplePricing } from './samples'
import { focusBounds, focusShapes } from './canvas'
import { api, ApiError } from './api'
import {
  readProjectOrder,
  sortProjectsByOrder,
  writeProjectOrder,
} from './projectOrder'
import { engine, type SavedProject } from './persist'
import { parseProjectFile } from './projectFile'
import { isWorkspaceArchive, parseWorkspaceFileBytes } from './workspaceFile'
import { closeConn, setProject as setBrowserProject } from './browserClient'
import { connectCollab, disconnectCollab } from './collab'
import { CollabCursors } from './CollabCursors'
import { rememberShareToken, recallShareToken, setActiveShareToken, clearShareToken } from './shareSession'
import type { User } from './Auth'
import * as logos from './logos'
import { tokenStore } from './tokens'
import { assetStore } from './assets'
import {
  applyImportedUserFoundation,
  flushUserFoundation,
  flushUserFoundationForUnload,
  loadUserFoundation,
  resetUserFoundationSession,
  scheduleUserFoundationSave,
  userFoundationReady,
} from './userFoundation'
import { PersistentStorageBanner } from './PersistentStorageBanner'
import { brandStore } from './logos'

const shapeUtils = [HtmlFrameShapeUtil, BrowserShapeUtil, SectionShapeUtil]
const tldrawComponents: TLComponents = {
  StylePanel: null,
  Toolbar: null,
  MenuPanel: null,
  HelperButtons: null,
  NavigationPanel: null,
}
const tldrawOptions = { actionShortcutsLocation: 'menu' as const }
const lastKey = (u: User) => `pf:last:${u.id}`

function seed(editor: Editor) {
  editor.createShapes([
    { id: createShapeId(), type: 'html-frame', x: 0, y: 0, props: { w: 520, h: 380, title: 'Hero (source)', html: sampleHero, fid: 'f1' } },
    { id: createShapeId(), type: 'html-frame', x: 580, y: 0, props: { w: 520, h: 380, title: 'Pricing (source)', html: samplePricing, fid: 'f2' } },
  ] as any)
}

function resolveTldrawLicenseKey() {
  return String(import.meta.env.VITE_TLDRAW_LICENSE_KEY || '').trim()
}

export function Workspace({ user, crmAdmin, joinShareToken, onSignOut }: { user: User; crmAdmin?: boolean; joinShareToken?: string; onSignOut: () => void }) {
  const [projects, setProjects] = useState<ProjectInfo[]>([])
  const [project, setOpen] = useState<SavedProject | null>(null)
  const [loadingMsg, setLoadingMsg] = useState('Loading your project…')
  const [error, setError] = useState('')
  const [switchError, setSwitchError] = useState('')
  const [switching, setSwitching] = useState(false)
  const openGen = useRef(0)
  const [tldrawLicenseKey, setTldrawLicenseKey] = useState(resolveTldrawLicenseKey)
  const [licenseChecked, setLicenseChecked] = useState(() => !!resolveTldrawLicenseKey())
  const [collaborator, setCollaborator] = useState(false)
  const { leftCollapsed, rightCollapsed, toggleLeft, toggleRight, expandRight, toggleZen } = useShellCollapse()

  useEffect(() => {
    if (tldrawLicenseKey) {
      setLicenseChecked(true)
      return
    }
    let gone = false
    fetch('/api/health')
      .then((r) => r.json())
      .then((h) => {
        if (gone) return
        const k = String(h.tldrawLicenseKey || '').trim()
        if (k) setTldrawLicenseKey(k)
      })
      .catch(() => {})
      .finally(() => { if (!gone) setLicenseChecked(true) })
    return () => { gone = true }
  }, [tldrawLicenseKey])

  const open = useCallback(async (id: string) => {
    if (!id || project?.id === id) return
    const gen = ++openGen.current
    const booting = !project
    if (!booting) setSwitching(true)
    setSwitchError('')
    setLoadingMsg('Loading your project…')
    if (booting) setError('')
    if (engine.hasEditor) await engine.flush().catch(() => {})
    if (gen !== openGen.current) return
    try {
      const p = await api<SavedProject>(`/api/projects/${id}`)
      if (gen !== openGen.current) return
      const isCollab = p.role === 'collaborator'
      setCollaborator(isCollab)
      if (isCollab) {
        const t = recallShareToken(id)
        if (t) setActiveShareToken(t)
      } else {
        clearShareToken(id)
        setActiveShareToken('')
      }
      engine.detach()
      setBrowserProject(p.id)
      engine.stage(p)
      try { localStorage.setItem(lastKey(user), p.id) } catch { /* private mode */ }
      setOpen(p)
    } catch (e: any) {
      if (gen !== openGen.current) return
      const msg = e?.message || 'Could not open project'
      if (booting) setError(msg)
      else {
        setSwitchError(msg)
        if (e instanceof ApiError && e.status === 404) {
          setProjects((list) => list.filter((x) => x.id !== id))
        }
      }
    } finally {
      if (gen === openGen.current) setSwitching(false)
    }
  }, [user, project])

  const create = useCallback(async () => {
    const p = await api<ProjectInfo>('/api/projects', { method: 'POST', body: { name: 'Untitled' } })
    setProjects((l) => {
      const next = [p, ...l]
      writeProjectOrder(user.id, next.map((x) => x.id))
      return next
    })
    await open(p.id)
  }, [open, user.id])

  const importFp = useCallback(async (file: File) => {
    await engine.flush().catch(() => {})
    const buf = new Uint8Array(await file.arrayBuffer())
    if (isWorkspaceArchive(buf)) {
      const ws = parseWorkspaceFileBytes(buf)
      await applyImportedUserFoundation(ws.foundation)
      const createdIds: string[] = []
      for (const proj of ws.projects) {
        const name = (proj.name || 'Imported').trim().slice(0, 80) || 'Imported'
        const created = await api<ProjectInfo>('/api/projects', { method: 'POST', body: { name } })
        await api(`/api/projects/${created.id}`, {
          method: 'PUT',
          body: { name, canvas: proj.canvas, meta: proj.meta, baseRev: 0 },
        })
        createdIds.push(created.id)
      }
      setProjects((l) => {
        const imported = createdIds.map((id, i) => ({
          id,
          name: ws.projects[i]?.name || 'Imported',
        }))
        const next = [...imported, ...l.filter((x) => !createdIds.includes(x.id))]
        writeProjectOrder(user.id, next.map((x) => x.id))
        return next
      })
      await open(createdIds[0])
      return
    }
    const bundle = await parseProjectFile(file)
    await applyImportedUserFoundation(bundle.meta)
    const name = (bundle.manifest.name || 'Imported').trim().slice(0, 80) || 'Imported'
    const created = await api<ProjectInfo>('/api/projects', { method: 'POST', body: { name } })
    await api(`/api/projects/${created.id}`, {
      method: 'PUT',
      body: { name, canvas: bundle.canvas, meta: bundle.meta, baseRev: 0 },
    })
    setProjects((l) => {
      const next = [{ id: created.id, name: created.name }, ...l]
      writeProjectOrder(user.id, next.map((x) => x.id))
      return next
    })
    await open(created.id)
  }, [open, user.id])

  useEffect(() => {
    let cancelled = false
    const slow = window.setTimeout(() => {
      if (!cancelled && !project) setLoadingMsg('Still loading… large projects can take a moment.')
    }, 4000)
    ;(async () => {
      try {
        if (joinShareToken) {
          let foundationOk = await loadUserFoundation()
          if (!foundationOk) foundationOk = await loadUserFoundation()
          if (cancelled) return
          const p = await api<SavedProject & { shareToken?: string }>(`/api/share/${joinShareToken}`)
          if (cancelled) return
          rememberShareToken(p.id, joinShareToken)
          setActiveShareToken(joinShareToken)
          setCollaborator(true)
          setProjects([{ id: p.id, name: p.name }])
          engine.detach()
          setBrowserProject(p.id)
          engine.stage(p)
          setOpen(p)
          return
        }
        let foundationOk = await loadUserFoundation()
        if (!foundationOk && !cancelled) foundationOk = await loadUserFoundation()
        if (cancelled) return
        if (!foundationOk && !userFoundationReady()) {
          setError('Could not load your Foundation settings. Check your connection and retry.')
          return
        }
        const { projects: list } = await api<{ projects: ProjectInfo[] }>('/api/projects')
        if (cancelled) return
        const order = readProjectOrder(user.id)
        setProjects(sortProjectsByOrder(list, order))
        writeProjectOrder(user.id, sortProjectsByOrder(list, order).map((x) => x.id))
        let last = ''
        try { last = localStorage.getItem(lastKey(user)) || '' } catch { /* ignore */ }
        const id = list.find((p) => p.id === last)?.id || list[0]?.id
        if (id) await open(id)
        else await create()
      } catch (e: any) { if (!cancelled) setError(e.message) }
    })()
    const hide = () => {
      if (document.visibilityState === 'hidden') {
        void engine.flush()
        void flushUserFoundation()
      }
    }
    const onLeave = () => {
      engine.flushForUnload()
      flushUserFoundationForUnload()
    }
    document.addEventListener('visibilitychange', hide)
    window.addEventListener('pagehide', onLeave)
    window.addEventListener('beforeunload', onLeave)
    return () => {
      cancelled = true
      window.clearTimeout(slow)
      document.removeEventListener('visibilitychange', hide)
      window.removeEventListener('pagehide', onLeave)
      window.removeEventListener('beforeunload', onLeave)
      engine.detach()
      disconnectCollab()
      resetUserFoundationSession()
      clearShareToken()
    }
  }, [])

  useEffect(() => {
    const u1 = tokenStore.subscribe(scheduleUserFoundationSave)
    const u2 = brandStore.subscribe(scheduleUserFoundationSave)
    return () => { u1(); u2() }
  }, [user.id])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)) return
      if (e.key === '\\' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault()
        toggleZen()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [toggleZen])

  const onMount = useCallback((editor: Editor) => {
    editor.user.updateUserPreferences({ colorScheme: 'system' })
    if (import.meta.env.DEV) { (window as any).__editor = editor; (window as any).__logos = logos; (window as any).__engine = engine; (window as any).__tokens = tokenStore; (window as any).__assets = assetStore }
    editor.sideEffects.registerAfterDeleteHandler('shape', (shape) => {
      if (shape.type === 'browser-frame') closeConn(shape.id)
      else stripMemberFromAllSections(editor, shape.id)
    })
    const fresh = engine.attach(editor, project!, () => {
      const ids = [...editor.getCurrentPageShapeIds()]
      if (ids.length) focusShapes(editor, ids)
    })
    if (fresh) {
      seed(editor)
      engine.dirty()
      focusBounds(editor, new Box(0, 0, 1100, 380), false)
    }
    if (project) connectCollab(editor, project.id)
    return () => disconnectCollab()
  }, [project])

  async function rename(id: string, name: string) {
    await api(`/api/projects/${id}`, { method: 'PATCH', body: { name } })
    setProjects((l) => l.map((p) => (p.id === id ? { ...p, name } : p)))
    if (project?.id === id) engine.rename(name)
  }

  function reorderProjects(ids: string[]) {
    setProjects((list) => sortProjectsByOrder(list, ids))
    writeProjectOrder(user.id, ids)
  }

  async function remove(id: string) {
    const closingOpen = project?.id === id
    if (closingOpen) {
      engine.detach()
      setOpen(null)
    }
    await api(`/api/projects/${id}`, { method: 'DELETE' })
    if (closingOpen) {
      try { localStorage.removeItem(lastKey(user)) } catch { /* ignore */ }
    }
    const rest = projects.filter((p) => p.id !== id)
    setProjects(rest)
    writeProjectOrder(user.id, rest.map((p) => p.id))
    if (closingOpen) {
      if (rest[0]) await open(rest[0].id)
      else await create()
    }
  }

  const saveAsNew = useCallback(async () => {
    const oldId = project?.id
    try {
      const r = await engine.recreateOnServer()
      if (!r) return
      setProjects((list) => {
        const withoutOld = oldId ? list.filter((x) => x.id !== oldId) : list
        const next = [{ id: r.id, name: r.name }, ...withoutOld.filter((x) => x.id !== r.id)]
        writeProjectOrder(user.id, next.map((x) => x.id))
        return next
      })
      try { localStorage.setItem(lastKey(user), r.id) } catch { /* ignore */ }
      await open(r.id)
    } catch (e: any) {
      setSwitchError(e?.message || 'Could not save as new project')
    }
  }, [open, project?.id, user])

  async function signOut() {
    await engine.flush().catch(() => {})
    await flushUserFoundation()
    engine.detach()
    await api('/api/auth/logout', { method: 'POST' }).catch(() => {})
    onSignOut()
  }

  if (error) return <div className="fixed inset-0 flex items-center justify-center p-6"><Callout variant="danger" heading="Could not load your projects" text={error} actions={<Button size="sm" onClick={() => location.reload()}>Retry</Button>} /></div>
  if (project && licenseChecked && !tldrawLicenseKey && import.meta.env.PROD) {
    return (
      <div className="fixed inset-0 flex items-center justify-center p-6 bg-zinc-950">
        <Callout
          variant="warning"
          heading="tldraw license required"
          text={<>Add <code>TLDRAW_LICENSE_KEY</code> in Vercel (server env) or <code>VITE_TLDRAW_LICENSE_KEY</code> at build time. Free hobby or 100-day trial: <a className="underline" href="https://tldraw.dev/get-a-license/hobby" target="_blank" rel="noreferrer">tldraw.dev/get-a-license</a>. Include <code>funnypapers.vercel.app</code> on the key.</>}
        />
      </div>
    )
  }
  return (
    <div className="pf-workspace dark fixed inset-0 bg-zinc-950">
      <PersistentStorageBanner />
      {project && (!import.meta.env.PROD || tldrawLicenseKey) ? (
        <Tldraw
          key={`${project.id}:${tldrawLicenseKey}`}
          licenseKey={tldrawLicenseKey || undefined}
          shapeUtils={shapeUtils}
          components={tldrawComponents}
          options={tldrawOptions}
          onMount={onMount}
        >
          <ShellChromeVars />
          <ShellInsets leftCollapsed={leftCollapsed} rightCollapsed={rightCollapsed} />
          <ShellTopRail>
            <ProjectBar
              variant="rail"
              user={user}
              projects={projects}
              currentId={project.id}
              collaborator={collaborator}
              switching={switching}
              switchError={switchError}
              onDismissSwitchError={() => setSwitchError('')}
              onOpen={open}
              onNew={create}
              onRename={rename}
              onDelete={remove}
              onReorder={reorderProjects}
              onSignOut={signOut}
              crmAdmin={crmAdmin}
              onImportFp={importFp}
              onSaveAsNew={saveAsNew}
            />
            <CollabCursors />
          </ShellTopRail>
          <CanvasShortcuts onToggleShell={toggleZen} />
          <ImportProvider>
            <LeftShell collapsed={leftCollapsed} onToggleCollapsed={toggleLeft} />
            <RightShell
              collapsed={rightCollapsed}
              onToggleCollapsed={toggleRight}
              onExpand={expandRight}
              projectId={project.id}
            />
          </ImportProvider>
        </Tldraw>
      ) : (
        <div className="fixed inset-0 flex flex-col items-center justify-center gap-3 p-6 bg-zinc-950">
          <Skeleton className="h-8 w-48" />
          <Text variant="subtle">{project && !licenseChecked ? 'Checking license…' : loadingMsg}</Text>
        </div>
      )}
    </div>
  )
}