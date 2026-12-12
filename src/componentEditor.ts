import { patchesForElement } from './foundationApply'
import { edit, ops } from './inspect'
import type { Tokens } from './tokens'

export function applyFoundationToMasterHtml(html: string, sel: number[], previewRoot: ParentNode, tokens: Tokens) {
  const indices = sel.length
    ? sel
    : [...previewRoot.querySelectorAll('[data-pf]')]
        .map((n) => Number((n as HTMLElement).dataset.pf))
        .filter((i) => Number.isFinite(i))

  const patchMap = new Map<number, ReturnType<typeof patchesForElement>>()
  for (const i of indices) {
    const el = previewRoot.querySelector(`[data-pf="${i}"]`) as HTMLElement | null
    if (el) {
      const patches = patchesForElement(el, tokens)
      if (patches.length) patchMap.set(i, patches)
    }
  }
  if (!patchMap.size) return edit(html, () => [])

  return edit(html, (els) => {
    const kept: Element[] = []
    for (const [i, patches] of patchMap) {
      const e = els[i] as HTMLElement | undefined
      if (!e) continue
      for (const { prop, value } of patches) {
        if (value.trim()) e.style.setProperty(prop, value.trim())
        else e.style.removeProperty(prop)
      }
      if (!e.getAttribute('style')) e.removeAttribute('style')
      kept.push(e)
    }
    return kept
  })
}

export function patchMasterStyle(html: string, sel: number[], prop: string, value: string) {
  if (prop === '__text__' && sel.length === 1) return edit(html, ops.text(sel[0], value))
  return edit(html, ops.style(sel, prop, value))
}