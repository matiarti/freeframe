import assert from 'node:assert'
import http from 'node:http'
import { allowed, sameOrigin, startServer } from './server.mjs'
import { emailAllowed } from './auth.mjs'
import { chats } from './chat.mjs'

const s = await startServer({ port: 0, mock: true, dbPath: ':memory:' })
await new Promise((r) => s.on('listening', r))
const base = `http://127.0.0.1:${s.address().port}`
s.publicUrl = base
const J = { 'content-type': 'application/json' }
const call = (method, path, { cookie, body, headers } = {}) =>
  fetch(base + path, { method, redirect: 'manual', headers: { ...(body !== undefined ? J : {}), ...(cookie ? { cookie } : {}), ...headers }, body: body !== undefined ? JSON.stringify(body) : undefined })
const cookiesOf = (r) => Object.fromEntries(r.headers.getSetCookie().map((c) => c.split(';')[0].split('=')))

/** Runs the whole OAuth dance against the mock IdP. Returns { cookie, location, setCookie } of the final callback response. */
async function signIn(who) {
  const r1 = await call('GET', '/api/auth/login/mock')
  assert.equal(r1.status, 302)
  const authz = new URL(r1.headers.get('location'))
  const oauth = cookiesOf(r1).pf_oauth
  assert.ok(oauth, 'state/verifier cookie set')
  const r2 = await fetch(authz.toString() + `&login=${who}`, { redirect: 'manual' })
  const cb = new URL(r2.headers.get('location'))
  const r3 = await call('GET', cb.pathname + cb.search, { cookie: `pf_oauth=${oauth}` })
  const c = cookiesOf(r3)
  return { r1, authz, r3, cookie: c.pf_session ? `pf_session=${c.pf_session}` : null }
}

const health = await (await call('GET', '/api/health')).json()
assert.ok(Array.isArray(health.chatTools) && health.chatTools.includes('layout_frames'), 'health exposes current chat tools')

// ---- unauthenticated: everything but the sign-in flow is closed ----
for (const [m, p] of [['GET', '/api/me'], ['GET', '/api/projects'], ['POST', '/api/projects'], ['POST', '/api/chat'], ['POST', '/api/chat/reset']]) {
  assert.equal((await call(m, p, { body: m === 'POST' ? {} : undefined })).status, 401, `${m} ${p} needs sign in`)
}
const pv = await (await call('GET', '/api/auth/providers')).json()
assert.deepEqual(pv.providers.map((p) => p.id), ['mock'], 'only configured providers are offered (plus mock in MOCK mode)')
assert.equal(pv.callbacks.find((c) => c.id === 'github').redirectUri, `${base}/api/auth/callback/github`)
assert.equal((await call('GET', '/api/auth/login/github')).status, 404, 'unconfigured provider refuses')

// ---- OAuth: PKCE + state + cookie flags ----
const alice = await signIn('alice')
assert.equal(alice.authz.searchParams.get('code_challenge_method'), 'S256')
assert.ok(alice.authz.searchParams.get('code_challenge') && alice.authz.searchParams.get('state'))
assert.equal(alice.authz.searchParams.get('redirect_uri'), `${base}/api/auth/callback/mock`)
assert.equal(alice.r3.headers.get('location'), '/')
const flags = alice.r3.headers.getSetCookie().find((c) => c.startsWith('pf_session='))
assert.match(flags, /HttpOnly/); assert.match(flags, /SameSite=Lax/); assert.ok(!/Secure/.test(flags), 'http dev: no Secure flag')
assert.ok(alice.cookie)
const me = await (await call('GET', '/api/me', { cookie: alice.cookie })).json()
assert.equal(me.user.email, 'alice@example.test')
assert.ok(!JSON.stringify(me).includes('token'), 'no provider token exposed')
// the database stores only a hash of the session token
const rows = s.db.raw.prepare('SELECT token_hash FROM sessions').all()
assert.ok(rows.length && rows.every((r) => !alice.cookie.includes(r.token_hash)) && rows[0].token_hash.length === 64)

