import { getActiveShareToken } from './shareSession'

export class ApiError extends Error {
  constructor(public status: number, message: string, public body?: any) { super(message) }
}

export const SIGNED_OUT = 'pf:signed-out'

/** Chrome caps keepalive request bodies (~64KB). Larger saves must use a normal fetch before unload. */
export const KEEPALIVE_BODY_MAX = 60_000

const API_TIMEOUT_MS = 12_000
const LONG_API_TIMEOUT_MS = 120_000

function timeoutFor(path: string, method: string) {
  if (method === 'GET' && /^\/api\/projects\/[^/]+$/.test(path)) return LONG_API_TIMEOUT_MS
  if (method === 'PUT' && /^\/api\/projects\/[^/]+$/.test(path)) return LONG_API_TIMEOUT_MS
  return API_TIMEOUT_MS
}

/** JSON fetch against our own server. A 401 anywhere means the session ended, so the app falls back to the login screen. */
export async function api<T = any>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const method = opts.method || 'GET'
  const hasBody = method !== 'GET' && method !== 'DELETE'
  const ctrl = new AbortController()
  const ms = timeoutFor(path, method)
  const timer = setTimeout(() => ctrl.abort(), ms)
  let r: Response
  try {
    r = await fetch(path, {
      method,
      signal: ctrl.signal,
      headers: {
        ...(hasBody ? { 'content-type': 'application/json' } : {}),
        ...(getActiveShareToken() ? { 'X-Share-Token': getActiveShareToken() } : {}),
      },
      body: hasBody ? JSON.stringify(opts.body ?? {}) : undefined,
    })
  } catch (e: any) {
    if (e?.name === 'AbortError') throw new ApiError(0, 'Request timed out. Is the API running on port 8787?')
    throw new ApiError(0, e?.message || 'Network error')
  } finally {
    clearTimeout(timer)
  }
  const text = await r.text()
  const json = /^application\/json/i.test(r.headers.get('content-type') || '')
  let body: any = null
  if (json || (text.startsWith('{') || text.startsWith('['))) {
    try { body = text ? JSON.parse(text) : null } catch { /* not json */ }
  }
  if (!r.ok) {
    if (r.status === 401 && path !== '/api/me' && !path.startsWith('/api/auth/')) window.dispatchEvent(new Event(SIGNED_OUT))
    throw new ApiError(r.status, body?.error || `Request failed (${r.status})`, body)
  }
  if (path.startsWith('/api') && body == null) {
    throw new ApiError(r.status, 'Expected JSON from the API. Check that Vite is proxying /api to the backend (npm run dev starts both).')
  }
  return body as T
}

/** Best-effort save during tab teardown; ignores response and errors. */
export function keepaliveJsonPut(path: string, body: unknown): boolean {
  const json = JSON.stringify(body ?? {})
  if (json.length > KEEPALIVE_BODY_MAX) return false
  try {
    void fetch(path, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: json,
      keepalive: true,
      credentials: 'same-origin',
    }).catch(() => {})
    return true
  } catch {
    return false
  }
}
