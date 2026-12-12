import crypto from 'node:crypto'
import { WebSocketServer } from 'ws'

const rooms = new Map()

function roomFor(projectId) {
  let r = rooms.get(projectId)
  if (!r) {
    r = new Map()
    rooms.set(projectId, r)
  }
  return r
}

function peerList(room) {
  return [...room.values()].map((p) => ({
    id: p.id,
    name: p.name,
    color: p.color,
    x: p.x,
    y: p.y,
    pageId: p.pageId,
  }))
}

function broadcast(room, exceptId, msg) {
  const data = JSON.stringify(msg)
  for (const [id, p] of room) {
    if (id === exceptId) continue
    if (p.ws.readyState === 1) p.ws.send(data)
  }
}

function colorFor(userId) {
  const h = crypto.createHash('sha256').update(userId).digest()
  const hue = (h[0] + h[1] * 256) % 360
  return `hsl(${hue} 78% 58%)`
}

export function createCollabWss() {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 4_000_000 })
  wss.on('connection', (ws, user, projectId) => {
    const id = crypto.randomBytes(8).toString('base64url')
    const name = (user.name || user.email || 'Guest').slice(0, 40)
    const peer = { id, ws, userId: user.id, name, color: colorFor(user.id), x: 0, y: 0, pageId: '' }
    const room = roomFor(projectId)
    room.set(id, peer)
    ws.send(JSON.stringify({ t: 'hello', id, peers: peerList(room) }))
    broadcast(room, id, { t: 'join', peer: { id, name: peer.name, color: peer.color, x: 0, y: 0, pageId: '' } })

    ws.on('message', (raw) => {
      let m
      try { m = JSON.parse(raw.toString()) } catch { return }
      if (m.t === 'cursor' && typeof m.x === 'number' && typeof m.y === 'number') {
        peer.x = m.x; peer.y = m.y; peer.pageId = String(m.pageId || '')
        broadcast(room, id, { t: 'cursor', id, x: peer.x, y: peer.y, pageId: peer.pageId })
      } else if (m.t === 'patch' && m.changes) {
        broadcast(room, id, { t: 'patch', id, changes: m.changes })
      }
    })

    ws.on('close', () => {
      room.delete(id)
      broadcast(room, null, { t: 'leave', id })
      if (!room.size) rooms.delete(projectId)
    })
  })
  return wss
}

/** Returns true when this upgrade was handled (collab or rejected). */
export async function tryCollabUpgrade({ req, socket, head, wss, db, auth, allowed, sameOrigin, UUID }) {
  const url = new URL(req.url, 'http://x')
  if (url.pathname !== '/api/collab') return false
  const reject = (line) => { socket.write(`HTTP/1.1 ${line}\r\n\r\n`); socket.destroy() }
  if (!allowed(req) || !sameOrigin(req)) { reject('403 Forbidden'); return true }
  const user = await auth.userFromRequest(req)
  if (!user) { reject('401 Unauthorized'); return true }
  const projectId = url.searchParams.get('project') || ''
  if (!UUID.test(projectId)) { reject('404 Not Found'); return true }
  const share = (url.searchParams.get('share') || req.headers['x-share-token'] || '').trim()
  const owns = await db.ownsProject(projectId, user.id)
  let ok = owns
  if (!ok && share) {
    const row = await db.getProjectShare(projectId)
    ok = row?.share_token && share === row.share_token
  }
  if (!ok) { reject('404 Not Found'); return true }
  wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, user, projectId))
  return true
}