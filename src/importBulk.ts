import { unzip } from 'fflate'
import type { Editor } from 'tldraw'
import { createShapeId } from 'tldraw'
import { GAP, focusShapes, htmlFrames } from './canvas'
import { looksLikeEmailHtml, normalizeImportedEmailHtml } from './emailDocument'
import { harvestLogos } from './logos'

export type HtmlEntry = { path: string; html: string }

const INDEX_ONLY = /^\/?index\.html$/i

function normPath(path: string) {
  return path.replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+/, '')
}

export function shouldSkipHtmlPath(path: string) {
  const p = normPath(path)
  if (p.includes('__MACOSX/')) return true
  return INDEX_ONLY.test(p)
}

export function titleFromPath(path: string) {
  const p = normPath(path).replace(/\.html?$/i, '')
  const parts = p.split('/').filter(Boolean)
  if (parts.length <= 1) return parts[0] || 'Imported page'
  return `${parts[0]} · ${parts.slice(1).join(' · ')}`
}

export async function htmlFromFileList(files: FileList | File[]): Promise<HtmlEntry[]> {
  const list = [...files]
  const out: HtmlEntry[] = []
  for (const f of list) {
    const path = normPath((f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name)
    if (!/\.html?$/i.test(path) || shouldSkipHtmlPath(path)) continue
    out.push({ path, html: await f.text() })
  }
  return out.sort((a, b) => a.path.localeCompare(b.path))
}

export async function htmlFromZip(file: File): Promise<HtmlEntry[]> {
  const buf = new Uint8Array(await file.arrayBuffer())
  const entries = await new Promise<Record<string, Uint8Array>>((resolve, reject) => {
    unzip(buf, (err, data) => (err ? reject(err) : resolve(data)))
  })
  const out: HtmlEntry[] = []
  for (const [raw, bytes] of Object.entries(entries)) {
    const path = normPath(raw)
    if (!/\.html?$/i.test(path) || shouldSkipHtmlPath(path)) continue
    out.push({ path, html: new TextDecoder().decode(bytes) })
  }
  return out.sort((a, b) => a.path.localeCompare(b.path))
}

function frameKeyStart(editor: Editor) {
  let n = 1
  for (const k of htmlFrames(editor).map((s) => s.props.fid)) {
    const m = /^f(\d+)$/.exec(k)
    if (m) n = Math.max(n, Number(m[1]) + 1)
  }
  return n
}

const ROW_MAX_W = 3600

export async function addHtmlEntriesToCanvas(
  editor: Editor,
  entries: HtmlEntry[],
  size: { w: number; h: number },
  onProgress?: (done: number, total: number) => void,
) {
  if (!entries.length) return []
  const frames = htmlFrames(editor)
  const startX = frames.length ? Math.max(...frames.map((f) => f.x + f.props.w)) + 60 : 0
  const startY = frames.length ? Math.min(...frames.map((f) => f.y)) : 0

  let x = startX
  let y = startY
  let rowH = size.h
  let keyN = frameKeyStart(editor)
  const ids: ReturnType<typeof createShapeId>[] = []
  const CHUNK = 24

  for (let i = 0; i < entries.length; i++) {
    const { path, html } = entries[i]!
    if (x > startX && x + size.w > startX + ROW_MAX_W) {
      x = startX
      y += rowH + GAP
      rowH = size.h
    }
    const title = titleFromPath(path)
    const emailish = size.w <= 640 || looksLikeEmailHtml(html)
    const body = normalizeImportedEmailHtml(html, emailish ? 'email' : undefined)
    const id = createShapeId()
    editor.createShape({
      id,
      type: 'html-frame',
      x,
      y,
      props: {
        w: size.w,
        h: size.h,
        title,
        html: body,
        raw: true,
        digest: '',
        fid: `f${keyN++}`,
      },
    } as any)
    harvestLogos(body, title)
    ids.push(id)
    x += size.w + GAP
    rowH = Math.max(rowH, size.h)
    if ((i + 1) % CHUNK === 0) {
      onProgress?.(i + 1, entries.length)
      await new Promise((r) => requestAnimationFrame(() => r(undefined)))
    }
  }
  onProgress?.(entries.length, entries.length)
  if (ids.length) {
    editor.select(...ids.slice(0, Math.min(ids.length, 200)))
    focusShapes(editor, ids.slice(0, Math.min(ids.length, 8)))
  }
  return ids
}