// Integration test: serves a small logged-in "app", drives it with the real browser module, and checks the capture.
// Run with: CHROME_PATH=/path/to/chrome node server/capture.itest.mjs   (or have Google Chrome installed)
import http from 'node:http'
import assert from 'node:assert'
import { Session, closeBrowser } from './browser.mjs'

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==', 'base64')
const LOGO = '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><circle cx="20" cy="20" r="18" fill="#e11d48"/></svg>'
const APP = `<!doctype html><html><head><title>Acme Dashboard</title>
<link rel="stylesheet" href="/app.css"><style id="speedy"></style>
<style>.hero{background:linear-gradient(90deg,#4f46e5,#9333ea);color:#fff;padding:32px;border-radius:16px}</style></head>
<body><header class="top"><img src="/logo.svg" alt="Acme" width="40" height="40"><nav><a href="/app"><svg class="lucide lucide-house" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="20" height="20"><path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>Overview</a> <a href="/x"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/></svg>Reports</a></nav><img id="me" src="/photo.png" alt="Dana" width="64" height="64"></header>
<main><section class="hero"><h1>Welcome back, Dana</h1><p>Revenue is up 12% this week.</p><button class="cta">New report</button></section>
<div class="grid"><div class="card"><h3>Revenue</h3><p class="big">$48,210</p></div><div class="card"><h3>Users</h3><p class="big">1,204</p></div><div class="card"><h3>Churn</h3><p class="big">2.1%</p></div></div>
<p id="late" class="late">Styled via insertRule</p></main>
<script>
document.getElementById('speedy').sheet.insertRule('.late{color:rgb(5,150,105);font-weight:700;font-size:22px}',0);
const s=new CSSStyleSheet();s.replaceSync('.top nav a{color:rgb(220,38,38)}');document.adoptedStyleSheets=[s];
</script></body></html>`
const CSS = `*{box-sizing:border-box}body{margin:0;font-family:Georgia,serif;background:#f8fafc;color:#0f172a;background-image:url(/bg.png)}
.top{display:flex;align-items:center;gap:16px;padding:12px 24px;background:#fff;border-bottom:1px solid #e2e8f0}main{padding:24px}
.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:16px;margin-top:20px}.card{background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:16px;box-shadow:0 1px 3px rgba(0,0,0,.1)}
.big{font-size:28px;font-weight:700;margin:4px 0}.cta{background:#fff;color:#4f46e5;border:0;border-radius:999px;padding:10px 18px;font-weight:600}`

