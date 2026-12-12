import type { Editor } from 'tldraw'
import { elementKind, isVivid, lum, nearestColorVar, toHex } from './foundationColor'
import { paddingFromComputed, radiusFromComputed, spaceCSSValue } from './foundationCssMap'
import { commit, iframes, liveEl, type Insp } from './inspect'
import type { Tokens } from './tokens'

export { paddingFromComputed, radiusCSSValue, radiusFromComputed, spaceCSSValue } from './foundationCssMap'

export type StylePatch = { prop: string; value: string }

function px(s: string) {
  const n = parseFloat(s)
  return Number.isFinite(n) ? n : 0
}

const COLOR_PROPS = ['color', 'background-color', 'border-color', 'border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color', 'outline-color']

function hasOpaqueFill(cs: CSSStyleDeclaration): boolean {
  return !!toHex(cs.backgroundColor)
}

function isFilledButton(el: HTMLElement, cs: CSSStyleDeclaration): boolean {
  if (elementKind(el) !== 'button') return false
  const bg = toHex(cs.backgroundColor)
  return !!(bg && hasOpaqueFill(cs) && isVivid(bg))
}

function isOutlineButton(el: HTMLElement, cs: CSSStyleDeclaration): boolean {
  if (elementKind(el) !== 'button') return false
  const bg = toHex(cs.backgroundColor)
  if (bg && hasOpaqueFill(cs) && isVivid(bg)) return false
  const bw = parseFloat(cs.borderTopWidth) || 0
  return bw > 0 || !hasOpaqueFill(cs)
}

function push(out: StylePatch[], seen: Set<string>, prop: string, value: string) {
  const k = `${prop}\0${value}`
  if (seen.has(k)) return
  seen.add(k)
  out.push({ prop, value })
}

/** Write foundation tokens + layout (padding, radius) from the live preview onto source HTML for a component master. */
export function bakeLiveStylesOntoSource(source: HTMLElement, live: HTMLElement, tokens: Tokens) {
  const cs = live.ownerDocument.defaultView?.getComputedStyle(live)
  if (!cs) return

  for (const { prop, value } of patchesForElement(live, tokens)) {
    if (value.trim()) source.style.setProperty(prop, value.trim())
  }

  const pad = paddingFromComputed(cs, tokens)
  if (pad) source.style.setProperty('padding', pad)

  const rad = radiusFromComputed(cs, tokens)
  if (rad) source.style.setProperty('border-radius', rad)

  const disp = cs.display
  if (disp === 'inline-flex' || disp === 'flex') {
    source.style.setProperty('display', disp)
    const ai = cs.alignItems
    const jc = cs.justifyContent
    if (ai && ai !== 'normal') source.style.setProperty('align-items', ai)
    if (jc && jc !== 'normal') source.style.setProperty('justify-content', jc)
    const gap = px(cs.gap)
    const gapCss = spaceCSSValue(gap, tokens.space)
    if (gapCss) source.style.setProperty('gap', gapCss)
  }

  const height = px(cs.height)
  const heightCss = spaceCSSValue(height, tokens.space)
  if (heightCss && height >= 8 && height <= 240) source.style.setProperty('height', heightCss)

  const fw = cs.fontWeight
  if (fw && fw !== '400' && fw !== 'normal') source.style.setProperty('font-weight', fw)

  const fs = px(cs.fontSize)
  if (fs > 0 && tokens.baseSize > 0) {
    const em = Math.round((fs / tokens.baseSize) * 1000) / 1000
    if (Math.abs(em - 1) > 0.02) source.style.setProperty('font-size', `${em}em`)
    else source.style.removeProperty('font-size')
  }

  const bw = px(cs.borderTopWidth)
  if (bw > 0) {
    source.style.setProperty('border-width', cs.borderTopWidth)
    const bs = cs.borderTopStyle
    if (bs && bs !== 'none') source.style.setProperty('border-style', bs)
    if (!source.style.borderColor && parseFloat(cs.borderTopWidth) > 0) {
      const bc = patchesForElement(live, tokens).find((p) => p.prop === 'border-color')
      if (bc) source.style.setProperty('border-color', bc.value)
      else source.style.setProperty('border-color', 'var(--color-border)')
    }
  }

  if (!source.getAttribute('style')?.trim()) source.removeAttribute('style')
}

