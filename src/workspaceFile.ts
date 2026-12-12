import { unzipSync, zipSync } from 'fflate'
import { inventoryProject, type FpInventory } from './fpInventory.ts'
import { downloadBlobFile } from './frameDoc.ts'
import { APP_NAME } from './appMeta.ts'
import { FP_VERSION, type ProjectMetaExport, snapshotProjectMeta } from './projectFile.ts'
import { brandStore } from './logos.ts'
import { tokenStore } from './tokens.ts'

export const WORKSPACE_KIND = 'workspace' as const

export type WorkspaceProjectExport = {
  id: string
  name: string
  canvas: unknown
  meta: ProjectMetaExport
}

export type WorkspaceManifest = {
  format: typeof APP_NAME
  version: typeof FP_VERSION
  kind: typeof WORKSPACE_KIND
  name: string
  exportedAt: string
  projectCount: number
  projectOrder: string[]
  inventory: FpInventory & { projects: number }
}

function workspaceFilename(name: string) {
  const slug =
    (name || 'workspace')
      .trim()
      .replace(/[/\\?%*:|"<>]/g, '-')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'workspace'
  return `${slug}.fp`
}

function sumInventory(projects: WorkspaceProjectExport[]): FpInventory & { projects: number } {
  const totals: FpInventory & { projects: number } = {
    projects: projects.length,
    pages: 0,
    frames: 0,
    htmlFrames: 0,
    browserFrames: 0,
    sections: 0,
    shapes: 0,
    components: 0,
    emailTemplates: 0,
    assets: 0,
    foundation: false,
    brand: false,
  }
  for (const p of projects) {
    const inv = inventoryProject(p.canvas, p.meta)
    totals.pages += inv.pages
    totals.frames += inv.frames
    totals.htmlFrames += inv.htmlFrames
    totals.browserFrames += inv.browserFrames
    totals.sections += inv.sections
    totals.shapes += inv.shapes
    totals.components += inv.components
    totals.emailTemplates += inv.emailTemplates
    totals.assets += inv.assets
    totals.foundation = totals.foundation || inv.foundation
    totals.brand = totals.brand || inv.brand
  }
  return totals
}

export function stripProjectMetaUi(meta: unknown): ProjectMetaExport {
  if (!meta || typeof meta !== 'object') return snapshotProjectMeta()
  const m = { ...(meta as Record<string, unknown>) }
  delete m.ui
  return m as ProjectMetaExport
}

export function buildWorkspaceFileBytes(
  name: string,
  projectOrder: string[],
  projects: WorkspaceProjectExport[],
): Uint8Array {
  const enc = new TextEncoder()
  const manifest: WorkspaceManifest = {
    format: APP_NAME,
    version: FP_VERSION,
    kind: WORKSPACE_KIND,
    name: name || 'Workspace',
    exportedAt: new Date().toISOString(),
    projectCount: projects.length,
    projectOrder,
    inventory: sumInventory(projects),
  }
  const entries: Record<string, Uint8Array> = {
    'manifest.json': enc.encode(JSON.stringify(manifest)),
    'foundation.json': enc.encode(
      JSON.stringify({ foundation: tokenStore.snapshot(), brand: brandStore.snapshot() }),
    ),
  }
  const byId = new Map(projects.map((p) => [p.id, p]))
  for (const id of projectOrder) {
    const proj = byId.get(id)
    if (!proj) continue
    const prefix = `projects/${id}/`
    entries[`${prefix}manifest.json`] = enc.encode(
      JSON.stringify({
        format: APP_NAME,
        version: FP_VERSION,
        name: proj.name,
        exportedAt: manifest.exportedAt,
        inventory: inventoryProject(proj.canvas, proj.meta),
      }),
    )
    entries[`${prefix}meta.json`] = enc.encode(JSON.stringify(proj.meta))
    entries[`${prefix}canvas.json`] = enc.encode(JSON.stringify(proj.canvas ?? null))
  }
  for (const proj of projects) {
    if (projectOrder.includes(proj.id)) continue
    const prefix = `projects/${proj.id}/`
    entries[`${prefix}manifest.json`] = enc.encode(
      JSON.stringify({
        format: APP_NAME,
        version: FP_VERSION,
        name: proj.name,
        exportedAt: manifest.exportedAt,
        inventory: inventoryProject(proj.canvas, proj.meta),
      }),
    )
    entries[`${prefix}meta.json`] = enc.encode(JSON.stringify(proj.meta))
    entries[`${prefix}canvas.json`] = enc.encode(JSON.stringify(proj.canvas ?? null))
  }
  return zipSync(entries)
}

export function downloadWorkspaceFile(name: string, projectOrder: string[], projects: WorkspaceProjectExport[]) {
  const zip = buildWorkspaceFileBytes(name, projectOrder, projects)
  downloadBlobFile(workspaceFilename(name), new Blob([zip as BlobPart], { type: 'application/zip' }))
}

function decodeEntry(entries: Record<string, Uint8Array>, path: string) {
  const bytes = entries[path] ?? entries[path.toLowerCase()]
  return bytes ? new TextDecoder().decode(bytes) : null
}

export type WorkspaceBundle = {
  manifest: WorkspaceManifest
  foundation: { foundation: ReturnType<typeof tokenStore.snapshot>; brand: ReturnType<typeof brandStore.snapshot> }
  projects: WorkspaceProjectExport[]
}

export function isWorkspaceArchive(buf: Uint8Array): boolean {
  if (buf.length < 2 || buf[0] !== 0x50 || buf[1] !== 0x4b) return false
  try {
    const text = decodeEntry(unzipSync(buf), 'manifest.json')
    if (!text) return false
    const m = JSON.parse(text) as { kind?: string }
    return m.kind === WORKSPACE_KIND
  } catch {
    return false
  }
}

export function parseWorkspaceFileBytes(buf: Uint8Array): WorkspaceBundle {
  const entries = unzipSync(buf)
  const manifestText = decodeEntry(entries, 'manifest.json')
  const foundationText = decodeEntry(entries, 'foundation.json')
  if (!manifestText || !foundationText) throw new Error('Invalid workspace .fp (expected manifest.json and foundation.json)')
  const manifest = JSON.parse(manifestText) as WorkspaceManifest
  if (manifest.kind !== WORKSPACE_KIND) throw new Error('Not a workspace .fp archive')
  const foundation = JSON.parse(foundationText) as WorkspaceBundle['foundation']
  const ids = new Set<string>()
  for (const key of Object.keys(entries)) {
    const m = /^projects\/([^/]+)\/manifest\.json$/i.exec(key)
    if (m) ids.add(m[1])
  }
  const order = manifest.projectOrder?.filter((id) => ids.has(id)) ?? []
  for (const id of ids) if (!order.includes(id)) order.push(id)
  const projects: WorkspaceProjectExport[] = []
  for (const id of order) {
    const prefix = `projects/${id}/`
    const name = JSON.parse(decodeEntry(entries, `${prefix}manifest.json`) || '{}').name
    const metaText = decodeEntry(entries, `${prefix}meta.json`)
    const canvasText = decodeEntry(entries, `${prefix}canvas.json`)
    if (!metaText) continue
    projects.push({
      id,
      name: typeof name === 'string' ? name : 'Imported',
      meta: stripProjectMetaUi(JSON.parse(metaText)),
      canvas: canvasText ? JSON.parse(canvasText) : null,
    })
  }
  if (!projects.length) throw new Error('Workspace .fp contains no projects')
  return { manifest, foundation, projects }
}

export async function parseWorkspaceFile(file: File): Promise<WorkspaceBundle> {
  const buf = new Uint8Array(await file.arrayBuffer())
  return parseWorkspaceFileBytes(buf)
}