const key = (projectId: string) => `pf:share:${projectId}`

let active = ''

export function setActiveShareToken(token: string) {
  active = token
}

export function getActiveShareToken() {
  return active
}

export function rememberShareToken(projectId: string, token: string) {
  active = token
  try { sessionStorage.setItem(key(projectId), token) } catch { /* private mode */ }
}

export function recallShareToken(projectId: string) {
  if (active) return active
  try {
    const t = sessionStorage.getItem(key(projectId)) || ''
    if (t) active = t
    return t
  } catch {
    return ''
  }
}

export function clearShareToken(projectId?: string) {
  active = ''
  if (!projectId) return
  try { sessionStorage.removeItem(key(projectId)) } catch { /* ignore */ }
}

export function shareLinkFor(token: string) {
  const base = `${location.origin}${location.pathname}`
  return `${base}#/s/${token}`
}