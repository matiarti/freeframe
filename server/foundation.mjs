/** Foundation / design tokens — keep field names aligned with src/tokens.ts */

const COLOR_KEYS = [
  'colorBg',
  'colorSurface',
  'colorText',
  'colorMuted',
  'colorPrimary',
  'colorPrimaryText',
  'colorBorder',
]
const LAYOUT_KEYS = ['fontHeading', 'fontBody', 'radius', 'space', 'baseSize']
const HEX = /^#[0-9a-f]{6}$/i

export const lightColors = {
  colorBg: '#f7f6f3',
  colorSurface: '#ffffff',
  colorText: '#16161a',
  colorMuted: '#6b6b76',
  colorPrimary: '#5b4cf0',
  colorPrimaryText: '#ffffff',
  colorBorder: '#e4e2dc',
}

export const darkColors = {
  colorBg: '#0c0c0f',
  colorSurface: '#18181c',
  colorText: '#f4f4f5',
  colorMuted: '#9b9ba6',
  colorPrimary: '#7d70f6',
  colorPrimaryText: '#ffffff',
  colorBorder: '#2a2a32',
}

const LAYOUT_DEFAULTS = {
  fontHeading: "Georgia, 'Times New Roman', serif",
  fontBody: "system-ui, -apple-system, 'Segoe UI', sans-serif",
  radius: 12,
  space: 8,
  baseSize: 16,
}

export function normalizeFoundation(raw) {
  if (!raw || typeof raw !== 'object') {
    return {
      appearance: 'light',
      palettes: { light: { ...lightColors }, dark: { ...darkColors } },
      ...LAYOUT_DEFAULTS,
    }
  }
  if (raw.palettes?.light && raw.palettes?.dark) {
    return {
      appearance: raw.appearance === 'dark' ? 'dark' : 'light',
      palettes: {
        light: { ...lightColors, ...raw.palettes.light },
        dark: { ...darkColors, ...raw.palettes.dark },
      },
      fontHeading: raw.fontHeading ?? LAYOUT_DEFAULTS.fontHeading,
      fontBody: raw.fontBody ?? LAYOUT_DEFAULTS.fontBody,
      radius: num(raw.radius, LAYOUT_DEFAULTS.radius),
      space: num(raw.space, LAYOUT_DEFAULTS.space),
      baseSize: num(raw.baseSize, LAYOUT_DEFAULTS.baseSize),
    }
  }
  const appearance = raw.appearance === 'dark' ? 'dark' : 'light'
  const flat = { ...lightColors, ...raw }
  return {
    appearance,
    palettes: {
      light: appearance === 'light' ? pickColors(flat, lightColors) : { ...lightColors },
      dark: appearance === 'dark' ? pickColors(flat, darkColors) : { ...darkColors },
    },
    fontHeading: raw.fontHeading ?? LAYOUT_DEFAULTS.fontHeading,
    fontBody: raw.fontBody ?? LAYOUT_DEFAULTS.fontBody,
    radius: num(raw.radius, LAYOUT_DEFAULTS.radius),
    space: num(raw.space, LAYOUT_DEFAULTS.space),
    baseSize: num(raw.baseSize, LAYOUT_DEFAULTS.baseSize),
  }
}

function num(v, fallback) {
  const n = Number(v)
  return Number.isFinite(n) && n > 0 ? n : fallback
}

function pickColors(raw, fallback) {
  const out = { ...fallback }
  for (const k of COLOR_KEYS) {
    if (typeof raw[k] === 'string' && raw[k]) out[k] = raw[k]
  }
  return out
}

export function activeTokens(state) {
  const colors = state.appearance === 'dark' ? state.palettes.dark : state.palettes.light
  return {
    appearance: state.appearance,
    ...colors,
    fontHeading: state.fontHeading,
    fontBody: state.fontBody,
    radius: state.radius,
    space: state.space,
    baseSize: state.baseSize,
  }
}

export function tokensToCss(t) {
  const scheme = t.appearance === 'dark' ? 'dark' : 'light'
  return `:root{
  color-scheme:${scheme};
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
}`
}

const CSS_VARS = {
  colorBg: '--color-bg',
  colorSurface: '--color-surface',
  colorText: '--color-text',
  colorMuted: '--color-muted',
  colorPrimary: '--color-primary',
  colorPrimaryText: '--color-primary-text',
  colorBorder: '--color-border',
}

export function formatFoundation(state) {
  const t = activeTokens(state)
  const lines = [
    `Active appearance: ${t.appearance}`,
    'CSS variables (reference in frame HTML as var(--color-primary), var(--space), etc.):',
    ...COLOR_KEYS.map((k) => `${CSS_VARS[k]}: ${t[k]}`),
    `--font-heading: ${t.fontHeading}`,
    `--font-body: ${t.fontBody}`,
    `--radius: ${t.radius}px`,
    `--space: ${t.space}px`,
    `--font-size: ${t.baseSize}px`,
    '',
    'Patch keys for update_foundation: appearance (light|dark), ' +
      COLOR_KEYS.join(', ') +
      ', ' +
      LAYOUT_KEYS.join(', '),
  ]
  return lines.join('\n')
}

/**
 * @param {ReturnType<typeof normalizeFoundation>} state
 * @param {Record<string, unknown>} patch
 * @returns {{ state: ReturnType<typeof normalizeFoundation>, errors: string[] }}
 */
export function applyFoundationPatch(state, patch) {
  const errors = []
  if (!patch || typeof patch !== 'object') return { state, errors: ['patch must be an object'] }
  const next = structuredClone(state)
  if (patch.appearance === 'light' || patch.appearance === 'dark') {
    next.appearance = patch.appearance
  }
  const palette = next.palettes[next.appearance]
  for (const k of COLOR_KEYS) {
    const v = patch[k]
    if (v == null) continue
    if (typeof v !== 'string' || !HEX.test(v.trim())) {
      errors.push(`${k} must be a 6-digit hex color (e.g. #5b4cf0)`)
      continue
    }
    palette[k] = v.trim()
  }
  for (const k of LAYOUT_KEYS) {
    const v = patch[k]
    if (v == null) continue
    if (k === 'fontHeading' || k === 'fontBody') {
      if (typeof v !== 'string' || !v.trim()) errors.push(`${k} must be a non-empty font stack string`)
      else next[k] = v.trim().slice(0, 200)
    } else {
      const n = Number(v)
      if (!Number.isFinite(n) || n <= 0 || n > 500) errors.push(`${k} must be a positive number (1–500)`)
      else next[k] = Math.round(n)
    }
  }
  return { state: errors.length ? state : next, errors }
}