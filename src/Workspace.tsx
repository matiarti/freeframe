import { useCallback, useEffect, useState } from 'react'
import { Tldraw, Editor, Box, createShapeId, type TLComponents } from 'tldraw'
import { Callout, Button, Skeleton, Text } from '@fluxui-dev/react'
import { HtmlFrameShapeUtil } from './HtmlFrameShape'
import { BrowserShapeUtil } from './BrowserShape'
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
import { api } from './api'
import { engine, type SavedProject } from './persist'
import { parseProjectFile } from './projectFile'
import { closeConn, setProject as setBrowserProject } from './browserClient'
import type { User } from './Auth'
import * as logos from './logos'
import { tokenStore } from './tokens'
import { assetStore } from './assets'
import { flushUserFoundation, loadUserFoundation, resetUserFoundationSession, scheduleUserFoundationSave } from './userFoundation'
import { brandStore } from './logos'

const shapeUtils = [HtmlFrameShapeUtil, BrowserShapeUtil]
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

export function Workspace({ user, onSignOut }: { user: User; onSignOut: () => void }) {
  const [projects, setProjects] = useState<ProjectInfo[]>([])
  const [project, setOpen] = useState<SavedProject | null>(null)
  const [loadingMsg, setLoadingMsg] = useState('Loading your project…')
  const [error, setError] = useState('')
  const [tldrawLicenseKey, setTldrawLicenseKey] = useState(resolveTldrawLicenseKey)
  const [licenseChecked, setLicenseChecked] = useState(() => !!resolveTldrawLicenseKey())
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

  const open = useCallback(async (id: string, opts?: { keepMounted?: boolean }) => {
    if (engine.hasEditor) await engine.flush().catch(() => {})
    engine.detach()
    if (!opts?.keepMounted) setOpen(null)
    setLoadingMsg('Loading your project…')
    setError('')
    try {
      const p = await api<SavedProject>(`/api/projects/${id}`)
      setBrowserProject(p.id)
      engine.stage(p)
      try { localStorage.setItem(lastKey(user), p.id) } catch { /* private mode */ }
      setOpen(p)
    } catch (e: any) { setError(e.message) }
  }, [user])

  const create = useCallback(async () => {
    const p = await api<ProjectInfo>('/api/projects', { method: 'POST', body: { name: 'Untitled' } })
    setProjects((l) => [p, ...l])
    await open(p.id)
  }, [open])

  const importFp = useCallback(async (file: File) => {
    const bundle = await parseProjectFile(file)
    await engine.flush().catch(() => {})
    const name = (bundle.manifest.name || 'Imported').trim().slice(0, 80) || 'Imported'
    const created = await api<ProjectInfo>('/api/projects', { method: 'POST', body: { name } })
    await api(`/api/projects/${created.id}`, {
      method: 'PUT',
      body: { name, canvas: bundle.canvas, meta: bundle.meta, baseRev: 0 },
    })
    setProjects((l) => [{ id: created.id, name: created.name }, ...l])
    await open(created.id)
  }, [open])

  useEffect(() => {
    let cancelled = false
    const slow = window.setTimeout(() => {
      if (!cancelled && !project) setLoadingMsg('Still loading… large projects can take a moment.')
    }, 4000)
    ;(async () => {
      try {
        await loadUserFoundation()
        if (cancelled) return
        const { projects: list } = await api<{ projects: ProjectInfo[] }>('/api/projects')
        if (cancelled) return
        setProjects(list)
        let last = ''
        try { last = localStorage.getItem(lastKey(user)) || '' } catch { /* ignore */ }
        const id = list.find((p) => p.id === last)?.id || list[0]?.id
        if (id) await open(id)
        else await create()
      } catch (e: any) { if (!cancelled) setError(e.message) }
    })()
    const hide = () => { if (document.visibilityState === 'hidden') void engine.flush() }
    document.addEventListener('visibilitychange', hide)
    return () => {
      cancelled = true
      window.clearTimeout(slow)
      document.removeEventListener('visibilitychange', hide)
      engine.detach()
      resetUserFoundationSession()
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
    editor.sideEffects.registerAfterDeleteHandler('shape', (shape) => { if (shape.type === 'browser-frame') closeConn(shape.id) })
    const fresh = engine.attach(editor, project!, () => {
      const ids = [...editor.getCurrentPageShapeIds()]
      if (ids.length) focusShapes(editor, ids)
    })
    if (fresh) {
      seed(editor)
      engine.dirty()
      focusBounds(editor, new Box(0, 0, 1100, 380), false)
    }
  }, [project])

  async function rename(name: string) {
    engine.rename(name)
    setProjects((l) => l.map((p) => (p.id === project?.id ? { ...p, name } : p)))
  }

  async function remove() {
    if (!project) return
    const id = project.id
    engine.detach(); setOpen(null)
    await api(`/api/projects/${id}`, { method: 'DELETE' })
    try { localStorage.removeItem(lastKey(user)) } catch { /* ignore */ }
    const rest = projects.filter((p) => p.id !== id)
    setProjects(rest)
    if (rest[0]) await open(rest[0].id); else await create()
  }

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
              onOpen={open}
              onNew={create}
              onRename={rename}
              onDelete={remove}
              onSignOut={signOut}
              onImportFp={importFp}
            />
          </ShellTopRail>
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