import type { Tokens } from './tokens'

function spaceCSSValue(px: number, space: number): string | null {
  if (!Number.isFinite(px) || px <= 0) return null
  const units = px / space
  const snapped = Math.round(units * 4) / 4
  if (Math.abs(snapped * space - px) > 1.2 || snapped <= 0) return `${Math.round(px)}px`
  if (snapped === 1) return 'var(--space)'
  return `calc(var(--space)*${snapped})`
}

export type SizeMode = 'hug' | 'fill' | 'fixed'

export type ComponentLayout = {
  flow: 'horizontal' | 'vertical' | 'none'
  width: SizeMode
  widthPx?: number
  height: SizeMode
  heightPx?: number
  /** Main-axis distribution (Figma gap:auto → space-between). */
  distribute: 'start' | 'center' | 'end' | 'space-between'
  /** Cross-axis alignment. */
  cross: 'start' | 'center' | 'end' | 'stretch'
  gap: string
  paddingX: string
  paddingY: string
}

export const defaultLayout = (): ComponentLayout => ({
  flow: 'horizontal',
  width: 'hug',
  height: 'hug',
  distribute: 'start',
  cross: 'center',
  gap: '',
  paddingX: '',
  paddingY: '',
})

function px(s: string) {
  const n = parseFloat(s)
  return Number.isFinite(n) ? n : 0
}

function paddingAxis(cs: CSSStyleDeclaration, tokens: Tokens, axis: 'x' | 'y'): string {
  const h = (px(cs.paddingLeft) + px(cs.paddingRight)) / 2
  const v = (px(cs.paddingTop) + px(cs.paddingBottom)) / 2
  const n = axis === 'x' ? h : v
  if (n <= 0) return ''
  return spaceCSSValue(n, tokens.space) ?? `${Math.round(n)}px`
}

function mapJustify(jc: string): ComponentLayout['distribute'] {
  if (jc === 'space-between') return 'space-between'
  if (jc === 'center') return 'center'
  if (jc === 'flex-end' || jc === 'end') return 'end'
  return 'start'
}

function mapAlign(ai: string): ComponentLayout['cross'] {
  if (ai === 'center') return 'center'
  if (ai === 'flex-end' || ai === 'end') return 'end'
  if (ai === 'stretch') return 'stretch'
  return 'start'
}

function sizeMode(el: HTMLElement, cs: CSSStyleDeclaration, axis: 'width' | 'height', tokens: Tokens): { mode: SizeMode; px?: number } {
  const rect = axis === 'width' ? el.getBoundingClientRect().width : el.getBoundingClientRect().height
  const parent = el.parentElement
  const parentRect = parent?.getBoundingClientRect()
  const inline = axis === 'width' ? cs.width : cs.height
  if (inline === '100%' || (parentRect && axis === 'width' && parentRect.width > 0 && Math.abs(rect - parentRect.width) < 3)) {
    return { mode: 'fill' }
  }
  if (inline === 'auto' || inline === '') {
    if (rect > 4 && rect < 2000) return { mode: 'hug', px: Math.round(rect) }
    return { mode: 'hug' }
  }
  const n = px(inline)
  if (n > 0) {
    const token = spaceCSSValue(n, tokens.space)
    return { mode: 'fixed', px: n }
  }
  return { mode: 'hug', px: Math.round(rect) || undefined }
}

export function layoutFromElement(el: HTMLElement, tokens: Tokens): ComponentLayout {
  const cs = el.ownerDocument.defaultView?.getComputedStyle(el)
  if (!cs) return defaultLayout()
  const disp = cs.display
  const isFlex = disp === 'flex' || disp === 'inline-flex'
  const flow: ComponentLayout['flow'] = !isFlex ? 'none' : cs.flexDirection.startsWith('column') ? 'vertical' : 'horizontal'
  const w = sizeMode(el, cs, 'width', tokens)
  const h = sizeMode(el, cs, 'height', tokens)
  const gapPx = px(cs.columnGap || cs.gap)
  let gap = ''
  if (mapJustify(cs.justifyContent) === 'space-between' && gapPx < 1) gap = 'auto'
  else if (gapPx > 0) gap = spaceCSSValue(gapPx, tokens.space) ?? `${gapPx}px`

  return {
    flow,
    width: w.mode,
    widthPx: w.px,
    height: h.mode,
    heightPx: h.px,
    distribute: mapJustify(cs.justifyContent),
    cross: mapAlign(cs.alignItems),
    gap,
    paddingX: paddingAxis(cs, tokens, 'x'),
    paddingY: paddingAxis(cs, tokens, 'y'),
  }
}