// state mismatch / missing state cookie / replayed code are rejected, no session issued
{
  const r1 = await call('GET', '/api/auth/login/mock')
  const oauth = cookiesOf(r1).pf_oauth
  const authz = new URL(r1.headers.get('location'))
  const idp = await fetch(authz + '&login=alice', { redirect: 'manual' })
  const cb = new URL(idp.headers.get('location'))
  const forged = new URL(cb); forged.searchParams.set('state', 'attacker-state')
  let r = await call('GET', forged.pathname + forged.search, { cookie: `pf_oauth=${oauth}` })
  assert.match(r.headers.get('location'), /auth_error=state/); assert.ok(!cookiesOf(r).pf_session)
  r = await call('GET', cb.pathname + cb.search) // no state cookie at all (login CSRF)
  assert.match(r.headers.get('location'), /auth_error=state/)
  r = await call('GET', cb.pathname + cb.search, { cookie: `pf_oauth=${oauth}` }) // legit once...
  assert.ok(cookiesOf(r).pf_session)
  r = await call('GET', cb.pathname + cb.search, { cookie: `pf_oauth=${oauth}` }) // ...but a code is single-use
  assert.match(r.headers.get('location'), /auth_error=failed/); assert.ok(!cookiesOf(r).pf_session)
}

// ---- allowlist ----
assert.ok(emailAllowed({ email: 'a@x.com', emailVerified: true }, ''))
assert.ok(emailAllowed({ email: 'A@X.com', emailVerified: true }, 'a@x.com'))
assert.ok(emailAllowed({ email: 'z@corp.io', emailVerified: true }, '@corp.io, other@x.com'))
assert.ok(!emailAllowed({ email: 'z@corp.io', emailVerified: false }, '@corp.io'), 'unverified email never matches')
assert.ok(!emailAllowed({ email: null, emailVerified: false }, 'a@x.com'))
assert.ok(!emailAllowed({ email: 'a@x.com.evil.io', emailVerified: true }, '@x.com'))
process.env.ALLOWED_EMAILS = 'alice@example.test'
assert.ok((await signIn('alice')).cookie, 'allowed user signs in')
const denied = await signIn('bob'); assert.ok(!denied.cookie); assert.match(denied.r3.headers.get('location'), /auth_error=not_allowed/)
assert.ok(!(await signIn('eve')).cookie)
delete process.env.ALLOWED_EMAILS
const bob = await signIn('bob'); assert.ok(bob.cookie, 'no allowlist: anyone who reaches the server may sign in')

// ---- projects: CRUD, rev conflicts, isolation ----
const mk = await call('POST', '/api/projects', { cookie: alice.cookie, body: { name: 'First' } })
assert.equal(mk.status, 201)
const P = await mk.json()
assert.equal((await call('GET', '/api/projects', { cookie: alice.cookie }).then((r) => r.json())).projects.length, 1)
const canvas = { document: { big: 'x'.repeat(200_000) } }
let put = await call('PUT', `/api/projects/${P.id}`, { cookie: alice.cookie, body: { canvas, meta: { foundation: { radius: 9 }, ui: { messages: [] } }, baseRev: 0 } })
assert.deepEqual(await put.json(), { rev: 1 })
put = await call('PUT', `/api/projects/${P.id}`, { cookie: alice.cookie, body: { canvas: {}, meta: {}, baseRev: 0 } }) // stale tab
assert.equal(put.status, 409); assert.equal((await put.json()).rev, 1)
const got = await (await call('GET', `/api/projects/${P.id}`, { cookie: alice.cookie })).json()
assert.equal(got.canvas.document.big.length, 200_000); assert.equal(got.meta.foundation.radius, 9); assert.equal(got.rev, 1)
assert.ok(s.db.raw.prepare('SELECT length(canvas) AS n FROM projects').get().n < 5_000, 'stored compressed')
assert.equal((await call('PATCH', `/api/projects/${P.id}`, { cookie: alice.cookie, body: { name: 'Renamed' } })).status, 200)
assert.equal((await call('PUT', `/api/projects/${P.id}`, { cookie: alice.cookie, body: { canvas, meta: {} } })).status, 400, 'baseRev required')
// bob sees nothing of alice's
assert.deepEqual((await (await call('GET', '/api/projects', { cookie: bob.cookie })).json()).projects, [])
for (const [m, body] of [['GET'], ['PUT', { canvas: {}, meta: {}, baseRev: 1 }], ['PATCH', { name: 'x' }], ['DELETE']]) {
  assert.equal((await call(m, `/api/projects/${P.id}`, { cookie: bob.cookie, body })).status, 404, `bob cannot ${m} alice's project`)
}
assert.equal((await call('GET', '/api/projects/not-a-uuid', { cookie: alice.cookie })).status, 404)
assert.equal((await call('GET', `/api/projects/${P.id}`, { cookie: alice.cookie }).then((r) => r.json())).name, 'Renamed', 'bob changed nothing')

