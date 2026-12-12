type StoreRow = { typeName?: string; type?: string }

export type FpMetaLike = {
  foundation?: unknown
  brand?: unknown
  assets?: unknown[]
  components?: unknown[]
  emailTemplates?: unknown[]
}

function canvasStore(snapshot: unknown): Record<string, StoreRow> | null {
  const doc = (snapshot as { document?: { store?: Record<string, StoreRow> } })?.document?.store
  if (doc && typeof doc === 'object') return doc
  const flat = (snapshot as { store?: Record<string, StoreRow> })?.store
  return flat && typeof flat === 'object' ? flat : null
}

export type FpCanvasInventory = {
  pages: number
  frames: number
  htmlFrames: number
  browserFrames: number
  sections: number
  shapes: number
}

export type FpMetaInventory = {
  components: number
  emailTemplates: number
  assets: number
  foundation: boolean
  brand: boolean
}

export type FpInventory = FpCanvasInventory & FpMetaInventory

export function inventoryCanvas(snapshot: unknown): FpCanvasInventory {
  const store = canvasStore(snapshot)
  if (!store) return { pages: 0, frames: 0, htmlFrames: 0, browserFrames: 0, sections: 0, shapes: 0 }
  const rows = Object.values(store)
  const shapes = rows.filter((r) => r?.typeName === 'shape')
  const htmlFrames = shapes.filter((r) => r.type === 'html-frame').length
  const browserFrames = shapes.filter((r) => r.type === 'browser-frame').length
  return {
    pages: rows.filter((r) => r?.typeName === 'page').length,
    htmlFrames,
    browserFrames,
    frames: htmlFrames + browserFrames,
    sections: shapes.filter((r) => r.type === 'pf-section').length,
    shapes: shapes.length,
  }
}

export function inventoryMeta(meta: FpMetaLike): FpMetaInventory {
  return {
    components: meta.components?.length ?? 0,
    emailTemplates: meta.emailTemplates?.length ?? 0,
    assets: meta.assets?.length ?? 0,
    foundation: !!meta.foundation,
    brand: meta.brand != null,
  }
}

export function inventoryProject(canvas: unknown, meta: FpMetaLike): FpInventory {
  return { ...inventoryCanvas(canvas), ...inventoryMeta(meta) }
}