import { useSyncExternalStore } from 'react'

// One WebSocket per canvas browser shape, owned here (not by the React component) so that scrolling a shape off-screen
// or re-rendering never drops the live page. Connections close when the shape is deleted.
export type BState = { status: 'connecting' | 'live' | 'closed' | 'error'; url: string; title: string; error: string; capturing: boolean; hasFrame: boolean }
export type Captured = { id: number; title: string; url: string; w: number; h: number; html: string; digest: string; kind: 'html' | 'image'; note?: string; assets?: any[]; shot?: string; theme?: Record<string, string | number> }

type Conn = {
  ws: WebSocket; state: BState; img: HTMLImageElement | null; last: string; vw: number; vh: number
  pending: Map<number, { resolve: (c: Captured) => void; reject: (e: Error) => void }>; nextId: number
}
const conns = new Map<string, Conn>()
const idle: BState = { status: 'connecting', url: '', title: '', error: '', capturing: false, hasFrame: false }

// listeners are keyed by shape id, so a component can subscribe before its connection exists
const listeners = new Map<string, Set<() => void>>()
const emit = (shapeId: string, c: Conn) => { c.state = { ...c.state }; listeners.get(shapeId)?.forEach((l) => l()) }

// The open project: the server only streams a browser to the project's owner, and keys sessions by project.
let projectId = ''
export function setProject(id: string) { closeAll(); projectId = id }
export function closeAll() { conns.forEach((c) => c.ws.close()); conns.clear() }

export function ensureConn(shapeId: string, key: string, w: number, h: number, force = false, url = ''): Conn {
  const existing = conns.get(shapeId)
  if (existing && !force && existing.ws.readyState <= 1) return existing
  existing?.ws.close()
  const proto = location.protocol === 'https:' ? 'wss' : 'ws'
  const ws = new WebSocket(`${proto}://${location.host}/api/browser?project=${encodeURIComponent(projectId)}&key=${encodeURIComponent(key)}&w=${w}&h=${h}${url ? `&url=${encodeURIComponent(url)}` : ''}`)
  const c: Conn = { ws, state: { ...idle }, img: null, last: '', vw: w, vh: h, pending: new Map(), nextId: 1 }
  conns.set(shapeId, c)
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data)
    if (m.t === 'frame') {
      c.last = 'data:image/jpeg;base64,' + m.data
      c.vw = m.w; c.vh = m.h
      if (c.img) c.img.src = c.last
      if (!c.state.hasFrame || c.state.status !== 'live') { c.state.hasFrame = true; c.state.status = 'live'; c.state.error = ''; emit(shapeId, c) }
    } else if (m.t === 'nav') { c.state.url = m.url; c.state.title = m.title; emit(shapeId, c) }
    else if (m.t === 'capturing') { c.state.capturing = true; emit(shapeId, c) }
    else if (m.t === 'captured') { c.state.capturing = false; emit(shapeId, c); c.pending.get(m.id)?.resolve(m); c.pending.delete(m.id) }
    else if (m.t === 'error') {
      if (m.id && c.pending.has(m.id)) { c.state.capturing = false; c.pending.get(m.id)!.reject(new Error(m.message)); c.pending.delete(m.id) }
      else c.state.error = m.message
      emit(shapeId, c)
    } else if (m.t === 'fatal') { c.state.status = 'error'; c.state.error = m.message; emit(shapeId, c) }
  }
  ws.onclose = () => { if (c.state.status !== 'error') c.state.status = 'closed'; c.state.capturing = false; c.pending.forEach((p) => p.reject(new Error('Browser disconnected'))); c.pending.clear(); emit(shapeId, c) }
  ws.onerror = () => { c.state.error = c.state.error || 'Could not reach the API server. Is `npm run dev` running?'; emit(shapeId, c) }
  return c
}

export function closeConn(shapeId: string) {
  const c = conns.get(shapeId)
  if (c) { c.ws.close(); conns.delete(shapeId) }
}

export function send(shapeId: string, msg: object) {
  const c = conns.get(shapeId)
  if (c && c.ws.readyState === 1) c.ws.send(JSON.stringify(msg))
}

export function attachImage(shapeId: string, img: HTMLImageElement | null) {
  const c = conns.get(shapeId)
  if (!c) return
  c.img = img
  if (img && c.last) img.src = c.last
}

export const viewportOf = (shapeId: string) => {
  const c = conns.get(shapeId)
  return { w: c?.vw || 1, h: c?.vh || 1 }
}

export function capture(shapeId: string, mode: 'view' | 'full' | 'image'): Promise<Captured> {
  const c = conns.get(shapeId)
  if (!c || c.ws.readyState !== 1) return Promise.reject(new Error('Browser is not connected'))
  const id = c.nextId++
  return new Promise((resolve, reject) => { c.pending.set(id, { resolve, reject }); c.ws.send(JSON.stringify({ t: 'capture', id, mode })) })
}

export function useBrowserState(shapeId: string): BState {
  return useSyncExternalStore(
    (cb) => {
      let set = listeners.get(shapeId)
      if (!set) listeners.set(shapeId, (set = new Set()))
      set.add(cb)
      return () => { set!.delete(cb) }
    },
    () => conns.get(shapeId)?.state ?? idle
  )
}