// ---- public share link + collaborator access ----
let share = await (await call('POST', `/api/projects/${P.id}/share`, { cookie: alice.cookie, body: { enabled: true } })).json()
assert.ok(share.enabled && share.token)
const viaShare = await (await call('GET', `/api/share/${share.token}`, { cookie: bob.cookie })).json()
assert.equal(viaShare.id, P.id)
assert.equal(viaShare.role, 'collaborator')
assert.ok(!viaShare.meta?.ui, 'collaborator does not get owner chat UI')
const bobGet = await call('GET', `/api/projects/${P.id}`, { cookie: bob.cookie, headers: { 'X-Share-Token': share.token } })
assert.equal(bobGet.status, 200)
assert.equal((await bobGet.json()).role, 'collaborator')
assert.equal((await call('PUT', `/api/projects/${P.id}`, {
  cookie: bob.cookie,
  headers: { 'X-Share-Token': share.token },
  body: { canvas: { shared: true }, meta: {}, baseRev: 1 },
})).status, 200)
assert.deepEqual((await (await call('GET', `/api/projects/${P.id}`, { cookie: alice.cookie })).json()).canvas, { shared: true })
assert.equal((await call('DELETE', `/api/projects/${P.id}`, { cookie: bob.cookie, headers: { 'X-Share-Token': share.token } })).status, 404)
share = await (await call('POST', `/api/projects/${P.id}/share`, { cookie: alice.cookie, body: { enabled: false } })).json()
assert.equal(share.enabled, false)
assert.equal((await call('GET', `/api/projects/${P.id}`, { cookie: bob.cookie, headers: { 'X-Share-Token': share.token } })).status, 404)

// ---- chat: streams, is owner-only, and survives a server restart ----
const chatCall = (cookie, id, text) => call('POST', '/api/chat', { cookie, body: { chatId: id, text, frames: [], tokensCss: ':root{}' } })
let r = await chatCall(alice.cookie, P.id, 'make a hero')
assert.equal(r.status, 200); assert.match(r.headers.get('content-type'), /ndjson/)
let ev = (await r.text()).trim().split('\n').map((l) => JSON.parse(l))
assert.ok(ev.some((e) => e.type === 'op' && e.op.type === 'create')); assert.equal(ev.at(-1).type, 'done')
const total1 = ev.find((e) => e.type === 'usage').total.units
assert.equal((await chatCall(bob.cookie, P.id, 'hi')).status, 404, "bob cannot talk into alice's project")
assert.equal((await chatCall(alice.cookie, 'nope', 'hi')).status, 404)
chats.delete(P.id) // simulate a restart: memory is gone, the database is not
ev = (await (await chatCall(alice.cookie, P.id, 'make another hero')).text()).trim().split('\n').map((l) => JSON.parse(l))
assert.ok(ev.find((e) => e.type === 'usage').total.units > total1, 'budget/usage resumed from the saved conversation')
assert.equal((await call('GET', `/api/projects/${P.id}`, { cookie: alice.cookie }).then((r) => r.json())).chat.units > 0, true)
assert.ok((await s.db.getChat(P.id, me.user.id)).messages.length >= 4, 'conversation persisted')
assert.equal((await call('POST', '/api/chat/reset', { cookie: bob.cookie, body: { chatId: P.id } })).status, 404)
assert.equal((await call('POST', '/api/chat/reset', { cookie: alice.cookie, body: { chatId: P.id } })).status, 200)
assert.equal(await s.db.getChat(P.id, me.user.id), null)

// ---- CSRF / origin rules (raw requests so Origin/Host are what we say) ----
const raw = (method, path, headers, body) => new Promise((resolve, reject) => {
  const req = http.request({ host: '127.0.0.1', port: s.address().port, path, method, headers }, (res) => { res.resume(); res.on('end', () => resolve(res.statusCode)) })
  req.on('error', reject); req.end(body)
})
const auth = { cookie: alice.cookie }
assert.equal(await raw('POST', '/api/projects', { ...J, ...auth, origin: 'https://evil.example' }, '{}'), 403)
assert.equal(await raw('POST', '/api/projects', { ...J, ...auth, origin: 'http://localhost:3000' }, '{}'), 403, 'another localhost port is not our origin')
assert.equal(await raw('POST', '/api/projects', { ...J, ...auth, origin: base }, '{}'), 201, 'same origin is fine')
assert.equal(await raw('DELETE', `/api/projects/${P.id}`, { ...auth, origin: 'http://localhost:3000' }), 403)
assert.equal(await raw('GET', '/api/health', { host: 'evil.example' }), 403, 'DNS rebinding')
assert.equal(await raw('GET', '/api/projects', { ...auth, origin: 'https://evil.example' }), 403)
assert.equal((await fetch(base + '/api/projects', { method: 'POST', headers: { 'content-type': 'text/plain', cookie: alice.cookie }, body: '{}' })).status, 415)
assert.equal((await call('POST', '/api/projects', { cookie: alice.cookie, body: 'x' }).catch(() => ({ status: 0 }))).status === 201, true) // string body is valid JSON, name coerced

