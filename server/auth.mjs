// OAuth 2.0 authorization-code login (Google, GitHub) with PKCE + state, then our own opaque session cookie.
// We keep only the profile we need; the provider's access token is used once and discarded.
import crypto from 'node:crypto'
import { issueSessionCookie, userFromSessionCookie, useSignedSessions } from './sessionCookie.mjs'

export const COOKIE = 'pf_session'
const OAUTH_COOKIE = 'pf_oauth'
const b64url = (b) => Buffer.from(b).toString('base64url')
const sha256 = (s) => crypto.createHash('sha256').update(s).digest()

export function parseCookies(header = '') {
  const out = {}
  for (const part of header.split(';')) {
    const i = part.indexOf('=')
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim())
  }
  return out
}

const cookie = (name, value, { maxAge, path = '/', secure }) =>
  `${name}=${encodeURIComponent(value)}; Path=${path}; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}${maxAge != null ? `; Max-Age=${maxAge}` : ''}`

const getJson = async (url, init) => {
  const r = await fetch(url, { ...init, signal: AbortSignal.timeout(10_000) })
  if (!r.ok) throw new Error(`${new URL(url).host} answered ${r.status}`)
  return r.json()
}

const PROVIDERS = {
  google: {
    label: 'Google',
    authorize: 'https://accounts.google.com/o/oauth2/v2/auth',
    token: 'https://oauth2.googleapis.com/token',
    scope: 'openid email profile',
    extra: { prompt: 'select_account' },
    async profile(accessToken) {
      const u = await getJson('https://openidconnect.googleapis.com/v1/userinfo', { headers: { authorization: `Bearer ${accessToken}` } })
      return { providerId: u.sub, email: u.email, emailVerified: u.email_verified === true, name: u.name, avatar: u.picture }
    },
  },
  github: {
    label: 'GitHub',
    authorize: 'https://github.com/login/oauth/authorize',
    token: 'https://github.com/login/oauth/access_token',
    scope: 'read:user user:email',
    extra: {},
    async profile(accessToken) {
      const headers = { authorization: `Bearer ${accessToken}`, accept: 'application/vnd.github+json', 'user-agent': 'funnypapers' }
      const u = await getJson('https://api.github.com/user', { headers })
      let email = null
      try {
        const list = await getJson('https://api.github.com/user/emails', { headers })
        email = list.find((e) => e.primary && e.verified)?.email ?? null // only a verified primary address counts
      } catch { /* scope not granted: sign in without an email */ }
      return { providerId: u.id, email, emailVerified: !!email, name: u.name || u.login, avatar: u.avatar_url }
    },
  },
}

/** ALLOWED_EMAILS="me@x.com,@mycompany.com" restricts who may sign in (a signed-in user can spend your API budget). Unset = anyone who can reach this server. */
export function emailAllowed(profile, list = process.env.ALLOWED_EMAILS) {
  const rules = String(list || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean)
  if (!rules.length) return true
  if (!profile.email || !profile.emailVerified) return false
  const e = profile.email.toLowerCase()
  return rules.some((r) => (r.startsWith('@') ? e.endsWith(r) : e === r))
}

