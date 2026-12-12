import http from 'node:http'
import { pathToFileURL } from 'node:url'
import { WebSocketServer } from 'ws'
import { runTurn, resetChat, callAnthropic, chats, repairHistory, CHAT_TOOL_NAMES } from './chat.mjs'
import { mockModel } from './mock-model.mjs'
import { Session, sessions, closeBrowser } from './browser.mjs'
import { openDb, MAX_PROJECT_BYTES, tursoEnv } from './db.mjs'
import { createAuth, createMockIdp } from './auth.mjs'
import { createVault } from './vault.mjs'
import { isCrmAdmin, LEAD_STAGES, mapLeadRow } from './crm.mjs'
import { createCollabWss, tryCollabUpgrade } from './collab.mjs'
import { resolveProjectAccess, shareTokenFromRequest } from './share.mjs'
import crypto from 'node:crypto'

// This process can spend your API budget and drive a Chrome that is logged in to your accounts.
// So: listen on loopback only, refuse any request that a web page on another origin could have caused,
// and require a signed-in user for everything except the sign-in flow itself.
const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/
const localOrigin = (o) => { try { return LOCAL.test(new URL(o).host) } catch { return false } }

const urlish = (raw) => {
  if (!raw) return null
  const s = String(raw).trim()
  if (!s) return null
  try { return new URL(s.includes('://') ? s : `https://${s}`) } catch { return null }
}

function configuredUrls() {
  return [
    process.env.PUBLIC_URL,
    process.env.VERCEL_URL,
    process.env.VERCEL_BRANCH_URL,
    process.env.VERCEL_PROJECT_PRODUCTION_URL,
  ].map(urlish).filter(Boolean)
}

function deployedOrigins() {
  return configuredUrls().map((u) => u.origin)
}

function deployedHosts() {
  return new Set(configuredUrls().map((u) => u.host))
}

export function effectiveHost(req) {
  const xf = req.headers['x-forwarded-host']
  if (xf) return String(xf).split(',')[0].trim()
  return req.headers.host || ''
}

function hostAllowed(host) {
  if (LOCAL.test(host)) return true
  if (deployedHosts().has(host)) return true
  // Production/custom alias (e.g. funnypapers.vercel.app) often differs from VERCEL_URL on the deployment.
  if (process.env.VERCEL === '1' && host.endsWith('.vercel.app')) return true
  return false
}

export function allowed(req) {
  const host = effectiveHost(req)
  if (!hostAllowed(host)) return false
  const o = req.headers.origin
  if (!o) return true
  if (localOrigin(o)) return true
  try {
    const oh = new URL(o).host
    if (oh === host) return true
  } catch { /* bad origin */ }
  return deployedOrigins().includes(o)
}
/** Stricter, for anything that changes state: a page on another localhost port (another dev server) must not be able to act with our cookie. */
export function sameOrigin(req) {
  const o = req.headers.origin
  if (!o) return true
  const host = effectiveHost(req)
  if (LOCAL.test(host)) return o === `http://${host}` || o === `https://${host}`
  try {
    const oh = new URL(o).host
    if (oh === host) return true
  } catch { return false }
  return deployedOrigins().includes(o)
}

class HttpError extends Error { constructor(status, message) { super(message); this.status = status } }

async function readBody(req, limit = 40_000_000) {
  let size = 0
  const chunks = []
  for await (const c of req) { size += c.length; if (size > limit) throw new HttpError(413, 'Request too large'); chunks.push(c) }
  return Buffer.concat(chunks).toString('utf8')
}
const readJson = async (req, limit) => {
  const t = await readBody(req, limit)
  try { return JSON.parse(t || '{}') } catch { throw new HttpError(400, 'Invalid JSON') }
}
const readForm = async (req) => new URLSearchParams(await readBody(req, 100_000))

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const skey = (userId, projectId, key) => `${userId}:${projectId}:${key}`