export function patchesForElement(el: HTMLElement, tokens: Tokens): StylePatch[] {
  const cs = el.ownerDocument.defaultView?.getComputedStyle(el)
  if (!cs) return []
  const out: StylePatch[] = []
  const seen = new Set<string>()
  const bgHex = toHex(cs.backgroundColor)
  const textHex = toHex(cs.color)
  const parentBg = toHex(
    el.parentElement ? el.ownerDocument.defaultView?.getComputedStyle(el.parentElement).backgroundColor ?? '' : '',
  )
  const kind = elementKind(el)
  const radiusPx = parseFloat(cs.borderTopLeftRadius)
  const hasRadius = Number.isFinite(radiusPx) && radiusPx > 0.5 && radiusPx < 200 && cs.borderTopLeftRadius !== '50%'

  if (kind === 'canvas') {
    push(out, seen, 'background-color', 'var(--color-bg)')
    push(out, seen, 'color', 'var(--color-text)')
    push(out, seen, 'font-family', 'var(--font-body)')
  } else if (kind === 'heading') {
    push(out, seen, 'font-family', 'var(--font-heading)')
    push(out, seen, 'color', 'var(--color-text)')
  } else if (isFilledButton(el, cs)) {
    push(out, seen, 'background-color', 'var(--color-primary)')
    push(out, seen, 'color', 'var(--color-primary-text)')
    push(out, seen, 'font-family', 'var(--font-body)')
    if (hasRadius) push(out, seen, 'border-radius', 'var(--radius)')
  } else if (isOutlineButton(el, cs)) {
    push(out, seen, 'background-color', 'transparent')
    push(out, seen, 'color', 'var(--color-text)')
    if (parseFloat(cs.borderTopWidth) > 0) push(out, seen, 'border-color', 'var(--color-border)')
    push(out, seen, 'font-family', 'var(--font-body)')
    if (hasRadius) push(out, seen, 'border-radius', 'var(--radius)')
  } else if (kind === 'link') {
    const linkVar = textHex && isVivid(textHex) ? 'var(--color-primary)' : 'var(--color-text)'
    push(out, seen, 'color', linkVar)
  } else if (kind === 'field') {
    push(out, seen, 'background-color', 'var(--color-surface)')
    push(out, seen, 'color', 'var(--color-text)')
    if (parseFloat(cs.borderTopWidth) > 0) push(out, seen, 'border-color', 'var(--color-border)')
    push(out, seen, 'font-family', 'var(--font-body)')
    if (hasRadius) push(out, seen, 'border-radius', 'var(--radius)')
  } else if (kind === 'mutedText') {
    push(out, seen, 'color', 'var(--color-muted)')
    push(out, seen, 'font-family', 'var(--font-body)')
  } else if (kind === 'text') {
    push(out, seen, 'color', 'var(--color-text)')
    push(out, seen, 'font-family', 'var(--font-body)')
  }

  if (bgHex && parentBg && bgHex !== parentBg && !isVivid(bgHex) && kind !== 'field' && kind !== 'canvas' && !isFilledButton(el, cs)) {
    const area = el.getBoundingClientRect()
    if (area.width * area.height > 400) push(out, seen, 'background-color', 'var(--color-surface)')
  }

  if (hasRadius && !out.some((p) => p.prop === 'border-radius') && kind !== 'heading') push(out, seen, 'border-radius', 'var(--radius)')

  const fam = cs.fontFamily || ''
  if (fam && !/var\(\s*--font-(heading|body)/i.test(el.style.fontFamily || fam)) {
    if (kind === 'heading') push(out, seen, 'font-family', 'var(--font-heading)')
    else if (['text', 'mutedText', 'button', 'field', 'link', 'generic'].includes(kind)) push(out, seen, 'font-family', 'var(--font-body)')
  }

  for (const prop of COLOR_PROPS) {
    const raw = cs.getPropertyValue(prop)
    const hex = toHex(raw)
    if (!hex) continue
    const varName = nearestColorVar(hex, tokens)
    if (!varName) continue
    const suggested = `var(${varName})`
    if (!out.some((p) => p.prop === prop)) push(out, seen, prop, suggested)
  }

  if (textHex && parentBg && kind === 'generic') {
    const contrast = Math.abs(lum(textHex) - lum(parentBg || textHex))
    if (contrast < 0.35) push(out, seen, 'color', 'var(--color-muted)')
  }

  return out
}

export function applyFoundationToElements(editor: Editor, frame: string, sel: number[], tokens: Tokens) {
  if (!sel.length) return { applied: 0, skipped: 0 }
  const byIndex = new Map<number, StylePatch[]>()
  let skipped = 0
  for (const i of sel) {
    const el = liveEl(frame, i)
    if (!el) {
      skipped++
      continue
    }
    const patches = patchesForElement(el, tokens)
    if (!patches.length) skipped++
    else byIndex.set(i, patches)
  }
  if (!byIndex.size) return { applied: 0, skipped }

  commit(editor, frame, (els) => {
    const kept: Element[] = []
    for (const i of sel) {
      const patches = byIndex.get(i)
      const e = els[i] as HTMLElement | undefined
      if (!e || !patches) continue
      for (const { prop, value } of patches) {
        if (value.trim()) e.style.setProperty(prop, value.trim())
        else e.style.removeProperty(prop)
      }
      if (!e.getAttribute('style')) e.removeAttribute('style')
      kept.push(e)
    }
    return kept.length ? kept : undefined
  })

  return { applied: byIndex.size, skipped }
}

/** Apply foundation tokens to every selected element, or the whole frame when nothing is selected. */
export function applyFoundationOnFrame(editor: Editor, frame: string, tokens: Tokens, insp: Pick<Insp, 'sel'>) {
  const indices = insp.sel.length ? insp.sel : undefined
  if (indices) return applyFoundationToElements(editor, frame, indices, tokens)
  const patchesByI: { i: number; patches: StylePatch[] }[] = []
  const root = iframes.get(frame)?.contentDocument
  if (root) {
    root.querySelectorAll('[data-pf]').forEach((node) => {
      const el = node as HTMLElement
      const i = Number(el.dataset.pf)
      if (!Number.isFinite(i)) return
      const patches = patchesForElement(el, tokens)
      if (patches.length) patchesByI.push({ i, patches })
    })
  }
  if (!patchesByI.length) return { applied: 0, skipped: 0 }

  commit(editor, frame, (els) => {
    const kept: Element[] = []
    for (const { i, patches } of patchesByI) {
      const e = els[i] as HTMLElement | undefined
      if (!e) continue
      for (const { prop, value } of patches) e.style.setProperty(prop, value)
      if (!e.getAttribute('style')) e.removeAttribute('style')
      kept.push(e)
    }
    return kept
  })
  return { applied: patchesByI.length, skipped: 0 }
}