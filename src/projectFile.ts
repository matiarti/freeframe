import { unzipSync, zipSync } from 'fflate'
import { getSnapshot, type Editor } from 'tldraw'
import { assetStore } from './assets.ts'
import { componentStore } from './componentStore.ts'
import { inventoryProject, type FpInventory } from './fpInventory.ts'
import { downloadBlobFile } from './frameDoc.ts'
import { emailProjectSettings } from './emailProjectSettings.ts'
import { emailTemplateStore } from './emailTemplateStore.ts'
import { readLocalBackup, shapeCountInSnapshot } from './localProjectBackup.ts'
import { brandStore } from './logos.ts'
import { tokenStore } from './tokens.ts'
import { APP_NAME } from './appMeta.ts'

export const FP_FORMAT = APP_NAME
export const FP_VERSION = 1

export type FpManifest = {
  format: typeof FP_FORMAT | 'fp'
  version: number
  name: string
  exportedAt: string
  /** Counts of pages, frames, library items, etc. included in this archive. */
  inventory?: FpInventory
}

export type ProjectMetaExport = {
  foundation: ReturnType<typeof tokenStore.snapshot>
  brand: ReturnType<typeof brandStore.snapshot>
  assets: ReturnType<typeof assetStore.snapshot>
  components: ReturnType<typeof componentStore.snapshot>
  emailTemplates: ReturnType<typeof emailTemplateStore.snapshot>
  email: ReturnType<typeof emailProjectSettings.snapshot>
}

export type FpBundle = {
  manifest: FpManifest
  meta: ProjectMetaExport
  canvas: unknown
}

export function snapshotProjectMeta(): ProjectMetaExport {
  return {
    foundation: tokenStore.snapshot(),
    brand: brandStore.snapshot(),
    assets: assetStore.snapshot(),
    components: componentStore.snapshot(),
    emailTemplates: emailTemplateStore.snapshot(),
    email: emailProjectSettings.snapshot(),
  }
}

function fpFilename(name: string) {
  const slug =
    (name || 'project')
      .trim()
      .replace(/[/\\?%*:|"<>]/g, '-')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'project'
  return `${slug}.fp`
}

function decodeEntry(entries: Record<string, Uint8Array>, path: string) {
  const bytes = entries[path] ?? entries[path.toLowerCase()]
  return bytes ? new TextDecoder().decode(bytes) : null
}

function isZip(buf: Uint8Array) {
  return buf.length >= 2 && buf[0] === 0x50 && buf[1] === 0x4b
}

function parseManifest(raw: unknown): FpManifest {
  if (!raw || typeof raw !== 'object') throw new Error('Missing manifest')
  const m = raw as Record<string, unknown>
  const format = m.format
  if (format !== FP_FORMAT && format !== 'fp') throw new Error('Not a funnypapers project file')
  const version = m.version
  if (version !== FP_VERSION) throw new Error(`Unsupported .fp version ${String(version)} (expected ${FP_VERSION})`)
  const name = typeof m.name === 'string' ? m.name : 'Imported'
  const exportedAt = typeof m.exportedAt === 'string' ? m.exportedAt : ''
  const inventory = m.inventory && typeof m.inventory === 'object' ? (m.inventory as FpInventory) : undefined
  return { format: format as FpManifest['format'], version, name, exportedAt, inventory }
}

function normalizeMeta(raw: unknown): ProjectMetaExport {
  if (!raw || typeof raw !== 'object') throw new Error('Missing project metadata')
  const m = { ...(raw as Record<string, unknown>) }
  delete m.ui
  return m as ProjectMetaExport
}

/** Prefer the editor snapshot; fall back to a richer local backup if the canvas looks wiped. */
export async function resolveExportCanvas(editor: Editor, projectId: string): Promise<unknown> {
  const live = getSnapshot(editor.store)
  if (!projectId) return live
  const liveShapes = shapeCountInSnapshot(live)
  const backup = await readLocalBackup(projectId)
  if (!backup?.canvas) return live
  const backupShapes = shapeCountInSnapshot(backup.canvas)
  if (backupShapes >= 2 && backupShapes > liveShapes && liveShapes <= 1) {
    console.warn(
      `Export: using local browser backup (${backupShapes} shapes) instead of empty/small editor canvas (${liveShapes}).`,
    )
    return backup.canvas
  }
  return live
}

export function buildProjectFileBytes(name: string, canvas: unknown, meta: ProjectMetaExport): Uint8Array {
  const manifest: FpManifest = {
    format: FP_FORMAT,
    version: FP_VERSION,
    name: name || 'Untitled',
    exportedAt: new Date().toISOString(),
    inventory: inventoryProject(canvas, meta),
  }
  const enc = new TextEncoder()
  return zipSync({
    'manifest.json': enc.encode(JSON.stringify(manifest)),
    'meta.json': enc.encode(JSON.stringify(meta)),
    'canvas.json': enc.encode(JSON.stringify(canvas ?? null)),
  })
}

export function parseProjectFileBytes(buf: Uint8Array): FpBundle {
  if (isZip(buf)) {
    const entries = unzipSync(buf)
    const manifestText = decodeEntry(entries, 'manifest.json')
    const metaText = decodeEntry(entries, 'meta.json')
    const canvasText = decodeEntry(entries, 'canvas.json')
    if (!manifestText || !metaText) throw new Error('Invalid .fp archive (expected manifest.json and meta.json)')
    const manifest = parseManifest(JSON.parse(manifestText))
    const meta = normalizeMeta(JSON.parse(metaText))
    const canvas = canvasText ? JSON.parse(canvasText) : null
    return { manifest, meta, canvas }
  }
  const single = JSON.parse(new TextDecoder().decode(buf)) as {
    manifest?: unknown
    meta?: unknown
    canvas?: unknown
  }
  if (!single.manifest || !single.meta) throw new Error('Not a funnypapers project file')
  return {
    manifest: parseManifest(single.manifest),
    meta: normalizeMeta(single.meta),
    canvas: single.canvas ?? null,
  }
}

export async function parseProjectFile(file: File): Promise<FpBundle> {
  const buf = new Uint8Array(await file.arrayBuffer())
  return parseProjectFileBytes(buf)
}

export async function downloadProjectFile(editor: Editor, name: string, projectId?: string) {
  const meta = snapshotProjectMeta()
  const canvas = await resolveExportCanvas(editor, projectId ?? '')
  const zip = buildProjectFileBytes(name, canvas, meta)
  downloadBlobFile(fpFilename(name), new Blob([zip as BlobPart], { type: 'application/zip' }))
}