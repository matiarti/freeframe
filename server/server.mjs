import http from 'node:http'
import { pathToFileURL } from 'node:url'
import { WebSocketServer } from 'ws'
import { runTurn, resetChat, callAnthropic } from './chat.mjs'
import { mockModel } from './mock-model.mjs'
import { Session, sessions, closeBrowser } from './browser.mjs'

// This process can spend your API budget and drive a Chrome that is logged in to your accounts.
// So: listen on loopback only, and refuse any request that a web page on another origin could have caused.
const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/
const localOrigin = (o) => { try { return LOCAL.test(new URL(o).host) } catch { return false } }
export function allowed(req) {
  if (!LOCAL.test(req.headers.host || '')) return false // DNS rebinding
  const o = req.headers.origin
  return !o || localOrigin(o) // no Origin = not a browser page (curl etc.)
}

async function readJson(req, limit = 40_000_000) {
  let size = 0
  const chunks = []
  for await (const c of req) { size += c.length; if (size > limit) throw new Error('Request too large'); chunks.push(c) }
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')
}

export function startServer({ port = Number(process.env.PORT) || 8787, mock = process.env.MOCK === '1' } = {}) {
  const send = (res, code, obj) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)) }

  const server = http.createServer(async (req, res) => {
    if (!allowed(req)) return send(res, 403, { error: 'forbidden origin' })
    const url = new URL(req.url, 'http://x')
    try {
      if (req.method === 'GET' && url.pathname === '/api/health') return send(res, 200, { ok: true, mock, hasKey: !!process.env.ANTHROPIC_API_KEY, browsers: [...sessions.keys()] })

      if (req.method === 'POST' && url.pathname === '/api/chat/reset') {
        resetChat((await readJson(req)).chatId)
        return send(res, 200, { ok: true })
      }

      if (req.method === 'POST' && url.pathname === '/api/chat') {
        if (!/^application\/json/i.test(req.headers['content-type'] || '')) return send(res, 415, { error: 'application/json required' })
        const body = await readJson(req)
        res.writeHead(200, { 'content-type': 'application/x-ndjson', 'cache-control': 'no-cache', 'x-accel-buffering': 'no' })
        const emit = (e) => res.write(JSON.stringify(e) + '\n')
        if (!mock && !process.env.ANTHROPIC_API_KEY) { emit({ type: 'error', message: 'ANTHROPIC_API_KEY is not set. Put it in .env and restart, or run with MOCK=1.' }); return res.end() }
        await runTurn({
          ...body,
          emit,
          callModel: mock ? mockModel : callAnthropic,
          captureBrowser: async (key, mode) => {
            const s = sessions.get(key)
            if (!s) throw new Error(`No browser ${key} is open.`)
            return s.capture(mode)
          },
        })
        return res.end()
      }
      send(res, 404, { error: 'not found' })
    } catch (e) {
      if (!res.headersSent) send(res, 500, { error: String(e.message || e) })
      else res.end()
    }
  })

  // Live browser: one WebSocket per canvas browser shape.
  const wss = new WebSocketServer({ noServer: true, maxPayload: 8_000_000 })
  server.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url, 'http://x')
    if (url.pathname !== '/api/browser' || !allowed(req)) { socket.write('HTTP/1.1 403 Forbidden\r\n\r\n'); return socket.destroy() }
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, url))
  })
  wss.on('connection', async (ws, url) => {
    const key = url.searchParams.get('key') || 'b' + Date.now()
    const w = Number(url.searchParams.get('w')) || 1280
    const h = Number(url.searchParams.get('h')) || 720
    sessions.get(key)?.close()
    const session = new Session(key, (o) => ws.readyState === 1 && ws.send(JSON.stringify(o)), { w, h })
    session.bufferedAmount = () => ws.bufferedAmount
    ws.on('message', (data) => { try { session.handle(JSON.parse(data.toString())) } catch {} })
    ws.on('close', () => session.close())
    try { await session.start(url.searchParams.get('url') || '') }
    catch (e) { session.send({ t: 'fatal', message: e.message }); ws.close() }
  })

  server.listen(port, '127.0.0.1', () => console.log(`api on 127.0.0.1:${port} ${mock ? '(MOCK model)' : '(Anthropic)'}`))
  server.stop = async () => { wss.close(); server.close(); await closeBrowser() }
  return server
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const s = startServer()
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, async () => { await s.stop(); process.exit(0) })
}
