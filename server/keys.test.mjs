// Bring-your-own-key: storage, isolation, and which key a chat runs on.
import assert from 'node:assert'
import { startServer } from './server.mjs'
import { createVault } from './vault.mjs'
import { mockModel } from './mock-model.mjs'

const KEY_A = 'sk-ant-api03-AAAAAAAAAAAAAAAAAAAAAAAAAAAAwxyz'
const KEY_B = 'sk-ant-api03-BBBBBBBBBBBBBBBBBBBBBBBBBBBBq7r2'
const used = []
const s = await startServer({
  port: 0, mock: true, dbPath: ':memory:', secret: 'test-secret',
  anthropic: async (body, key) => { used.push(key); return mockModel(body) },
  verifyKey: async (k) => (k.includes('REJECT') ? { ok: false } : k.includes('OFFLINE') ? { ok: false, unreachable: true } : { ok: true }),
})
await new Promise((r) => s.on('listening', r))
const base = `http://127.0.0.1:${s.address().port}`; s.publicUrl = base
const call = (method, path, { cookie, body } = {}) => fetch(base + path, { method, redirect: 'manual', headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...(cookie ? { cookie } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined })
const cookies = (r) => Object.fromEntries(r.headers.getSetCookie().map((c) => c.split(';')[0].split('=')))
async function signIn(who) {
  const r1 = await call('GET', '/api/auth/login/mock'); const oauth = cookies(r1).pf_oauth
  const r2 = await fetch(r1.headers.get('location') + `&login=${who}`, { redirect: 'manual' }); const cb = new URL(r2.headers.get('location'))
  const r3 = await call('GET', cb.pathname + cb.search, { cookie: `pf_oauth=${oauth}` })
  return `pf_session=${cookies(r3).pf_session}`
}
const alice = await signIn('alice'), bob = await signIn('bob')
const project = async (c) => (await (await call('POST', '/api/projects', { cookie: c, body: { name: 'p' } })).json()).id
const chat = async (c, id) => (await (await call('POST', '/api/chat', { cookie: c, body: { chatId: id, text: 'make a card', frames: [], tokensCss: ':root{}' } })).text()).trim().split('\n').map((l) => JSON.parse(l))
const run = async (c, id) => { used.length = 0; const ev = await chat(c, id); return { ev, keys: [...new Set(used)] } }
const pa = await project(alice), pb = await project(bob)

delete process.env.ANTHROPIC_API_KEY; delete process.env.REQUIRE_USER_KEY
// ---- no key anywhere: chat explains what to do, the model is never called
let ev = await chat(alice, pa)
assert.equal(ev[0].type, 'error'); assert.match(ev[0].message, /Account menu → API key/); assert.equal(used.length, 0)
let st = await (await call('GET', '/api/settings/key', { cookie: alice })).json()
assert.deepEqual(st, { hasKey: false, last4: null, serverKey: false, requireOwn: false, mock: false })

// ---- validation
for (const bad of ['', 'hello', 'sk-ant-short', 'sk-ant-api03-' + 'x'.repeat(400), 'sk-ant-api03-AAAAAAAAAAAAAAAAAAAA<script>']) assert.equal((await call('PUT', '/api/settings/key', { cookie: alice, body: { key: bad } })).status, 400, 'format: ' + bad.slice(0, 20))
assert.equal((await call('PUT', '/api/settings/key', { cookie: alice, body: { key: 'sk-ant-api03-REJECTREJECTREJECTREJECT' } })).status, 400, 'Anthropic says no')
assert.equal((await call('PUT', '/api/settings/key', { cookie: alice, body: { key: 'sk-ant-api03-OFFLINEOFFLINEOFFLINEOFF' } })).status, 502, 'cannot verify -> not saved')
assert.equal((await (await call('GET', '/api/settings/key', { cookie: alice })).json()).hasKey, false, 'nothing saved by failed attempts')
assert.equal((await call('PUT', '/api/settings/key', { body: { key: KEY_A } })).status, 401, 'needs sign in')

// ---- save: only the last 4 come back, the database holds ciphertext
const put = await call('PUT', '/api/settings/key', { cookie: alice, body: { key: `  ${KEY_A}  ` } })
assert.equal(put.status, 200)
const text = await put.text()
assert.ok(!text.includes('AAAAAAAA') && !text.includes('sk-ant'), 'response never contains the key')
assert.deepEqual(JSON.parse(text), { hasKey: true, last4: 'wxyz', serverKey: false, requireOwn: false, mock: false })
const row = s.db.raw.prepare('SELECT enc, last4 FROM user_keys').get()
assert.ok(!Buffer.from(row.enc).includes('AAAAAAAAAAAA') && !Buffer.from(row.enc).toString('latin1').includes('sk-ant'), 'encrypted at rest')
assert.equal(row.last4, 'wxyz')
assert.equal((await (await call('GET', '/api/settings/key', { cookie: bob })).json()).hasKey, false, "bob does not see alice's key")

// ---- the chat runs on the user's own key, each user on theirs
let r1 = await run(alice, pa); assert.equal(r1.ev.at(-1).type, 'done'); assert.deepEqual(r1.keys, [KEY_A])
assert.equal((await run(bob, pb)).ev[0].type, 'error', 'bob still has no key')
await call('PUT', '/api/settings/key', { cookie: bob, body: { key: KEY_B } })
assert.deepEqual((await run(bob, pb)).keys, [KEY_B])
assert.deepEqual((await run(alice, pa)).keys, [KEY_A])

// ---- replacing a key
await call('PUT', '/api/settings/key', { cookie: alice, body: { key: KEY_B } })
assert.equal((await (await call('GET', '/api/settings/key', { cookie: alice })).json()).last4, 'q7r2')
assert.deepEqual((await run(alice, pa)).keys, [KEY_B])

// ---- server .env key: fallback when allowed, ignored when REQUIRE_USER_KEY=1
await call('DELETE', '/api/settings/key', { cookie: bob }); await call('DELETE', '/api/settings/key', { cookie: alice })
process.env.ANTHROPIC_API_KEY = 'sk-ant-api03-SERVERSERVERSERVERSERVER'
assert.equal((await (await call('GET', '/api/settings/key', { cookie: bob })).json()).serverKey, true)
assert.deepEqual((await run(bob, pb)).keys, [process.env.ANTHROPIC_API_KEY], 'no personal key -> server key')
process.env.REQUIRE_USER_KEY = '1'
r1 = await run(bob, pb); assert.equal(r1.ev[0].type, 'error', 'bring-your-own-key enforced'); assert.deepEqual(r1.keys, [])
st = await (await call('GET', '/api/settings/key', { cookie: bob })).json(); assert.equal(st.serverKey, false); assert.equal(st.requireOwn, true)
delete process.env.ANTHROPIC_API_KEY; delete process.env.REQUIRE_USER_KEY
process.env.ANTHROPIC_API_KEY = 'sk-ant-api03-SERVERSERVERSERVERSERVER'
process.env.VERCEL = '1'
st = await (await call('GET', '/api/settings/key', { cookie: bob })).json()
assert.equal(st.serverKey, false, 'Vercel production never exposes a shared key')
assert.equal(st.requireOwn, true)
r1 = await run(bob, pb)
assert.equal(r1.ev[0].type, 'error', 'Vercel requires user key for chat')
delete process.env.ANTHROPIC_API_KEY
delete process.env.VERCEL

// ---- the vault binds a blob to its owner and to the secret
const v = createVault({ secret: 'one' })
const blob = v.encrypt('sk-ant-api03-secret', 'u1')
assert.equal(v.decrypt(blob, 'u1'), 'sk-ant-api03-secret')
assert.equal(v.decrypt(blob, 'u2'), null, 'another user cannot decrypt it')
assert.equal(createVault({ secret: 'two' }).decrypt(blob, 'u1'), null, 'different secret cannot decrypt it')
const bad = Buffer.from(blob); bad[40] ^= 1
assert.equal(v.decrypt(bad, 'u1'), null, 'tampering is detected')

// ---- origin rules apply
const r = await fetch(base + '/api/settings/key', { method: 'PUT', headers: { 'content-type': 'application/json', cookie: alice, origin: 'https://evil.example' }, body: JSON.stringify({ key: KEY_A }) })
assert.equal(r.status, 403)
console.log('key tests passed')
await s.stop(); process.exit(0)
