import assert from 'node:assert'
import http from 'node:http'
import { startServer } from './server.mjs'

const s = startServer({ port: 0, mock: true })
await new Promise((r) => s.on('listening', r))
const base = `http://127.0.0.1:${s.address().port}`
const post = (path, body, headers = {}) => fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) })

// chat streams NDJSON events
const r = await post('/api/chat', { chatId: 'srv', text: 'make a hero', frames: [], tokensCss: ':root{}' })
assert.equal(r.status, 200)
assert.match(r.headers.get('content-type'), /ndjson/)
const events = (await r.text()).trim().split('\n').map((l) => JSON.parse(l))
assert.ok(events.some((e) => e.type === 'op' && e.op.type === 'create'))
assert.equal(events.at(-1).type, 'done')

// raw request so Origin/Host really are what we say (fetch silently drops them)
const raw = (path, headers, body = '{"chatId":"o","text":"hi","frames":[]}') => new Promise((resolve, reject) => {
  const req = http.request({ host: '127.0.0.1', port: s.address().port, path, method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...headers } }, (res) => { res.resume(); res.on('end', () => resolve(res.statusCode)) })
  req.on('error', reject); req.end(body || undefined)
})
// foreign origins and rebinding hosts are refused; local pages are fine
assert.equal(await raw('/api/chat', { origin: 'https://evil.example' }), 403)
assert.equal(await raw('/api/chat', { origin: 'http://localhost:5173' }), 200)
assert.equal(await raw('/api/health', { host: 'evil.example' }, ''), 403)
// a "simple" cross-site request (text/plain) can't smuggle JSON in
assert.equal((await fetch(base + '/api/chat', { method: 'POST', headers: { 'content-type': 'text/plain' }, body: '{"text":"x"}' })).status, 415)
// websocket from a foreign origin is rejected
const { WebSocket } = await import('ws')
const bad = new WebSocket(base.replace('http', 'ws') + '/api/browser?key=x', { headers: { origin: 'https://evil.example' } })
const code = await new Promise((res) => { bad.on('unexpected-response', (_, resp) => res(resp.statusCode)); bad.on('error', () => {}) })
assert.equal(code, 403)
console.log('server tests passed')
await s.stop()
process.exit(0)
