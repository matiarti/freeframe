/** Color + role heuristics for mapping markup to foundation CSS variables. */

export const COLOR_VAR_KEYS = [
  ['colorBg', '--color-bg'],
  ['colorSurface', '--color-surface'],
  ['colorText', '--color-text'],
  ['colorMuted', '--color-muted'],
  ['colorPrimary', '--color-primary'],
  ['colorPrimaryText', '--color-primary-text'],
  ['colorBorder', '--color-border'],
] as const

const RGB_RE = /rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/

export function channel(v: string | number) {
  const n = Math.round(Number(v))
  return Number.isFinite(n) ? Math.max(0, Math.min(255, n)) : 0
}

export function toHex(color: string): string | null {
  if (!color || color === 'transparent') return null
  const c = color.trim().toLowerCase()
  let m = c.match(/^#([0-9a-f]{3,8})$/)
  if (m) {
    const h = m[1]
    if (h.length === 3) return '#' + [...h].map((x) => x + x).join('')
    if (h.length >= 6) return '#' + h.slice(0, 6)
  }
  m = c.match(RGB_RE)
  if (!m) return null
  const a = m[4] != null ? parseFloat(m[4]) : 1
  if (a < 0.08) return null
  const r = channel(m[1]).toString(16).padStart(2, '0')
  const g = channel(m[2]).toString(16).padStart(2, '0')
  const b = channel(m[3]).toString(16).padStart(2, '0')
  return `#${r}${g}${b}`
}

export function distHex(a: string, b: string) {
  const p = (h: string) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]
  const A = p(a)
  const B = p(b)
  return Math.sqrt(A.reduce((s, v, i) => s + (v - B[i]) ** 2, 0))
}

export function nearestColorVar(hex: string, tokens: { colorBg?: string; colorSurface?: string; colorText?: string; colorMuted?: string; colorPrimary?: string; colorPrimaryText?: string; colorBorder?: string }, { maxDist = 72 } = {}): string | null {
  if (!hex || hex.length < 7) return null
  let best: string | null = null
  let bd = maxDist
  for (const [key, varName] of COLOR_VAR_KEYS) {
    const t = toHex(tokens[key] || '')
    if (!t) continue
    const d = distHex(hex, t)
    if (d < bd) {
      bd = d
      best = varName
    }
  }
  return best
}

export function lum(hex: string) {
  const n = parseInt(hex.slice(1), 16)
  const f = (v: number) => {
    v /= 255
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * f(n >> 16) + 0.7152 * f((n >> 8) & 255) + 0.0722 * f(n & 255)
}

export function isVivid(hex: string) {
  const r = parseInt(hex.slice(1, 3), 16) / 255
  const g = parseInt(hex.slice(3, 5), 16) / 255
  const b = parseInt(hex.slice(5, 7), 16) / 255
  const mx = Math.max(r, g, b)
  const mn = Math.min(r, g, b)
  const l = (mx + mn) / 2
  const d = mx - mn
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1))
  return s >= 0.4 && l > 0.22 && l < 0.82
}

export type ElementLike = { tagName?: string; localName?: string; getAttribute?: (name: string) => string | null; className?: string }

export function elementKind(el: ElementLike) {
  const tag = el.tagName?.toLowerCase?.() || el.localName || ''
  const role = el.getAttribute?.('role') || ''
  const type = (el.getAttribute?.('type') || '').toLowerCase()
  const cls = (typeof el.className === 'string' ? el.className : '') || ''
  const btn = tag === 'button' || role === 'button' || (tag === 'input' && ['submit', 'button', 'reset'].includes(type)) || /\b(btn|button)\b/i.test(cls)
  if (/^h[1-6]$/.test(tag)) return 'heading'
  if (btn) return 'button'
  if (tag === 'a') return 'link'
  if (['input', 'textarea', 'select'].includes(tag)) return 'field'
  if (tag === 'body') return 'canvas'
  if (['small', 'figcaption'].includes(tag) || /\b(muted|subtle|caption|hint|secondary)\b/i.test(cls)) return 'mutedText'
  if (['p', 'li', 'td', 'th', 'label', 'span', 'div'].includes(tag)) return 'text'
  return 'generic'
}