import { useSyncExternalStore } from 'react'

// Images and icons found in captured pages. The AI only ever sees their ids; frames reference them as
// {{a:ID}} (tiny image, a data URI) and {{svg:ID}} (the real inline icon), and this store swaps the real data in at render time.
export type Asset =
  | { id: string; kind: 'img'; uri: string; w: number; h: number; name: string }
  | { id: string; kind: 'svg'; markup: string; w: number; h: number; name: string; family: string }

const MAX = 600
const IMG_URI = /^data:image\/(?:png|jpe?g|webp|gif|svg\+xml);base64,[A-Za-z0-9+/=]+$/
const ID = /^[a-z0-9]{3,8}$/
const BLANK = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'

let items = new Map<string, Asset>()
let version = 0
const listeners = new Set<() => void>()
const emit = () => { version++; listeners.forEach((l) => l()) }

/** Server data is checked again here: only known-safe shapes get in. */
function clean(a: any): Asset | null {
  if (!a || typeof a.id !== 'string' || !ID.test(a.id)) return null
  const base = { id: a.id, w: Math.max(0, Math.min(5000, +a.w || 0)), h: Math.max(0, Math.min(5000, +a.h || 0)), name: String(a.name || '').slice(0, 24) }
  if (a.kind === 'img' && typeof a.uri === 'string' && IMG_URI.test(a.uri)) return { ...base, kind: 'img', uri: a.uri }
  if (a.kind === 'svg' && typeof a.markup === 'string' && a.markup.startsWith('<svg') && a.markup.length < 14000 && !/<script|<foreignObject|\son\w+\s*=|javascript:/i.test(a.markup))
    return { ...base, kind: 'svg', markup: a.markup, family: String(a.family || '').slice(0, 24) }
  return null
}

export const assetStore = {
  add(list: unknown) {
    if (!Array.isArray(list)) return
    let changed = false
    for (const raw of list) {
      const a = clean(raw)
      if (!a || items.has(a.id)) continue
      items.set(a.id, a); changed = true
    }
    while (items.size > MAX) items.delete(items.keys().next().value as string) // oldest first
    if (changed) emit()
  },
  snapshot: () => [...items.values()],
  hydrate(list: unknown) { items = new Map(); this.add(list); emit() },
  subscribe(l: () => void) { listeners.add(l); return () => { listeners.delete(l) } },
  version: () => version,
}

export const useAssetVersion = () => useSyncExternalStore(assetStore.subscribe, assetStore.version)

/** Swap {{a:ID}} / {{svg:ID}} placeholders for the real thing. Unknown ids become a blank pixel / nothing. */
export function applyAssets(html: string): string {
  if (!html.includes('{{')) return html
  return html.replace(/\{\{\s*(a|svg)\s*:\s*([a-z0-9]{3,8})\s*\}\}/g, (_, kind, id) => {
    const a = items.get(id)
    if (kind === 'a') return a?.kind === 'img' ? a.uri : a?.kind === 'svg' ? 'data:image/svg+xml;utf8,' + encodeURIComponent(a.markup) : BLANK
    return a?.kind === 'svg' ? a.markup : ''
  })
}
