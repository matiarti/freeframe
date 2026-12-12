import { useEffect, useRef, useState, type DragEvent as ReactDragEvent, type RefObject } from 'react'

export type ReorderWhere = 'before' | 'after'
export type ReorderDrop = { id: string; where: ReorderWhere }

export function useListDragReorder(opts: {
  containerRef: RefObject<HTMLElement | null>
  enabled?: boolean
  axis?: 'x' | 'y'
  onDrop: (fromId: string, toId: string, where: ReorderWhere) => void
}) {
  const axis = opts.axis ?? 'y'
  const dragging = useRef<string | null>(null)
  const [drop, setDrop] = useState<ReorderDrop | null>(null)

  useEffect(() => {
    const el = opts.containerRef.current
    if (!el || opts.enabled === false) return
    const rowOf = (e: DragEvent) =>
      (e.target as HTMLElement | null)?.closest?.('[data-reorder-id]') as HTMLElement | null
    const whereOf = (e: globalThis.DragEvent, row: HTMLElement): ReorderWhere => {
      const r = row.getBoundingClientRect()
      if (axis === 'x') {
        const x = (e.clientX - r.left) / Math.max(r.width, 1)
        return x < 0.5 ? 'before' : 'after'
      }
      const y = (e.clientY - r.top) / Math.max(r.height, 1)
      return y < 0.5 ? 'before' : 'after'
    }
    const over = (e: globalThis.DragEvent) => {
      if (dragging.current == null) return
      const row = rowOf(e)
      if (!row?.dataset.reorderId) return
      e.preventDefault()
      setDrop({ id: row.dataset.reorderId, where: whereOf(e, row) })
    }
    const dropped = (e: globalThis.DragEvent) => {
      const row = rowOf(e)
      const from = dragging.current
      dragging.current = null
      setDrop(null)
      if (!row?.dataset.reorderId || !from) return
      e.preventDefault()
      const to = row.dataset.reorderId
      if (to === from) return
      opts.onDrop(from, to, whereOf(e, row))
    }
    el.addEventListener('dragover', over)
    el.addEventListener('drop', dropped)
    return () => {
      el.removeEventListener('dragover', over)
      el.removeEventListener('drop', dropped)
    }
  }, [opts.enabled, opts.containerRef, opts.onDrop, axis])

  return {
    dragging,
    drop,
    setDrop,
    rowProps: (id: string, draggable = true) => ({
      'data-reorder-id': id,
      draggable,
      onDragStart: (e: ReactDragEvent) => {
        dragging.current = id
        e.dataTransfer.effectAllowed = 'move'
        e.dataTransfer.setData('text/plain', id)
      },
      onDragEnd: () => {
        dragging.current = null
        setDrop(null)
      },
    }),
    dropMarker: (id: string) =>
      drop?.id === id ? (drop.where === 'before' ? 'pf-reorder-before' : 'pf-reorder-after') : '',
  }
}