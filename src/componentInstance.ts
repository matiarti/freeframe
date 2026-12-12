import { componentStore } from './componentStore'
import type { Insp } from './inspect'
import { liveEl } from './inspect'

function resolveComponentSlot(frame: string, selIndex: number): { slot: HTMLElement; slotIndex: number } | null {
  const hit = liveEl(frame, selIndex)
  if (!hit) return null
  if (hit.hasAttribute('data-pf-comp')) return { slot: hit, slotIndex: selIndex }
  const slot = hit.closest('[data-pf-comp]') as HTMLElement | null
  if (!slot) return null
  const marked = slot.closest('[data-pf]') as HTMLElement | null
  const idx = marked?.dataset.pf != null ? Number(marked.dataset.pf) : selIndex
  if (!Number.isFinite(idx)) return null
  return { slot, slotIndex: idx }
}

export function componentInstanceContext(st: Insp) {
  const frame = st.frame
  if (!frame || st.sel.length !== 1) return null
  const resolved = resolveComponentSlot(frame, st.sel[0])
  if (!resolved) return null
  const { slot, slotIndex } = resolved
  const compId = slot.getAttribute('data-pf-comp')!
  const master = componentStore.get(compId)
  return {
    frame,
    slotIndex,
    compId,
    slot,
    master,
    compField: st.compField,
  }
}