const KEY_RE = /^sk-ant-[A-Za-z0-9_-]{20,300}$/
/** Asks Anthropic whether a key is valid without spending tokens (lists one model). */
async function verifyWithAnthropic(key) {
  let r
  try { r = await fetch('https://api.anthropic.com/v1/models?limit=1', { headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' }, signal: AbortSignal.timeout(8000) }) }
  catch { return { ok: false, unreachable: true } }
  return r.status === 401 || r.status === 403 ? { ok: false } : { ok: r.ok || r.status === 429 }
}

/** Production (Vercel) never uses a shared Anthropic key; users add their own in the app. */
export function requireUserKey() {
  return process.env.REQUIRE_USER_KEY === '1' || process.env.VERCEL === '1'
}

export async function startServer({ port = Number(process.env.PORT) || 8787, mock = process.env.MOCK === '1', dbPath = process.env.DATABASE_PATH || (process.env.VERCEL ? '/tmp/funnypapers/app.db' : 'data/app.db'), publicUrl, anthropic = null, verifyKey = verifyWithAnthropic, secret, listen = true } = {}) {
  const send = (res, code, obj) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(obj)) }
  const db = await openDb(dbPath)
  const vault = createVault({ dbPath, secret })
  const fakeModel = mock && !anthropic // the built-in mock model; a custom `anthropic` function (tests) behaves like the real API: it needs a key
  let server
  const getPublicUrl = () => server?.publicUrl || publicUrl || process.env.PUBLIC_URL || (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : 'http://localhost:5173')
  const getMockBase = () => {
    const addr = server?.address?.()
    return addr ? `http://127.0.0.1:${addr.port}` : getPublicUrl().replace(/\/$/, '')
  }
  const auth = createAuth({ db, mock, getPublicUrl, getMockBase })
  const mockIdp = mock ? createMockIdp({ getPublicUrl }) : null
  const requireOwn = requireUserKey
  /** The key this user's chats run on: their own first; the server's .env key only when allowed (local dev). */
  const keyFor = async (userId) => {
    const k = await db.getUserKey(userId)
    const own = k ? vault.decrypt(k.enc, userId) : null
    return own || (requireOwn() ? null : process.env.ANTHROPIC_API_KEY || null)
  }
  const running = new Set() // chat ids with a turn in flight: one at a time per project

  server = http.createServer(async (req, res) => {
    if (!allowed(req)) return send(res, 403, { error: 'forbidden origin' })
    const url = new URL(req.url, 'http://x')
    const path = url.pathname
    try {
      const mutating = req.method !== 'GET' && req.method !== 'HEAD'
      if (mutating && !path.startsWith('/api/mock-idp/')) {
        if (!sameOrigin(req)) return send(res, 403, { error: 'forbidden origin' })
        if (req.method !== 'DELETE' && !/^application\/json/i.test(req.headers['content-type'] || '')) return send(res, 415, { error: 'application/json required' })
      }

      // ---- public ----
      if (req.method === 'GET' && path === '/api/health') {
        const lk = (process.env.TLDRAW_LICENSE_KEY || process.env.VITE_TLDRAW_LICENSE_KEY || '').trim()
        const persistentDb = db.driver === 'libsql' || !!tursoEnv().url
        const onVercel = process.env.VERCEL === '1'
        const storageWarning =
          onVercel && !persistentDb
            ? 'Projects are not persisted on this deployment. Add TURSO_DATABASE_URL and TURSO_AUTH_TOKEN in Vercel → Settings → Environment Variables, then redeploy. Until then each server instance uses disposable /tmp storage.'
            : undefined
        return send(res, 200, {
          ok: true,
          mock,
          hasKey: !!process.env.ANTHROPIC_API_KEY && !requireOwn(),
          browsers: sessions.size,
          chatTools: CHAT_TOOL_NAMES,
          tldrawLicenseKey: lk || undefined,
          persistentDb,
          dbDriver: db.driver,
          storageWarning,
        })
      }
      if (mockIdp && path.startsWith('/api/mock-idp/')) return mockIdp(req, res, url, readForm)
      if (req.method === 'GET' && path === '/api/auth/providers') return send(res, 200, auth.providers())
      let m
      if (req.method === 'GET' && (m = /^\/api\/auth\/login\/(\w+)$/.exec(path))) return auth.login(req, res, m[1])
      if (req.method === 'GET' && (m = /^\/api\/auth\/callback\/(\w+)$/.exec(path))) return auth.callback(req, res, m[1], url)
      if (req.method === 'POST' && path === '/api/auth/logout') return await auth.logout(req, res)

      // ---- everything below needs a signed-in user ----
      const user = await auth.userFromRequest(req)
      if (!user) return send(res, 401, { error: 'sign in required' })
      if (req.method === 'GET' && path === '/api/me') return send(res, 200, { user, crmAdmin: isCrmAdmin(user, { mock }) })
      const crmDenied = () => send(res, 403, { error: 'CRM access denied. Set CRM_ADMIN_EMAILS in the server environment.' })
      if (path === '/api/crm/dashboard' && req.method === 'GET') {
        if (!isCrmAdmin(user, { mock })) return crmDenied()
        return send(res, 200, await db.getCrmDashboard())
      }
      if (path === '/api/crm/leads') {
        if (!isCrmAdmin(user, { mock })) return crmDenied()
        if (req.method === 'POST') {
          const b = await readJson(req, 50_000)
          const lead = await db.createLead(b)
          if (!lead) return send(res, 400, { error: 'Valid email required' })
          return send(res, 201, { lead: mapLeadRow(lead) })
        }
      }
      if ((m = /^\/api\/crm\/leads\/([^/]+)$/.exec(path))) {
        if (!isCrmAdmin(user, { mock })) return crmDenied()
        const leadId = m[1]
        if (!UUID.test(leadId)) return send(res, 404, { error: 'not found' })
        if (req.method === 'PATCH') {
          const b = await readJson(req, 50_000)
          if (b.stage != null && !LEAD_STAGES.includes(b.stage)) return send(res, 400, { error: 'Invalid stage' })
          const lead = await db.updateLead(leadId, b)
          if (!lead) return send(res, 404, { error: 'not found' })
          return send(res, 200, { lead: mapLeadRow(lead) })
        }
        if (req.method === 'DELETE') {
          return (await db.deleteLead(leadId)) ? send(res, 200, { ok: true }) : send(res, 404, { error: 'not found' })
        }
      }

      // each user can bring their own Anthropic API key: their chats then use (and bill) their own account. Never sent back.
      if (path === '/api/settings/key') {
        const status = async () => {
          const k = await db.getUserKey(user.id)
          return { hasKey: !!k, last4: k?.last4 || null, serverKey: !!process.env.ANTHROPIC_API_KEY && !requireOwn(), requireOwn: requireOwn(), mock: fakeModel }
        }
        if (req.method === 'GET') return send(res, 200, await status())
        if (req.method === 'PUT') {
          const key = String((await readJson(req, 10_000)).key || '').trim()
          if (!KEY_RE.test(key)) return send(res, 400, { error: 'That does not look like an Anthropic API key (it starts with sk-ant-).' })
          if (!fakeModel) {
            const v = await verifyKey(key)
            if (v.unreachable) return send(res, 502, { error: 'Could not reach Anthropic to check the key. Try again.' })
            if (!v.ok) return send(res, 400, { error: 'Anthropic rejected this key.' })
          }
          await db.setUserKey(user.id, vault.encrypt(key, user.id), key.slice(-4))
          return send(res, 200, await status())
        }
        if (req.method === 'DELETE') { await db.deleteUserKey(user.id); return send(res, 200, await status()) }
      }

      // foundation + logo: one per user, shared across projects (not lost when switching canvases)
      if (path === '/api/settings/foundation') {
        if (req.method === 'GET') {
          const row = await db.getUserFoundation(user.id)
          return send(res, 200, { foundation: row?.foundation ?? null, brand: row?.brand ?? null })
        }
        if (req.method === 'PUT') {
          const b = await readJson(req, 2_000_000)
          const foundation = b.foundation != null && typeof b.foundation === 'object' && !Array.isArray(b.foundation) ? b.foundation : null
          const brand = b.brand != null && typeof b.brand === 'object' && !Array.isArray(b.brand) ? b.brand : null
          if (!foundation && !brand) return send(res, 400, { error: 'foundation or brand required' })
          await db.setUserFoundation(user.id, { foundation, brand })
          return send(res, 200, { ok: true })
        }
      }

      // projects: every query is scoped to the user, so another user's id is indistinguishable from a missing one
      if (path === '/api/projects') {
        if (req.method === 'GET') {
          const list = await db.listProjects(user.id)
          return send(res, 200, { projects: list.map((p) => ({ id: p.id, name: p.name, updatedAt: p.updated_at })) })
        }
        if (req.method === 'POST') {
          const p = await db.createProject(user.id, (await readJson(req, 10_000)).name)
          return p ? send(res, 201, p) : send(res, 409, { error: 'Project limit reached. Delete one first.' })
        }
      }
      if ((m = /^\/api\/projects\/([^/]+)\/share$/.exec(path))) {
        const id = m[1]
        if (!UUID.test(id) || !(await db.ownsProject(id, user.id))) return send(res, 404, { error: 'not found' })
        if (req.method === 'GET') {
          const row = await db.getProjectShare(id)
          const token = row?.share_token || null
          return send(res, 200, { enabled: !!token, token })
        }
        if (req.method === 'POST') {
          const b = await readJson(req, 10_000)
          if (b.enabled === false) {
            await db.setProjectShare(id, user.id, null)
            return send(res, 200, { enabled: false, token: null })
          }
          let token = (await db.getProjectShare(id))?.share_token
          if (!token) token = crypto.randomBytes(18).toString('base64url')
          await db.setProjectShare(id, user.id, token)
          return send(res, 200, { enabled: true, token })
        }
      }

      if ((m = /^\/api\/share\/([^/]+)$/.exec(path))) {
        const token = m[1]
        if (req.method !== 'GET') return send(res, 405, { error: 'method not allowed' })
        const p = await db.getProjectByShareToken(token)
        if (!p) return send(res, 404, { error: 'not found' })
        const meta = p.meta && typeof p.meta === 'object' ? { ...p.meta, ui: undefined } : p.meta
        return send(res, 200, {
          id: p.id,
          name: p.name,
          rev: p.rev,
          canvas: p.canvas,
          meta,
          chat: null,
          role: 'collaborator',
          shareToken: token,
        })
      }

      if ((m = /^\/api\/projects\/([^/]+)$/.exec(path))) {
        const id = m[1]
        if (!UUID.test(id)) return send(res, 404, { error: 'not found' })
        const share = shareTokenFromRequest(req)
        const access = await resolveProjectAccess(db, id, user.id, share)
        if (req.method === 'GET') {
          if (!access) return send(res, 404, { error: 'not found' })
          if (access.role === 'owner') {
            const p = await db.getProject(id, user.id)
            if (!p) return send(res, 404, { error: 'not found' })
            return send(res, 200, { id: p.id, name: p.name, rev: p.rev, canvas: p.canvas, meta: p.meta, chat: p.chat ? { units: p.chat.units || 0 } : null, role: 'owner' })
          }
          const p = await db.getProjectByShareToken(share)
          if (!p || p.id !== id) return send(res, 404, { error: 'not found' })
          const meta = p.meta && typeof p.meta === 'object' ? { ...p.meta, ui: undefined } : p.meta
          return send(res, 200, { id: p.id, name: p.name, rev: p.rev, canvas: p.canvas, meta, chat: null, role: 'collaborator' })
        }
        if (req.method === 'PUT') {
          if (!access) return send(res, 404, { error: 'not found' })
          const b = await readJson(req, MAX_PROJECT_BYTES)
          if (!Number.isInteger(b.baseRev)) return send(res, 400, { error: 'baseRev required' })
          const r = access.role === 'owner'
            ? await db.saveProject(id, user.id, { name: b.name, canvas: b.canvas, meta: b.meta, baseRev: b.baseRev })
            : await db.saveProjectAsCollaborator(id, { name: b.name, canvas: b.canvas, meta: b.meta, baseRev: b.baseRev })
          if (r.status === 404) return send(res, 404, { error: 'not found' })
          return send(res, r.status, r.status === 200 ? { rev: r.rev } : { error: 'This project was changed in another tab or window.', rev: r.rev })
        }
        if (req.method === 'PATCH') {
          if (access?.role !== 'owner') return send(res, 404, { error: 'not found' })
          const name = String((await readJson(req, 10_000)).name || '').trim()
          return (await db.renameProject(id, user.id, name || 'Untitled')) ? send(res, 200, { ok: true }) : send(res, 404, { error: 'not found' })
        }
        if (req.method === 'DELETE') {
          if (access?.role !== 'owner') return send(res, 404, { error: 'not found' })
          if (!(await db.deleteProject(id, user.id))) return send(res, 404, { error: 'not found' })
          resetChat(id)
          for (const [k, s] of sessions) if (k.startsWith(`${user.id}:${id}:`)) s.close()
          return send(res, 200, { ok: true })
        }
      }

      // chat: the project id is the chat id, so history survives reloads and server restarts
      if (req.method === 'POST' && path === '/api/chat/reset') {
        const id = String((await readJson(req, 10_000)).chatId)
        if (!UUID.test(id) || !(await db.ownsProject(id, user.id))) return send(res, 404, { error: 'not found' })
        resetChat(id)
        await db.saveChat(id, user.id, null)
        return send(res, 200, { ok: true })
      }
      if (req.method === 'POST' && path === '/api/chat') {
        const body = await readJson(req)
        const id = String(body.chatId)
        if (!UUID.test(id) || !(await db.ownsProject(id, user.id))) return send(res, 404, { error: 'not found' })
        if (running.has(id)) return send(res, 409, { error: 'A reply is already in progress for this project.' })
        res.writeHead(200, { 'content-type': 'application/x-ndjson', 'cache-control': 'no-cache', 'x-accel-buffering': 'no' })
        const abort = new AbortController()
        req.on('close', () => abort.abort())
        const emit = (e) => {
          if (res.writableEnded) return
          res.write(JSON.stringify(e) + '\n')
        }
        const apiKey = fakeModel ? null : await keyFor(user.id)
        if (!fakeModel && !apiKey) {
          emit({ type: 'error', message: 'Add your Anthropic API key first: Account menu → API key. Your chats then run on your own account.' })
          emit({ type: 'done' })
          return res.end()
        }
        running.add(id)
        try {
          if (!chats.has(id)) {
            const saved = await db.getChat(id, user.id)
            if (saved) {
              repairHistory(saved.messages)
              chats.set(id, saved)
            }
          }
          await runTurn({
            ...body,
            emit,
            abortSignal: abort.signal,
            callModel: fakeModel ? (b) => mockModel(b) : (b, opts) => (anthropic || callAnthropic)(b, apiKey, opts),
            captureBrowser: async (key, mode) => {
              const s = sessions.get(skey(user.id, id, key))
              if (!s) throw new Error(`No browser ${key} is open.`)
              return s.capture(mode)
            },
          })
        } finally {
          running.delete(id)
          const c = chats.get(id)
          if (c) await db.saveChat(id, user.id, c)
        }
        return res.end()
      }
      send(res, 404, { error: 'not found' })
    } catch (e) {
      const status = e instanceof HttpError ? e.status : 500
      if (status === 500) console.error('[api]', e)
      if (!res.headersSent) send(res, status, { error: status === 500 ? 'Internal error' : e.message })
      else res.end()
    }
  })

  // Live browser: one WebSocket per canvas browser shape. Same rules as HTTP: local host, same origin, signed in, owns the project.
  const wss = new WebSocketServer({ noServer: true, maxPayload: 8_000_000 })
  const collabWss = createCollabWss()
  server.on('upgrade', (req, socket, head) => {
    void (async () => {
      const url = new URL(req.url, 'http://x')
      if (url.pathname === '/api/collab') {
        const handled = await tryCollabUpgrade({ req, socket, head, wss: collabWss, db, auth, allowed, sameOrigin, UUID })
        if (handled) return
      }
      const reject = (line) => { socket.write(`HTTP/1.1 ${line}\r\n\r\n`); socket.destroy() }
      if (url.pathname !== '/api/browser' || !allowed(req) || !sameOrigin(req)) return reject('403 Forbidden')
      const user = await auth.userFromRequest(req)
      if (!user) return reject('401 Unauthorized')
      const project = url.searchParams.get('project') || ''
      if (!UUID.test(project) || !(await db.ownsProject(project, user.id))) return reject('404 Not Found')
      wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, url, user, project))
    })().catch((e) => {
      console.error('[browser upgrade]', e)
      socket.destroy()
    })
  })
  wss.on('connection', async (ws, url, user, project) => {
    const key = skey(user.id, project, (url.searchParams.get('key') || 'b' + Date.now()).replace(/[^\w-]/g, '').slice(0, 20))
    const w = Math.min(2400, Number(url.searchParams.get('w')) || 1280)
    const h = Math.min(2400, Number(url.searchParams.get('h')) || 720)
    sessions.get(key)?.close()
    const session = new Session(key, (o) => ws.readyState === 1 && ws.send(JSON.stringify(o)), { w, h, userId: user.id })
    session.bufferedAmount = () => ws.bufferedAmount
    ws.on('message', (data) => { try { session.handle(JSON.parse(data.toString())) } catch {} })
    ws.on('close', () => session.close())
    try { await session.start(url.searchParams.get('url') || '') }
    catch (e) { session.send({ t: 'fatal', message: e.message }); ws.close() }
  })

  if (listen) {
    server.listen(port, '127.0.0.1', () => console.log(`api on 127.0.0.1:${server.address().port} ${mock ? '(MOCK model + mock sign-in)' : '(Anthropic)'}`))
  }
  server.db = db
  server.stop = async () => { wss.close(); collabWss.close(); server.close(); await closeBrowser(); await db.close() }
  return server
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const s = await startServer()
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, async () => { await s.stop(); process.exit(0) })
}
