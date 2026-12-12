import { zipSync } from 'fflate'
import { applyAssets } from './assets.ts'
import { injectComponentSlots } from './componentStore.ts'
import { fontAwesomeHeadTags } from './fontAwesome.ts'
import { applyLogo, type Logo } from './logos.ts'
import { ensureEmailDocument } from './emailDocument.ts'
import { prepareEmailSendHtml } from './emailInlineExport.ts'
import { logoUriForEmailSend, swapLogoPlaceholdersForRaster } from './logoRaster.ts'
import { stripScriptsForSandbox } from './sandboxSrcDoc.ts'
import { tokensToCss, type Tokens } from './tokens.ts'

export { stripScriptsForSandbox }

export type FrameExportProps = { html: string; raw: boolean; title: string; fid: string }

/** Wrap a frame's HTML body with the foundation stylesheet. */
export function buildSrcDoc(html: string, t: Tokens, logo: Logo | null = null, allowScripts = true): string {
  return `<!doctype html><html><head><meta charset="utf-8">${fontAwesomeHeadTags({ allowScripts })}<style>${tokensToCss(t)}</style></head><body>${applyAssets(applyLogo(html, logo, { appearance: t.appearance }))}</body></html>`
}

type ParsedFrame = { doc: Document; full: boolean; hadBody: boolean }

function parseFrameHtml(html: string): ParsedFrame {
  const full = /^\s*(<!doctype|<html)/i.test(html)
  const hadBody = /^\s*<body[\s>]/i.test(html)
  const doc = new DOMParser().parseFromString(full ? html : '<!doctype html>' + (hadBody ? html : '<body>' + html), 'text/html')
  return { doc, full, hadBody }
}

function serializeFrameHtml(p: ParsedFrame): string {
  if (p.full) return '<!doctype html>' + p.doc.documentElement.outerHTML
  if (p.hadBody) return p.doc.head.innerHTML + p.doc.body.outerHTML
  return p.doc.body.innerHTML
}

/** Remove canvas/editor attributes so exported HTML is clean. */
export function stripEditorMarkup(root: ParentNode) {
  const strip = (el: Element) => {
    for (const { name } of [...el.attributes]) {
      if (name === 'data-pf' || name.startsWith('data-pf-')) el.removeAttribute(name)
    }
    if (el.hasAttribute('contenteditable')) el.removeAttribute('contenteditable')
  }
  if (root instanceof Element) strip(root)
  root.querySelectorAll('*').forEach(strip)
}

/** Standalone HTML file for a frame (components resolved, assets inlined). */
export function buildFrameExportHtml(
  html: string,
  opts: { raw: boolean; tokens: Tokens; logo: Logo | null; emailSend?: boolean },
): string {
  const p = parseFrameHtml(html)
  if (p.doc.querySelector('[data-pf-comp]')) {
    injectComponentSlots(p.doc, { logo: opts.logo, appearance: opts.tokens.appearance })
  }
  stripEditorMarkup(p.doc.documentElement)
  let body = p.doc.body.innerHTML
  if (opts.emailSend && !opts.raw) {
    body = prepareEmailSendHtml(body, opts.tokens)
    body = ensureEmailDocument(body, { lang: 'en', colorScheme: opts.tokens.appearance === 'dark' ? 'dark' : 'light' })
  }
  const out = opts.raw ? serializeFrameHtml(p) : buildSrcDoc(body, opts.tokens, opts.logo)
  return applyAssets(out)
}

