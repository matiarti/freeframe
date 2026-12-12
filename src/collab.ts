import type { Editor, RecordsDiff } from 'tldraw'
import { recallShareToken } from './shareSession'

export type CollabPeer = {
  id: string
  name: string
  color: string
  x: number
  y: number
  pageId: string
}

type PeerListener = () => void

let ws: WebSocket | null = null
let selfId = ''
let projectId = ''
const peers = new Map<string, CollabPeer>()
const EMPTY_PEERS: CollabPeer[] = []
let peersSnapshot: readonly CollabPeer[] = EMPTY_PEERS
const listeners = new Set<PeerListener>()

function syncPeersSnapshot() {
  peersSnapshot = peers.size ? [...peers.values()] : EMPTY_PEERS
}
let editor: Editor | null = null
let offStore: (() => void) | undefined
let offTick: ReturnType<typeof setInterval> | undefined
let applyingRemote = false

function emit() {
  syncPeersSnapshot()
  listeners.forEach((l) => l())
}

function send(msg: object) {
  if (ws?.readyState === 1) ws.send(JSON.stringify(msg))
}

export function subscribePeers(l: PeerListener) {
  listeners.add(l)
  return () => { listeners.delete(l) }
}

export function getCollabPeers(): readonly CollabPeer[] {
  return peersSnapshot
}

export function getCollabPeersServerSnapshot(): readonly CollabPeer[] {
  return EMPTY_PEERS
}

export function getCollabSelfId() {
  return selfId
}

export function disconnectCollab() {
  offStore?.()
  offStore = undefined
  if (offTick) clearInterval(offTick)
  offTick = undefined
  ws?.close()
  ws = null
  selfId = ''
  projectId = ''
  peers.clear()
  syncPeersSnapshot()
  editor = null
  emit()
}

export function connectCollab(ed: Editor, pid: string) {
  disconnectCollab()
  editor = ed
  projectId = pid
  const share = recallShareToken(pid)
  const proto = location.protocol === 'https:' ? 'wss' : 'ws'
  const qs = new URLSearchParams({ project: pid })
  if (share) qs.set('share', share)
  ws = new WebSocket(`${proto}://${location.host}/api/collab?${qs}`)

  ws.onmessage = (e) => {
    let m: any
    try { m = JSON.parse(e.data) } catch { return }
    if (m.t === 'hello') {
      selfId = m.id
      peers.clear()
      for (const p of m.peers || []) {
        if (p.id === selfId) continue
        peers.set(p.id, p)
      }
      emit()
    } else if (m.t === 'join' && m.peer?.id && m.peer.id !== selfId) {
      peers.set(m.peer.id, m.peer)
      emit()
    } else if (m.t === 'leave' && m.id) {
      peers.delete(m.id)
      emit()
    } else if (m.t === 'cursor' && m.id && m.id !== selfId) {
      const cur = peers.get(m.id) || { id: m.id, name: 'Guest', color: '#888', x: 0, y: 0, pageId: '' }
      peers.set(m.id, { ...cur, x: m.x, y: m.y, pageId: m.pageId || '' })
      emit()
    } else if (m.t === 'patch' && m.id !== selfId && m.changes && editor) {
      applyingRemote = true
      try {
        editor.store.mergeRemoteChanges(() => {
          editor!.store.applyDiff(m.changes as RecordsDiff<any>)
        })
      } catch (err) {
        console.error('collab patch', err)
      } finally {
        applyingRemote = false
      }
    }
  }

  ws.onclose = () => emit()

  offStore = ed.store.listen(
    (entry) => {
      if (applyingRemote || entry.source !== 'user') return
      send({ t: 'patch', changes: entry.changes })
    },
    { source: 'user', scope: 'document' },
  )

  offTick = setInterval(() => {
    const pageId = ed.getCurrentPageId()
    const pt = ed.inputs.currentPagePoint
    send({ t: 'cursor', x: pt.x, y: pt.y, pageId })
  }, 50)
}