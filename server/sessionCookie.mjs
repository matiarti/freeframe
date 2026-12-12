import crypto from 'node:crypto'

const PREFIX = 'v1.'
const TTL_MS = 30 * 24 * 3600 * 1000

function hmacKey(secret) {
  return crypto.createHash('sha256').update(String(secret || 'dev-insecure')).digest()
}

function sign(payload, secret) {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url')
  const sig = crypto.createHmac('sha256', hmacKey(secret)).update(body).digest('base64url')
  return PREFIX + body + '.' + sig
}

export function issueSessionCookie(user, secret = process.env.SECRETS_KEY) {
  const exp = Date.now() + TTL_MS
  const payload = {
    id: user.id,
    provider: user.provider,
    pid: user.provider_id ?? user.providerId ?? null,
    email: user.email ?? null,
    name: user.name ?? null,
    avatar: user.avatar ?? null,
    exp,
  }
  return sign(payload, secret)
}

export function userFromSessionCookie(token, secret = process.env.SECRETS_KEY) {
  if (!token?.startsWith(PREFIX)) return null
  const rest = token.slice(PREFIX.length)
  const dot = rest.lastIndexOf('.')
  if (dot < 1) return null
  const body = rest.slice(0, dot)
  const sig = rest.slice(dot + 1)
  const expect = crypto.createHmac('sha256', hmacKey(secret)).update(body).digest('base64url')
  try {
    if (sig.length !== expect.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expect))) return null
  } catch { return null }
  let payload
  try { payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) } catch { return null }
  if (!payload?.id || !payload?.provider || typeof payload.exp !== 'number' || payload.exp < Date.now()) return null
  return {
    id: payload.id,
    provider: payload.provider,
    email: payload.email,
    name: payload.name,
    avatar: payload.avatar,
    providerId: payload.pid,
  }
}

export function useSignedSessions() {
  return process.env.VERCEL === '1' || process.env.SIGNED_SESSIONS === '1'
}