/** Export with inlined tokens + document shell; rasterizes SVG logos when possible. */
export async function buildEmailSendExportHtml(
  html: string,
  opts: { raw: boolean; tokens: Tokens; logo: Logo | null },
): Promise<string> {
  const p = parseFrameHtml(html)
  if (p.doc.querySelector('[data-pf-comp]')) {
    injectComponentSlots(p.doc, { logo: opts.logo, appearance: opts.tokens.appearance })
  }
  stripEditorMarkup(p.doc.documentElement)
  let body = prepareEmailSendHtml(p.doc.body.innerHTML, opts.tokens)
  const png = await logoUriForEmailSend(opts.logo, opts.tokens.appearance)
  if (png) body = swapLogoPlaceholdersForRaster(applyLogo(body, opts.logo, { appearance: opts.tokens.appearance }), png)
  else body = applyLogo(body, opts.logo, { appearance: opts.tokens.appearance })
  body = ensureEmailDocument(body, { lang: 'en', colorScheme: opts.tokens.appearance === 'dark' ? 'dark' : 'light' })
  const out = opts.raw ? serializeFrameHtml(p) : buildSrcDoc(body, opts.tokens, null)
  return applyAssets(out)
}

function slugFrameTitle(title: string) {
  return (title || 'frame')
    .trim()
    .replace(/[/\\?%*:|"<>]/g, '-')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'frame'
}

/** Unique `.html` path inside a zip (or single-file download name). */
export function exportEntryFilename(
  props: Pick<FrameExportProps, 'title' | 'fid'>,
  used: Set<string>,
  multi: boolean,
): string {
  const slug = slugFrameTitle(props.title)
  let stem = multi ? `${slug}-${props.fid}` : slug || props.fid
  let name = /\.html?$/i.test(stem) ? stem : `${stem}.html`
  let n = 0
  while (used.has(name.toLowerCase())) {
    n += 1
    name = `${stem}-${n}.html`
  }
  used.add(name.toLowerCase())
  return name
}

export function downloadBlobFile(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.rel = 'noopener'
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

export function downloadHtmlFile(filename: string, html: string) {
  let name = filename.trim().replace(/[/\\?%*:|"<>]/g, '-').slice(0, 80)
  if (!/\.html?$/i.test(name)) name += '.html'
  downloadBlobFile(name, new Blob([html], { type: 'text/html;charset=utf-8' }))
}

export function downloadZipFile(filename: string, entries: Record<string, string>) {
  let zipName = (filename.trim() || 'frames-export').replace(/[/\\?%*:|"<>]/g, '-').slice(0, 80)
  if (!/\.zip$/i.test(zipName)) zipName += '.zip'
  const files: Record<string, Uint8Array> = {}
  for (const [path, html] of Object.entries(entries)) {
    files[path] = new TextEncoder().encode(html)
  }
  const data = zipSync(files)
  downloadBlobFile(zipName, new Blob([data], { type: 'application/zip' }))
}

export function exportHtmlFrames(frames: FrameExportProps[], tokens: Tokens, logo: Logo | null) {
  if (!frames.length) return
  const multi = frames.length > 1
  const used = new Set<string>()
  if (!multi) {
    const html = buildFrameExportHtml(frames[0].html, { raw: frames[0].raw, tokens, logo })
    downloadHtmlFile(exportEntryFilename(frames[0], used, false), html)
    return
  }
  const entries: Record<string, string> = {}
  for (const props of frames) {
    const path = exportEntryFilename(props, used, true)
    entries[path] = buildFrameExportHtml(props.html, { raw: props.raw, tokens, logo })
  }
  downloadZipFile('frames-export.zip', entries)
}

export function exportHtmlFrame(props: FrameExportProps, tokens: Tokens, logo: Logo | null) {
  exportHtmlFrames([props], tokens, logo)
}

export async function exportEmailSendFrames(frames: FrameExportProps[], tokens: Tokens, logo: Logo | null) {
  if (!frames.length) return
  const multi = frames.length > 1
  const used = new Set<string>()
  if (!multi) {
    const html = await buildEmailSendExportHtml(frames[0].html, { raw: frames[0].raw, tokens, logo })
    downloadHtmlFile(exportEntryFilename(frames[0], used, false).replace(/\.html$/i, '-send.html'), html)
    return
  }
  const entries: Record<string, string> = {}
  for (const props of frames) {
    const path = exportEntryFilename(props, used, true).replace(/\.html$/i, '-send.html')
    entries[path] = await buildEmailSendExportHtml(props.html, { raw: props.raw, tokens, logo })
  }
  downloadZipFile('frames-email-send.zip', entries)
}