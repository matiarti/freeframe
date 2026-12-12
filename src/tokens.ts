import { useSyncExternalStore } from 'react'
import { lum } from './foundationColor.ts'

export type FoundationAppearance = 'light' | 'dark'

export type Tokens = {
  appearance: FoundationAppearance
  colorBg: string
  colorSurface: string
  colorText: string
  colorMuted: string
  colorPrimary: string
  colorPrimaryText: string
  /** Optional CTA fill for email buttons only (does not change --color-primary). */
  colorEmailButtonFill?: string
  colorBorder: string
  fontHeading: string
  fontBody: string
  radius: number
  space: number
  baseSize: number
}

const LAYOUT_DEFAULTS = {
  fontHeading: "Georgia, 'Times New Roman', serif",
  fontBody: "system-ui, -apple-system, 'Segoe UI', sans-serif",
  radius: 12,
  space: 8,
  baseSize: 16,
} as const

export const lightColors = {
  colorBg: '#f7f6f3',
  colorSurface: '#ffffff',
  colorText: '#16161a',
  colorMuted: '#6b6b76',
  colorPrimary: '#5b4cf0',
  colorPrimaryText: '#ffffff',
  colorBorder: '#e4e2dc',
} as const

export const darkColors = {
  colorBg: '#0c0c0f',
  colorSurface: '#18181c',
  colorText: '#f4f4f5',
  colorMuted: '#9b9ba6',
  colorPrimary: '#7d70f6',
  colorPrimaryText: '#ffffff',
  colorBorder: '#2a2a32',
} as const

export const defaultTokens: Tokens = {
  appearance: 'light',
  ...lightColors,
  ...LAYOUT_DEFAULTS,
}

export const darkTokens: Tokens = {
  appearance: 'dark',
  ...darkColors,
  ...LAYOUT_DEFAULTS,
}

const COLOR_KEYS = [
  'colorBg',
  'colorSurface',
  'colorText',
  'colorMuted',
  'colorPrimary',
  'colorPrimaryText',
  'colorBorder',
] as const

export type ColorPalette = Pick<Tokens, (typeof COLOR_KEYS)[number]> & { colorEmailButtonFill?: string }

export type FoundationPersist = {
  appearance: FoundationAppearance
  palettes: { light: ColorPalette; dark: ColorPalette }
  fontHeading: string
  fontBody: string
  radius: number
  space: number
  baseSize: number
}

