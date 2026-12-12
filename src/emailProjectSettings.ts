import { useSyncExternalStore } from 'react'

export type FrameEmailMeta = {
  subject?: string
  preheader?: string
  templateId?: string
  templateSavedAt?: number
}

export type EmailProjectSettings = {
  logoUrl?: string
  glossary?: Record<string, string>
  frameMeta?: Record<string, FrameEmailMeta>
}

let state: EmailProjectSettings = {}
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

export const emailProjectSettings = {
  get: () => state,
  subscribe(l: () => void) {
    listeners.add(l)
    return () => listeners.delete(l)
  },
  hydrate(saved: EmailProjectSettings | undefined | null) {
    state = saved && typeof saved === 'object' ? { ...saved, glossary: { ...(saved.glossary || {}) }, frameMeta: { ...(saved.frameMeta || {}) } } : {}
    emit()
  },
  snapshot: (): EmailProjectSettings => ({
    ...(state.logoUrl ? { logoUrl: state.logoUrl } : {}),
    ...(Object.keys(state.glossary || {}).length ? { glossary: { ...state.glossary } } : {}),
    ...(Object.keys(state.frameMeta || {}).length ? { frameMeta: { ...state.frameMeta } } : {}),
  }),
  patch(p: Partial<EmailProjectSettings>) {
    state = { ...state, ...p }
    emit()
  },
  setFrameMeta(fid: string, meta: FrameEmailMeta) {
    state = { ...state, frameMeta: { ...(state.frameMeta || {}), [fid]: { ...(state.frameMeta?.[fid] || {}), ...meta } } }
    emit()
  },
  frameMeta(fid: string): FrameEmailMeta {
    return state.frameMeta?.[fid] || {}
  },
}

export const useEmailProjectSettings = () => useSyncExternalStore(emailProjectSettings.subscribe, emailProjectSettings.get)