export function createAuth({ db, mock, getPublicUrl, getMockBase }) {
  const secure = () => getPublicUrl().startsWith('https:')

  function config(id) {
    if (id === 'mock' && mock) {
      const base = getMockBase()
      return {
        label: 'Mock IdP (tests)', client: { id: 'mock', secret: 'mock' },
        authorize: `${base}/api/mock-idp/authorize`, token: `${base}/api/mock-idp/token`, scope: 'openid email', extra: {},
        profile: async (t) => { const u = await getJson(`${base}/api/mock-idp/userinfo`, { headers: { authorization: `Bearer ${t}` } }); return { providerId: u.sub, email: u.email, emailVerified: u.email_verified, name: u.name, avatar: u.picture } },
      }
    }
    const p = PROVIDERS[id]
    const cid = process.env[`${String(id).toUpperCase()}_CLIENT_ID`], sec = process.env[`${String(id).toUpperCase()}_CLIENT_SECRET`]
    return p && cid && sec ? { ...p, client: { id: cid, secret: sec } } : null
  }

  const redirectUri = (id) => `${getPublicUrl()}/api/auth/callback/${id}`
  const redirect = (res, to, headers = {}) => { res.writeHead(302, { location: to, 'cache-control': 'no-store', ...headers }); res.end() }

  return {
    providers() {
      const ids = [...Object.keys(PROVIDERS), ...(mock ? ['mock'] : [])]
      const configured = ids.filter((id) => config(id)).map((id) => ({ id, label: config(id).label }))
      return {
        providers: configured,
        callbacks: Object.keys(PROVIDERS).map((id) => ({ id, label: PROVIDERS[id].label, redirectUri: redirectUri(id), env: [`${id.toUpperCase()}_CLIENT_ID`, `${id.toUpperCase()}_CLIENT_SECRET`] })),
      }
    },

    async userFromRequest(req) {
      const raw = parseCookies(req.headers.cookie)[COOKIE]
      if (!raw) return null
      if (useSignedSessions()) {
        const u = userFromSessionCookie(raw)
        if (u) {
          return await db.upsertUser({
            provider: u.provider,
            providerId: u.providerId,
            email: u.email,
            name: u.name,
            avatar: u.avatar,
          })
        }
      }
      return await db.userForToken(raw)
    },

    login(req, res, id) {
      const cfg = config(id)
      if (!cfg) { res.writeHead(404, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ error: `${id} sign-in is not configured` })) }
      const state = b64url(crypto.randomBytes(16)), verifier = b64url(crypto.randomBytes(32))
      const u = new URL(cfg.authorize)
      u.search = new URLSearchParams({
        client_id: cfg.client.id, redirect_uri: redirectUri(id), response_type: 'code', scope: cfg.scope, state,
        code_challenge: b64url(sha256(verifier)), code_challenge_method: 'S256', ...cfg.extra,
      }).toString()
      redirect(res, u.toString(), { 'set-cookie': cookie(OAUTH_COOKIE, `${id}.${state}.${verifier}`, { maxAge: 600, path: '/', secure: secure() }) })
    },

    async callback(req, res, id, url) {
      const clear = cookie(OAUTH_COOKIE, '', { maxAge: 0, path: '/', secure: secure() })
      const fail = (code) => redirect(res, `/?auth_error=${code}`, { 'set-cookie': clear })
      try {
        const cfg = config(id)
        const [cid, cstate, verifier] = (parseCookies(req.headers.cookie)[OAUTH_COOKIE] || '').split('.')
        const state = url.searchParams.get('state') || '', code = url.searchParams.get('code')
        const okState = cstate && state.length === cstate.length && crypto.timingSafeEqual(Buffer.from(state), Buffer.from(cstate))
        if (!cfg || cid !== id || !okState || !verifier) return fail('state')
        if (url.searchParams.get('error') || !code) return fail('denied')

        const tok = await getJson(cfg.token, {
          method: 'POST',
          headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
          body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: redirectUri(id), client_id: cfg.client.id, client_secret: cfg.client.secret, code_verifier: verifier }).toString(),
        })
        if (!tok.access_token) return fail('token')
        const profile = await cfg.profile(tok.access_token)
        if (!profile.providerId) return fail('profile')
        if (!emailAllowed(profile)) return fail('not_allowed')

        const user = await db.upsertUser({ provider: id, ...profile })
        const token = useSignedSessions() ? issueSessionCookie(user) : await db.createSession(user.id)
        redirect(res, '/', { 'set-cookie': [clear, cookie(COOKIE, token, { maxAge: 30 * 24 * 3600, secure: secure() })] })
      } catch (e) {
        console.error('[auth] sign-in failed:', e.message)
        fail('failed')
      }
    },

    async logout(req, res) {
      const raw = parseCookies(req.headers.cookie)[COOKIE]
      if (raw && !raw.startsWith('v1.')) await db.deleteSession(raw)
      res.writeHead(200, { 'content-type': 'application/json', 'set-cookie': cookie(COOKIE, '', { maxAge: 0, secure: secure() }) })
      res.end('{"ok":true}')
    },
  }
}

/** A fake identity provider for tests and `dev:mock`. Only ever mounted when MOCK=1. */
export function createMockIdp({ getPublicUrl }) {
  const codes = new Map(), tokens = new Map()
  const USERS = {
    alice: { sub: 'u-alice', email: 'alice@example.test', email_verified: true, name: 'Alice Tester', picture: '' },
    bob: { sub: 'u-bob', email: 'bob@example.test', email_verified: true, name: 'Bob Tester', picture: '' },
    eve: { sub: 'u-eve', email: 'eve@evil.test', email_verified: false, name: 'Eve Unverified', picture: '' },
  }
  return async function handle(req, res, url, readForm) {
    if (url.pathname === '/api/mock-idp/authorize') {
      const redirect_uri = url.searchParams.get('redirect_uri') || '', state = url.searchParams.get('state') || ''
      if (!redirect_uri.startsWith(getPublicUrl() + '/api/auth/callback/')) { res.writeHead(400); return res.end('bad redirect_uri') }
      const who = url.searchParams.get('login')
      if (!who) {
        const q = (n) => { const u = new URL(url); u.searchParams.set('login', n); return u.pathname + u.search }
        res.writeHead(200, { 'content-type': 'text/html' })
        return res.end(`<!doctype html><meta charset=utf-8><title>Mock sign in</title><body style="font-family:system-ui;padding:40px"><h2>Mock identity provider</h2>${Object.keys(USERS).map((n) => `<p><a id="login-${n}" href="${q(n)}">Sign in as ${n}</a></p>`).join('')}`)
      }
      if (!USERS[who]) { res.writeHead(400); return res.end('unknown user') }
      const code = crypto.randomBytes(12).toString('hex')
      codes.set(code, { user: USERS[who], challenge: url.searchParams.get('code_challenge'), redirect_uri })
      res.writeHead(302, { location: `${redirect_uri}?code=${code}&state=${encodeURIComponent(state)}` }); return res.end()
    }
    if (url.pathname === '/api/mock-idp/token' && req.method === 'POST') {
      const f = await readForm(req)
      const c = codes.get(f.get('code')); codes.delete(f.get('code'))
      const verifierOk = c && b64url(sha256(f.get('code_verifier') || '')) === c.challenge // PKCE is really enforced here
      if (!c || !verifierOk || f.get('redirect_uri') !== c.redirect_uri) { res.writeHead(400, { 'content-type': 'application/json' }); return res.end('{"error":"invalid_grant"}') }
      const t = crypto.randomBytes(12).toString('hex'); tokens.set(t, c.user)
      res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ access_token: t, token_type: 'bearer' }))
    }
    if (url.pathname === '/api/mock-idp/userinfo') {
      const u = tokens.get((req.headers.authorization || '').replace(/^Bearer /, ''))
      if (!u) { res.writeHead(401); return res.end() }
      res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify(u))
    }
    res.writeHead(404); res.end()
  }
}