function inferAppearance(raw: Partial<Tokens>): FoundationAppearance {
  if (raw.appearance === 'dark' || raw.appearance === 'light') return raw.appearance
  const bg = raw.colorBg
  if (bg && /^#[0-9a-f]{6}$/i.test(bg) && lum(bg) < 0.22) return 'dark'
  return 'light'
}

function pickPalette(raw: Partial<Tokens> | null | undefined, fallback: ColorPalette): ColorPalette {
  const out = { ...fallback }
  if (!raw || typeof raw !== 'object') return out
  for (const k of COLOR_KEYS) {
    const v = raw[k]
    if (typeof v === 'string' && v) out[k] = v
  }
  if (typeof raw.colorEmailButtonFill === 'string' && raw.colorEmailButtonFill) {
    out.colorEmailButtonFill = raw.colorEmailButtonFill
  }
  return out
}

/** Normalize saved / partial foundation (older projects, page captures). */
export function coerceTokens(raw: Partial<Tokens> | undefined | null): Tokens {
  const merged = { ...defaultTokens, ...(raw || {}) }
  const appearance = inferAppearance(merged)
  return { ...merged, appearance }
}

function tokensFromStore(s: FoundationPersist): Tokens {
  const colors = s.appearance === 'dark' ? s.palettes.dark : s.palettes.light
  return {
    appearance: s.appearance,
    ...colors,
    fontHeading: s.fontHeading,
    fontBody: s.fontBody,
    radius: s.radius,
    space: s.space,
    baseSize: s.baseSize,
  }
}

function storeFromPersist(raw: Partial<Tokens | FoundationPersist> | undefined | null): FoundationPersist {
  if (raw == null || typeof raw !== 'object' || Array.isArray(raw)) return storeFromPersist(defaultTokens)
  const r = raw as Partial<FoundationPersist> & Partial<Tokens>
  const layout = {
    fontHeading: r.fontHeading ?? LAYOUT_DEFAULTS.fontHeading,
    fontBody: r.fontBody ?? LAYOUT_DEFAULTS.fontBody,
    radius: r.radius ?? LAYOUT_DEFAULTS.radius,
    space: r.space ?? LAYOUT_DEFAULTS.space,
    baseSize: r.baseSize ?? LAYOUT_DEFAULTS.baseSize,
  }
  if (r.palettes && typeof r.palettes === 'object' && r.palettes.light && r.palettes.dark) {
    const appearance = r.appearance === 'dark' ? 'dark' : 'light'
    return {
      appearance,
      palettes: {
        light: pickPalette(r.palettes.light, lightColors),
        dark: pickPalette(r.palettes.dark, darkColors),
      },
      ...layout,
    }
  }
  const flat = coerceTokens(r)
  const appearance = flat.appearance
  return {
    appearance,
    palettes: {
      light: appearance === 'light' ? pickPalette(flat, lightColors) : { ...lightColors },
      dark: appearance === 'dark' ? pickPalette(flat, darkColors) : { ...darkColors },
    },
    fontHeading: flat.fontHeading,
    fontBody: flat.fontBody,
    radius: flat.radius,
    space: flat.space,
    baseSize: flat.baseSize,
  }
}

let state: FoundationPersist = storeFromPersist(defaultTokens)
let view: Tokens = tokensFromStore(state)
let palettesView = { light: state.palettes.light, dark: state.palettes.dark }
const listeners = new Set<() => void>()
const emit = () => {
  view = tokensFromStore(state)
  palettesView = { light: state.palettes.light, dark: state.palettes.dark }
  listeners.forEach((l) => l())
}

export const tokenStore = {
  get: () => view,
  getPalettes: () => palettesView,
  snapshot: (): FoundationPersist => ({
    appearance: state.appearance,
    palettes: { light: { ...state.palettes.light }, dark: { ...state.palettes.dark } },
    fontHeading: state.fontHeading,
    fontBody: state.fontBody,
    radius: state.radius,
    space: state.space,
    baseSize: state.baseSize,
  }),
  set(patch: Partial<Tokens>) {
    const cur = tokensFromStore(state)
    const next = coerceTokens({ ...cur, ...patch })
    const mode = next.appearance
    state.appearance = mode
    state.palettes[mode] = pickPalette(next, state.palettes[mode])
    state.fontHeading = next.fontHeading
    state.fontBody = next.fontBody
    state.radius = next.radius
    state.space = next.space
    state.baseSize = next.baseSize
    emit()
  },
  setAppearance(appearance: FoundationAppearance) {
    if (appearance === state.appearance) return
    const cur = tokensFromStore(state)
    state.palettes[state.appearance] = pickPalette(cur, state.palettes[state.appearance])
    state.appearance = appearance
    emit()
  },
  resetPalette() {
    if (state.appearance === 'dark') state.palettes.dark = { ...darkColors }
    else state.palettes.light = { ...lightColors }
    emit()
  },
  replace(t: Partial<Tokens | FoundationPersist> | undefined | null) {
    state = storeFromPersist(t)
    emit()
  },
  subscribe(l: () => void) {
    listeners.add(l)
    return () => listeners.delete(l)
  },
}

export const useTokens = () => useSyncExternalStore(tokenStore.subscribe, tokenStore.get)
export const useFoundationPalettes = () => useSyncExternalStore(tokenStore.subscribe, tokenStore.getPalettes)

export function tokensForAppearance(appearance: FoundationAppearance, layout?: Tokens): Tokens {
  const base = layout ?? tokenStore.get()
  const palettes = tokenStore.getPalettes()
  const colors = appearance === 'dark' ? palettes.dark : palettes.light
  return { ...base, appearance, ...colors }
}

/** Tokens -> a :root block of CSS variables. Frames only ever use these. */
export function tokensToCss(t: Tokens): string {
  const scheme = t.appearance === 'dark' ? 'dark' : 'light'
  return `:root{
  color-scheme:${scheme};
  --color-bg:${t.colorBg};
  --color-surface:${t.colorSurface};
  --color-text:${t.colorText};
  --color-muted:${t.colorMuted};
  --color-primary:${t.colorPrimary};
  --color-primary-text:${t.colorPrimaryText};
  ${t.colorEmailButtonFill ? `--color-email-button-fill:${t.colorEmailButtonFill};` : ''}
  --color-border:${t.colorBorder};
  --font-heading:${t.fontHeading};
  --font-body:${t.fontBody};
  --radius:${t.radius}px;
  --space:${t.space}px;
  --font-size:${t.baseSize}px;
}
*{box-sizing:border-box}
body{margin:0;background:var(--color-bg);color:var(--color-text);font-family:var(--font-body);font-size:var(--font-size);line-height:1.5}
[data-pf-comp]:empty{min-height:1.25rem}
[data-pf-comp]{max-width:100%}`
}