// ---- websocket: same gate, no Chrome needed to prove it ----
const { WebSocket } = await import('ws')
const wsStatus = (path, headers = {}) => new Promise((res) => {
  const w = new WebSocket(base.replace('http', 'ws') + path, { headers })
  w.on('unexpected-response', (_, resp) => res(resp.statusCode)); w.on('error', () => {}); w.on('open', () => { w.close(); res('open') })
})
assert.equal(await wsStatus(`/api/browser?key=b1&project=${P.id}`), 401, 'no cookie')
assert.equal(await wsStatus(`/api/browser?key=b1&project=${P.id}`, { cookie: alice.cookie, origin: 'https://evil.example' }), 403)
assert.equal(await wsStatus(`/api/browser?key=b1&project=${P.id}`, { cookie: bob.cookie }), 404, "not bob's project")
assert.equal(await wsStatus('/api/browser?key=b1', { cookie: alice.cookie }), 404, 'project required')

// ---- per-user foundation (shared across projects) ----
assert.equal((await call('GET', '/api/settings/foundation')).status, 401)
const f0 = await (await call('GET', '/api/settings/foundation', { cookie: alice.cookie })).json()
assert.equal(f0.foundation, null)
assert.equal(f0.brand, null)
const putF = await call('PUT', '/api/settings/foundation', {
  cookie: alice.cookie,
  body: { foundation: { appearance: 'light', palettes: { light: { colorBg: '#fff' }, dark: { colorBg: '#000' } } }, brand: null },
})
assert.equal(putF.status, 200)
const f1 = await (await call('GET', '/api/settings/foundation', { cookie: alice.cookie })).json()
assert.equal(f1.foundation.appearance, 'light')
assert.equal((await call('GET', '/api/settings/foundation', { cookie: bob.cookie })).json().foundation, null, 'per user')

// ---- delete + logout ----
assert.equal((await call('DELETE', `/api/projects/${P.id}`, { cookie: alice.cookie })).status, 200)
assert.equal((await call('GET', `/api/projects/${P.id}`, { cookie: alice.cookie })).status, 404)
const lo = await call('POST', '/api/auth/logout', { cookie: alice.cookie, body: {} })
assert.match(lo.headers.getSetCookie().join(), /pf_session=; .*Max-Age=0/)
assert.equal((await call('GET', '/api/me', { cookie: alice.cookie })).status, 401, 'session is dead server-side')

// ---- Vercel: signed session cookie (no shared SQLite between lambdas) ----
{
  const prev = { VERCEL: process.env.VERCEL, SECRETS_KEY: process.env.SECRETS_KEY }
  process.env.VERCEL = '1'
  process.env.SECRETS_KEY = 'unit-test-signing-key'
  const { cookie } = await signIn('alice')
  assert.match(cookie || '', /^pf_session=v1\./, 'signed session cookie on Vercel')
  const me = await (await call('GET', '/api/me', { cookie })).json()
  assert.equal(me.user?.name, 'Alice Tester', '/api/me trusts signed cookie')
  Object.assign(process.env, prev)
  if (!prev.VERCEL) delete process.env.VERCEL
  if (!prev.SECRETS_KEY) delete process.env.SECRETS_KEY
}

// ---- Vercel: production alias vs deployment hostname ----
{
  const prev = { VERCEL: process.env.VERCEL, PUBLIC_URL: process.env.PUBLIC_URL, VERCEL_URL: process.env.VERCEL_URL }
  process.env.VERCEL = '1'
  delete process.env.PUBLIC_URL
  process.env.VERCEL_URL = 'freeframe-git-main-example.vercel.app'
  const alias = { headers: { host: 'funnypapers.vercel.app' } }
  assert.ok(allowed(alias), 'GET without Origin on *.vercel.app')
  const page = { headers: { host: 'funnypapers.vercel.app', origin: 'https://funnypapers.vercel.app' } }
  assert.ok(allowed(page) && sameOrigin(page), 'browser same host')
  const csrf = { headers: { host: 'funnypapers.vercel.app', origin: 'https://other-project.vercel.app' } }
  assert.ok(!sameOrigin(csrf), 'other vercel app cannot POST as user')
  Object.assign(process.env, prev)
}

console.log('server tests passed')
await s.stop()
process.exit(0)
