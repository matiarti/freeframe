import { useSyncExternalStore } from 'react'
import { applyLogo, type Logo } from './logos'

export type Tokens = {
  colorBg: string
  colorSurface: string
  colorText: string
  colorMuted: string
  colorPrimary: string
  colorPrimaryText: string
  colorBorder: string
  fontHeading: string
  fontBody: string
  radius: number
  space: number
  baseSize: number
}

export const defaultTokens: Tokens = {
  colorBg: '#f7f6f3',
  colorSurface: '#ffffff',
  colorText: '#16161a',
  colorMuted: '#6b6b76',
  colorPrimary: '#5b4cf0',
  colorPrimaryText: '#ffffff',
  colorBorder: '#e4e2dc',
  fontHeading: "Georgia, 'Times New Roman', serif",
  fontBody: "system-ui, -apple-system, 'Segoe UI', sans-serif",
  radius: 12,
  space: 8,
  baseSize: 16,
}

let current: Tokens = defaultTokens
const listeners = new Set<() => void>()

export const tokenStore = {
  get: () => current,
  set(patch: Partial<Tokens>) {
    current = { ...current, ...patch }
    listeners.forEach((l) => l())
  },
  subscribe(l: () => void) {
    listeners.add(l)
    return () => listeners.delete(l)
  },
}

export const useTokens = () => useSyncExternalStore(tokenStore.subscribe, tokenStore.get)

/** Tokens -> a :root block of CSS variables. Frames only ever use these. */
export function tokensToCss(t: Tokens): string {
  return `:root{
  --color-bg:${t.colorBg};
  --color-surface:${t.colorSurface};
  --color-text:${t.colorText};
  --color-muted:${t.colorMuted};
  --color-primary:${t.colorPrimary};
  --color-primary-text:${t.colorPrimaryText};
  --color-border:${t.colorBorder};
  --font-heading:${t.fontHeading};
  --font-body:${t.fontBody};
  --radius:${t.radius}px;
  --space:${t.space}px;
  --font-size:${t.baseSize}px;
}
*{box-sizing:border-box}
body{margin:0;background:var(--color-bg);color:var(--color-text);font-family:var(--font-body);font-size:var(--font-size);line-height:1.5}`
}

/** Wrap a frame's HTML body with the foundation stylesheet. */
export function buildSrcDoc(html: string, t: Tokens, logo: Logo | null = null): string {
  return `<!doctype html><html><head><meta charset="utf-8"><style>${tokensToCss(t)}</style></head><body>${applyLogo(html, logo)}</body></html>`
}
