export class ApiError extends Error {
  constructor(public status: number, message: string, public body?: any) { super(message) }
}

export const SIGNED_OUT = 'pf:signed-out'

const API_TIMEOUT_MS = 12_000

/** JSON fetch against our own server. A 401 anywhere means the session ended, so the app falls back to the login screen. */
export async function api<T = any>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const method = opts.method || 'GET'
  const hasBody = method !== 'GET' && method !== 'DELETE'
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), API_TIMEOUT_MS)
  let r: Response
  try {
    r = await fetch(path, {
      method,
      signal: ctrl.signal,
      headers: hasBody ? { 'content-type': 'application/json' } : undefined,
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