const server = http.createServer((req, res) => {
  const authed = /(^|;\s*)sid=ok/.test(req.headers.cookie || '')
  if (req.url === '/login' && req.method === 'POST') { res.writeHead(302, { 'set-cookie': 'sid=ok; Path=/', location: '/app' }); return res.end() }
  if (req.url === '/login') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end('<form method=post action=/login><input name=u placeholder=user><button>Log in</button></form>') }
  if (req.url === '/app.css') { res.writeHead(200, { 'content-type': 'text/css' }); return res.end(CSS) }
  if (req.url === '/logo.svg') { res.writeHead(200, { 'content-type': 'image/svg+xml' }); return res.end(LOGO) }
  if (req.url === '/photo.png') { if (!authed) { res.writeHead(401); return res.end() } res.writeHead(200, { 'content-type': 'image/png' }); return res.end(PNG) }
  if (req.url === '/bg.png') { res.writeHead(200, { 'content-type': 'image/png' }); return res.end(PNG) }
  if (req.url === '/app') { if (!authed) { res.writeHead(401); return res.end('Please log in') } res.writeHead(200, { 'content-type': 'text/html' }); return res.end(APP) }
  res.writeHead(404); res.end('nope')
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const base = `http://127.0.0.1:${server.address().port}`

const events = []
const s = new Session('b-test', (m) => events.push(m), { w: 1000, h: 640 })
try {
  await s.start(base + '/app')
  const unauth = await s.page.textContent('body')
  assert.match(unauth, /Please log in/, 'app is protected before login')

  await s.goto(base + '/login')
  await s.page.click('button')               // "log in" in the browser
  await s.page.waitForURL('**/app')
  const cap = await s.capture('view')

  assert.equal(cap.kind, 'html', 'faithful html capture (not the screenshot fallback)')
  // --- reusable assets: icons keep their real vectors (named, with family), the logged-in photo is fetched with the session cookie
  const icons = cap.assets.filter((a) => a.kind === 'svg')
  assert.equal(icons.length, 2, 'both icons found')
  const home = icons.find((a) => a.name === 'house')
  assert.ok(home && home.family === 'lucide' && /<path/.test(home.markup) && /width="1em"/.test(home.markup), 'named from its class, family detected, markup kept')
  assert.ok(icons.some((a) => a.name === 'Reports'), 'unlabelled icon is named after its link text')
  const photo = cap.assets.find((a) => a.kind === 'img' && a.name === 'Dana')
  assert.ok(photo && /^data:image\//.test(photo.uri), 'authenticated image downloaded as a data URI')
  assert.match(cap.digest, new RegExp(`<img data-a="${photo.id}"`))
  assert.match(cap.digest, new RegExp(`<svg data-a="${home.id}" data-name="house"`))
  assert.match(cap.digest, /^<!-- assets: \d+ images, 2 icons \(icon style: lucide/, 'digest starts with an asset summary')
  assert.ok(cap.assets.every((a) => JSON.stringify(a).length < 14_000), 'assets stay small')
  assert.match(cap.shot, /^data:image\/jpeg;base64,/, 'reference screenshot')
  assert.ok(cap.shot.length < 120_000, 'reference screenshot is small')
  assert.match(cap.theme.colorBg, /^#[0-9a-f]{6}$/); assert.match(cap.theme.colorPrimary, /^#[0-9a-f]{6}$/)
  assert.equal(cap.theme.radius, 12, 'radius is the one the page uses most')
  assert.match(cap.theme.fontBody, /Georgia/)
  console.log('theme', JSON.stringify(cap.theme))
  assert.match(cap.html, /Welcome back, Dana/, 'logged-in content captured')
  assert.ok(!/<script/i.test(cap.html), 'scripts stripped')
  assert.ok(/data:image\/svg\+xml;base64/.test(cap.html), 'logo inlined as data URI')
  assert.ok(/data:image\/png;base64/.test(cap.html), 'css background image inlined')
  assert.ok(!/href="\/app\.css"/.test(cap.html), 'stylesheet link replaced by inline <style>')
  assert.match(cap.html, /late\{color:\s*rgb\(5,\s*150,\s*105\)|\.late\s*\{[^}]*rgb\(5, 150, 105\)/, 'CSSOM-inserted rule captured')
  assert.match(cap.html, /top nav a\s*\{[^}]*rgb\(220, 38, 38\)/, 'adoptedStyleSheets rule captured')
  assert.ok((await s.page.$$('[data-pf-copy]')).length === 0, 'temporary style copies removed from the live page')

  assert.match(cap.digest, /Welcome back, Dana/, 'digest has the text')
  assert.ok(/linear-gradient/.test(cap.digest) && /#4f46e5/.test(cap.digest), 'digest keeps gradient with hex colors')
  assert.ok(/border-radius:/.test(cap.digest) && /box-shadow:/.test(cap.digest), 'digest keeps radius and shadow')
  assert.ok(/repeat\(3,/.test(cap.digest), 'grid columns compacted')
  assert.ok(!/<style|class=|<script/.test(cap.digest), 'digest has no stylesheets or classes')
  assert.equal((/<body style="([^"]*)"/.exec(cap.digest)[1].match(/(^|;)width:/g) || []).length, 1, 'no duplicate width on body')
  assert.ok(cap.digest.length < cap.html.length, `digest is smaller than the page (${cap.digest.length} vs ${cap.html.length})`)

  const full = await s.capture('image')
  assert.equal(full.kind, 'image', 'image mode returns a screenshot frame')
  assert.ok(events.some((e) => e.t === 'frame'), 'screencast frames were streamed')
  console.log(`capture tests passed  (html ${cap.html.length}B, digest ${cap.digest.length}B)`)
  console.log('\nDIGEST SAMPLE:\n' + cap.digest.slice(0, 900))
} finally {
  await s.close()
  await closeBrowser()
  server.close()
}