const justifyMap: Record<ComponentLayout['distribute'], string> = {
  start: 'flex-start',
  center: 'center',
  end: 'flex-end',
  'space-between': 'space-between',
}

const alignMap: Record<ComponentLayout['cross'], string> = {
  start: 'flex-start',
  center: 'center',
  end: 'flex-end',
  stretch: 'stretch',
}

export function applyLayoutToStyle(layout: ComponentLayout, tokens: Tokens): Record<string, string> {
  const out: Record<string, string> = {}
  if (layout.flow !== 'none') {
    out.display = 'inline-flex'
    out['flex-direction'] = layout.flow === 'vertical' ? 'column' : 'row'
    out['justify-content'] = layout.gap === 'auto' ? 'space-between' : justifyMap[layout.distribute]
    out['align-items'] = alignMap[layout.cross]
    if (layout.gap && layout.gap !== 'auto') out.gap = layout.gap
  }

  if (layout.width === 'fill') out.width = '100%'
  else if (layout.width === 'fixed' && layout.widthPx) {
    out.width = spaceCSSValue(layout.widthPx, tokens.space) ?? `${Math.round(layout.widthPx)}px`
  } else if (layout.flow !== 'none') out.width = 'auto'

  if (layout.height === 'fill') out.height = '100%'
  else if (layout.height === 'fixed' && layout.heightPx) {
    out.height = spaceCSSValue(layout.heightPx, tokens.space) ?? `${Math.round(layout.heightPx)}px`
  }

  const py = layout.paddingY || '0'
  const pxv = layout.paddingX || '0'
  if (py !== '0' || pxv !== '0') out.padding = `${py} ${pxv}`

  return out
}

export function mergeLayoutIntoMasterHtml(html: string, layout: ComponentLayout, tokens: Tokens): string {
  const doc = new DOMParser().parseFromString('<!doctype html><body>' + html + '</body>', 'text/html')
  const root = doc.body.firstElementChild as HTMLElement | null
  if (!root) return html
  const styles = applyLayoutToStyle(layout, tokens)
  for (const [prop, value] of Object.entries(styles)) {
    if (value) root.style.setProperty(prop, value)
  }
  if (!root.getAttribute('style')?.trim()) root.removeAttribute('style')
  return doc.body.innerHTML
}

export function layoutFromMasterHtml(html: string, tokens: Tokens): ComponentLayout | null {
  const doc = new DOMParser().parseFromString('<!doctype html><body>' + html + '</body>', 'text/html')
  const root = doc.body.firstElementChild as HTMLElement | null
  if (!root) return null
  return layoutFromElement(root, tokens)
}

/** 3×3 grid cell → distribute + cross (horizontal flow). */
export function alignmentFromGrid(cell: number): Pick<ComponentLayout, 'distribute' | 'cross'> {
  const row = Math.floor(cell / 3)
  const col = cell % 3
  const distribute: ComponentLayout['distribute'] = col === 0 ? 'start' : col === 1 ? 'center' : 'end'
  const cross: ComponentLayout['cross'] = row === 0 ? 'start' : row === 1 ? 'center' : 'end'
  return { distribute, cross }
}

export function gridFromAlignment(distribute: ComponentLayout['distribute'], cross: ComponentLayout['cross']): number {
  const col = distribute === 'start' ? 0 : distribute === 'center' ? 1 : 2
  const row = cross === 'start' ? 0 : cross === 'center' ? 1 : cross === 'end' ? 2 : 1
  return row * 3 + col
}