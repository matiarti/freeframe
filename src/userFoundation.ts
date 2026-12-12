import { api } from './api'
import { brandStore } from './logos'
import { defaultTokens, tokenStore, type FoundationPersist } from './tokens'

let bootstrapped = false
let hasStored = false
let hydrating = false

export function resetUserFoundationSession() {
  bootstrapped = false
  hasStored = false
}

/** True after sign-in bootstrap: use project meta only when the user has no saved foundation yet. */
export function useProjectFoundationFallback() {
  return bootstrapped && !hasStored
}

/** Load the signed-in user's foundation + logo (shared across all projects). */
export async function loadUserFoundation(): Promise<boolean> {
  hydrating = true
  try {
    const r = await api<{ foundation: FoundationPersist | null; brand: Parameters<typeof brandStore.hydrate>[0] }>(
      '/api/settings/foundation',
    )
    if (r.foundation) tokenStore.replace(r.foundation)
    if (r.brand) brandStore.hydrate(r.brand)
    hasStored = !!(r.foundation || r.brand)
    bootstrapped = true
    return hasStored
  } catch {
    bootstrapped = true
    hasStored = false
    return false
  } finally {
    hydrating = false
  }
}

const DELAY = 1200
let timer: ReturnType<typeof setTimeout> | undefined

export function scheduleUserFoundationSave() {
  if (hydrating) return
  clearTimeout(timer)
  timer = setTimeout(() => {
    void api('/api/settings/foundation', {
      method: 'PUT',
      body: { foundation: tokenStore.snapshot(), brand: brandStore.snapshot() },
    }).catch(() => {})
  }, DELAY)
}

export async function flushUserFoundation() {
  clearTimeout(timer)
  if (hydrating) return
  await api('/api/settings/foundation', {
    method: 'PUT',
    body: { foundation: tokenStore.snapshot(), brand: brandStore.snapshot() },
  }).catch(() => {})
}

export function seedFoundationFromProject(meta: { foundation?: unknown; brand?: unknown } | null | undefined) {
  if (!useProjectFoundationFallback()) return
  try {
    tokenStore.replace((meta?.foundation as typeof defaultTokens) ?? defaultTokens)
  } catch {
    tokenStore.replace(defaultTokens)
  }
  try {
    brandStore.hydrate((meta?.brand as Parameters<typeof brandStore.hydrate>[0]) ?? null)
  } catch {
    brandStore.hydrate(null)
  }
  scheduleUserFoundationSave()
}