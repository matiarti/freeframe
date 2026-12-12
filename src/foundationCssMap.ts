import type { Tokens } from './tokens.ts'

function px(s: string) {
  const n = parseFloat(s)
  return Number.isFinite(n) ? n : 0
}

/** Map a pixel length to foundation spacing when it clearly aligns to the space unit. */
export function spaceCSSValue(pxLen: number, space: number): string | null {
  if (!Number.isFinite(pxLen) || pxLen <= 0) return null
  const units = pxLen / space
  const snapped = Math.round(units * 4) / 4
  if (Math.abs(snapped * space - pxLen) > 1.2 || snapped <= 0) return `${Math.round(pxLen)}px`
  if (snapped === 1) return 'var(--space)'
  if (Number.isInteger(snapped)) return `calc(var(--space)*${snapped})`
  return `calc(var(--space)*${snapped})`
}

export function radiusCSSValue(pxLen: number, tokens: Tokens): string | null {
  if (!Number.isFinite(pxLen) || pxLen <= 0.5) return null
  const { radius } = tokens
  if (Math.abs(pxLen - radius) <= 1.2) return 'var(--radius)'
  const half = radius / 2
  if (Math.abs(pxLen - half) <= 1.2) return 'calc(var(--radius)*.5)'
  const ratio = pxLen / radius
  const snapped = Math.round(ratio * 8) / 8
  if (snapped > 0 && snapped < 2 && Math.abs(snapped * radius - pxLen) <= 1.2) return `calc(var(--radius)*${snapped})`
  return `calc(var(--radius)*.5)`
}

export function paddingFromComputed(cs: CSSStyleDeclaration, tokens: Tokens): string {
  const t = px(cs.paddingTop)
  const r = px(cs.paddingRight)
  const b = px(cs.paddingBottom)
  const l = px(cs.paddingLeft)
  if (t === 0 && r === 0 && b === 0 && l === 0) return ''
  const ts = spaceCSSValue(t, tokens.space) ?? '0'
  const rs = spaceCSSValue(r, tokens.space) ?? '0'
  const bs = spaceCSSValue(b, tokens.space) ?? '0'
  const ls = spaceCSSValue(l, tokens.space) ?? '0'
  if (t === r && r === b && b === l) return ts === rs ? ts : `${ts} ${rs}`
  if (t === b && r === l) return `${ts} ${rs}`
  return `${ts} ${rs} ${bs} ${ls}`
}

export function radiusFromComputed(cs: CSSStyleDeclaration, tokens: Tokens): string {
  const tl = px(cs.borderTopLeftRadius)
  const tr = px(cs.borderTopRightRadius)
  const br = px(cs.borderBottomRightRadius)
  const bl = px(cs.borderBottomLeftRadius)
  const max = Math.max(tl, tr, br, bl)
  if (max <= 0.5) return ''
  if (tl === tr && tr === br && br === bl) return radiusCSSValue(max, tokens) || ''
  const a = radiusCSSValue(tl, tokens) || '0'
  const b = radiusCSSValue(tr, tokens) || '0'
  const c = radiusCSSValue(br, tokens) || '0'
  const d = radiusCSSValue(bl, tokens) || '0'
  if (a === b && b === c && c === d) return a
  return `${a} ${b} ${c} ${d}`
}