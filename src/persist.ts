import { getSnapshot, loadSnapshot, type Editor } from 'tldraw'
import { api, ApiError } from './api'
import { tokenStore } from './tokens'
import { brandStore } from './logos'
import { seedFoundationFromProject, useProjectFoundationFallback } from './userFoundation'
import { assetStore } from './assets'
import { componentStore } from './componentStore'
import { emailTemplateStore } from './emailTemplateStore'
import { emailProjectSettings } from './emailProjectSettings.ts'

export type ChatMsg = { id: number; role: 'user' | 'assistant' | 'event' | 'error' | 'usage'; text: string }
export type SavedProject = { id: string; name: string; rev: number; canvas: any; meta: any; chat: { units: number } | null }
type Status = 'idle' | 'pending' | 'saving' | 'saved' | 'error' | 'conflict'
export type SaveState = { status: Status; message: string }

const DELAY = 1500

/**
 * Autosave for the open project: canvas + Foundation + logo + the chat transcript, sent as one document.
 * The server rejects a save made from a stale revision (another tab), and we stop saving rather than overwrite it.
 * (The model-side conversation and token spend live on the server and are saved after every chat turn.)
 */
class Engine {
  project: { id: string; name: string; rev: number } | null = null
  state: SaveState = { status: 'idle', message: '' }
  private editor: Editor | null = null
  private messages: ChatMsg[] = []
  private spent = 0
  private timer: ReturnType<typeof setTimeout> | undefined
  private inflight: Promise<void> | null = null
  private again = false
  private hydrating = false
  private canvasTask: ReturnType<typeof setTimeout> | undefined
  private off: Array<() => void> = []
  private listeners = new Set<() => void>()

  subscribe = (l: () => void) => { this.listeners.add(l); return () => { this.listeners.delete(l) } }
  getState = () => this.state
  private set(status: Status, message = '') {
    if (this.state.status === status && this.state.message === message) return
    this.state = { status, message }
    this.listeners.forEach((l) => l())
  }

  /** Called before the editor mounts, so the chat panel's first render already has the saved transcript and spend. */
  stage(p: SavedProject) {
    this.messages = Array.isArray(p.meta?.ui?.messages) ? p.meta.ui.messages : []
    this.spent = p.chat?.units ?? 0
  }

  get hasEditor() { return !!this.editor }

  /** Restore the saved project into a freshly mounted editor. Returns true when the project is new (nothing was saved yet). */
  attach(editor: Editor, p: SavedProject, onCanvasRestored?: () => void): boolean {
    this.detach()
    this.editor = editor
    this.project = { id: p.id, name: p.name, rev: p.rev }
    this.hydrating = true // restoring must not look like an edit
    try {
      if (useProjectFoundationFallback()) seedFoundationFromProject(p.meta)
      assetStore.hydrate(p.meta?.assets ?? [])
      componentStore.hydrate(p.meta?.components)
      emailTemplateStore.hydrate(p.meta?.emailTemplates)
      emailProjectSettings.hydrate(p.meta?.email)
    } finally { this.hydrating = false }
    const fresh = !p.canvas
    if (p.canvas) {
      clearTimeout(this.canvasTask)
      this.hydrating = true
      // Large canvases (captured pages with inlined images) can block the main thread for seconds; defer so the shell paints.
      this.canvasTask = setTimeout(() => {
        this.canvasTask = undefined
        try {
          if (this.editor === editor && this.project?.id === p.id) loadSnapshot(editor.store, p.canvas)
        } catch { /* corrupt canvas snapshot */ }
        finally { this.hydrating = false; onCanvasRestored?.() }
      }, 0)
    }
    this.off = [
      editor.store.listen(() => this.dirty(), { source: 'user', scope: 'document' }),
      tokenStore.subscribe(() => this.dirty()),
      brandStore.subscribe(() => this.dirty()),
      assetStore.subscribe(() => this.dirty()),
      componentStore.subscribe(() => this.dirty()),
      emailTemplateStore.subscribe(() => this.dirty()),
      emailProjectSettings.subscribe(() => this.dirty()),
    ]
    this.set('idle')
    return fresh
  }

  detach() {
    clearTimeout(this.timer)
    clearTimeout(this.canvasTask)
    this.canvasTask = undefined
    this.off.forEach((f) => f()); this.off = []
    this.editor = null; this.project = null; this.again = false
  }

  initialMessages = () => this.messages
  initialSpent = () => this.spent
  setMessages(m: ChatMsg[], spent: number) { this.messages = m; this.spent = spent; this.dirty() }
  rename(name: string) { if (this.project) { this.project.name = name; this.dirty() } }

  dirty() {
    if (this.hydrating || !this.project || this.state.status === 'conflict') return
    this.set('pending')
    clearTimeout(this.timer)
    this.timer = setTimeout(() => void this.save(), DELAY)
  }

  /** Save right now if something is waiting (before switching project, signing out, or hiding the tab). */
  async flush() {
    clearTimeout(this.timer)
    if (this.state.status === 'pending' || this.state.status === 'error') await this.save()
    else if (this.inflight) await this.inflight
  }

  async save(): Promise<void> {
    const p = this.project, editor = this.editor
    if (!p || !editor || this.state.status === 'conflict') return
    if (this.inflight) { this.again = true; return this.inflight }
    clearTimeout(this.timer)
    this.set('saving')
    this.inflight = (async () => {
      try {
        const r = await api<{ rev: number }>(`/api/projects/${p.id}`, {
          method: 'PUT',
          body: {
            name: p.name, baseRev: p.rev, canvas: getSnapshot(editor.store),
            meta: {
              foundation: tokenStore.snapshot(),
              brand: brandStore.snapshot(),
              assets: assetStore.snapshot(),
              components: componentStore.snapshot(),
              emailTemplates: emailTemplateStore.snapshot(),
              email: emailProjectSettings.snapshot(),
              ui: { messages: this.messages.slice(-300), spent: this.spent },
            },
          },
        })
        p.rev = r.rev
        if (this.project === p && this.state.status === 'saving') this.set('saved')
      } catch (e) {
        if (this.project !== p) return
        if (e instanceof ApiError && e.status === 409) this.set('conflict', e.message)
        else {
          this.set('error', e instanceof Error ? e.message : 'Could not save')
          this.timer = setTimeout(() => void this.save(), 8000) // keep trying; the data is still in the editor
        }
      } finally {
        this.inflight = null
        if (this.again) { this.again = false; if (this.project === p) void this.save() }
      }
    })()
    return this.inflight
  }
}

export const engine = new Engine()
