import { api, keepaliveJsonPut } from './api'
import { brandStore } from './logos'
import { defaultTokens, tokenStore, type FoundationPersist } from './tokens'

let bootstrapped = false
let hasStored = false
/** When true, foundation load failed — do not seed defaults from project or autosave (would clobber server). */
let bootstrapFailed = false
let hydrating = false

export function resetUserFoundationSession() {
  bootstrapped = false
  hasStored = false
  bootstrapFailed = false
}

/** True after sign-in bootstrap: use project meta only when the user has no saved foundation yet. */
export function useProjectFoundationFallback() {
  return bootstrapped && !hasStored && !bootstrapFailed
}

export function userFoundationReady() {
  return bootstrapped && !bootstrapFailed
}

/** Load the signed-in user's foundation + logo (shared across all projects). */
export async function loadUserFoundation(): Promise<boolean> {
  hydrating = true
  bootstrapFailed = false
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
    bootstrapFailed = true
    hasStored = false
    return false
  } finally {
    hydrating = false
  }
}

const DELAY = 1200
let timer: ReturnType<typeof setTimeout> | undefined

export function scheduleUserFoundationSave() {
  if (hydrating || !bootstrapped || bootstrapFailed) return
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
  if (hydrating || !bootstrapped || bootstrapFailed) return
  await api('/api/settings/foundation', {
    method: 'PUT',
    body: { foundation: tokenStore.snapshot(), brand: brandStore.snapshot() },
  }).catch(() => {})
}

export function flushUserFoundationForUnload() {
  clearTimeout(timer)
  if (hydrating || !bootstrapped || bootstrapFailed) return
  keepaliveJsonPut('/api/settings/foundation', {
    foundation: tokenStore.snapshot(),
    brand: brandStore.snapshot(),
  })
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

/** After .fp import: apply bundled Foundation + logo to this account (prod stores them per user, not per project). */
export async function applyImportedUserFoundation(meta: {
  foundation?: unknown
  brand?: unknown
} | null | undefined) {
  if (!meta || typeof meta !== 'object') return
  hydrating = true
  try {
    if (meta.foundation != null) {
      try {
        tokenStore.replace(meta.foundation as Parameters<typeof tokenStore.replace>[0])
      } catch {
        tokenStore.replace(defaultTokens)
      }
    }
    if ('brand' in meta) {
      try {
        brandStore.hydrate((meta.brand as Parameters<typeof brandStore.hydrate>[0]) ?? null)
      } catch {
        brandStore.hydrate(null)
      }
    }
    bootstrapped = true
    bootstrapFailed = false
    hasStored = true
  } finally {
    hydrating = false
  }
  await api('/api/settings/foundation', {
    method: 'PUT',
    body: { foundation: tokenStore.snapshot(), brand: brandStore.snapshot() },
  })
}