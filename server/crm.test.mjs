import assert from 'node:assert'
import { startServer } from './server.mjs'
import { isCrmAdmin } from './crm.mjs'

const s = await startServer({ port: 0, mock: true, dbPath: ':memory:' })
await new Promise((r) => s.on('listening', r))
const base = `http://127.0.0.1:${s.address().port}`
s.publicUrl = base
const J = { 'content-type': 'application/json' }
const call = (method, path, { cookie, body } = {}) =>
  fetch(base + path, { method, redirect: 'manual', headers: { ...(body !== undefined ? J : {}), ...(cookie ? { cookie } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined })
const cookiesOf = (r) => Object.fromEntries(r.headers.getSetCookie().map((c) => c.split(';')[0].split('=')))

async function signIn(who) {
  const r1 = await call('GET', '/api/auth/login/mock')
  const authz = new URL(r1.headers.get('location'))
  const oauth = cookiesOf(r1).pf_oauth
  const r2 = await fetch(authz.toString() + `&login=${who}`, { redirect: 'manual' })
  const cb = new URL(r2.headers.get('location'))
  const r3 = await call('GET', cb.pathname + cb.search, { cookie: `pf_oauth=${oauth}` })
  const c = cookiesOf(r3)
  return { cookie: c.pf_session ? `pf_session=${c.pf_session}` : null }
}

assert.equal(isCrmAdmin({ email: 'a@x.com' }, { mock: true }), true)

const alice = await signIn('alice')
assert.ok(alice.cookie, 'signed in')
const me = await (await call('GET', '/api/me', { cookie: alice.cookie })).json()
assert.equal(me.crmAdmin, true)

assert.equal((await call('GET', '/api/crm/dashboard', { cookie: alice.cookie })).status, 200)
const dash = await (await call('GET', '/api/crm/dashboard', { cookie: alice.cookie })).json()
assert.equal(typeof dash.kpis.totalUsers, 'number')
assert.ok(Array.isArray(dash.accounts))

const lead = await (await call('POST', '/api/crm/leads', { cookie: alice.cookie, body: { email: 'lead@co.io', name: 'Lead', stage: 'lead' } })).json()
assert.equal(lead.lead.email, 'lead@co.io')

const patched = await (await call('PATCH', `/api/crm/leads/${lead.lead.id}`, { cookie: alice.cookie, body: { stage: 'trial' } })).json()
assert.equal(patched.lead.stage, 'trial')

await s.stop()
console.log('crm.test.mjs ok')