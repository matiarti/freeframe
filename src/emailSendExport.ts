import type { FrameExportProps } from './frameDoc.ts'
import {
  buildEmailSendExportHtml,
  downloadHtmlFile,
  downloadZipFile,
  exportEntryFilename,
} from './frameDoc.ts'
import { scanMergeTags } from './emailMergeTags.ts'
import { emailProjectSettings, type FrameEmailMeta } from './emailProjectSettings.ts'
import type { Logo } from './logos.ts'
import { componentStore } from './componentStore.ts'
import { tokensForAppearance, type Tokens } from './tokens.ts'

export type EspPreset = 'generic' | 'mailchimp' | 'sendgrid' | 'customerio'

export type SendExportOptions = {
  esp?: EspPreset
  includeManifest?: boolean
  appearanceOverride?: 'light' | 'dark'
}

export type SendManifestV2 = {
  version: 2
  exportedAt: string
  esp: EspPreset
  frames: Array<{
    fid: string
    title: string
    filename: string
    subject?: string
    preheader?: string
    templateId?: string
    templateSavedAt?: number
    mergeTags: string[]
  }>
}

function downloadJsonFile(filename: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8' })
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

function exportTokens(tokens: Tokens, opts: SendExportOptions): Tokens {
  if (!opts.appearanceOverride || opts.appearanceOverride === tokens.appearance) return tokens
  return tokensForAppearance(opts.appearanceOverride, tokens)
}

function espFilename(base: string, esp: EspPreset): string {
  if (esp === 'generic') return base
  const stem = base.replace(/\.html$/i, '')
  return `${stem}-${esp}.html`
}

function collectTagsForFrame(html: string): string[] {
  const lint = scanMergeTags([{ fid: 'x', title: 'x', html }], componentStore.list(), {})
  return lint.tags.map((t) => t.tag)
}

export function buildSendManifest(
  frames: FrameExportProps[],
  paths: Map<string, string>,
  opts: SendExportOptions,
): SendManifestV2 {
  const settings = emailProjectSettings.get()
  const esp = opts.esp ?? 'generic'
  return {
    version: 2,
    exportedAt: new Date().toISOString(),
    esp,
    frames: frames.map((f) => {
      const meta: FrameEmailMeta = settings.frameMeta?.[f.fid] || {}
      return {
        fid: f.fid,
        title: f.title,
        filename: paths.get(f.fid) || f.fid,
        subject: meta.subject,
        preheader: meta.preheader,
        templateId: meta.templateId,
        templateSavedAt: meta.templateSavedAt,
        mergeTags: collectTagsForFrame(f.html),
      }
    }),
  }
}

export async function exportEmailSendFramesV2(
  frames: FrameExportProps[],
  tokens: Tokens,
  logo: Logo | null,
  opts: SendExportOptions = {},
) {
  if (!frames.length) return
  const esp = opts.esp ?? 'generic'
  const resolved = exportTokens(tokens, opts)
  const multi = frames.length > 1
  const used = new Set<string>()
  const pathByFid = new Map<string, string>()
  const entries: Record<string, string> = {}

  for (const props of frames) {
    const path = espFilename(exportEntryFilename(props, used, multi).replace(/\.html$/i, '-send.html'), esp)
    pathByFid.set(props.fid, path)
    entries[path] = await buildEmailSendExportHtml(props.html, { raw: props.raw, tokens: resolved, logo })
  }

  const manifest = buildSendManifest(frames, pathByFid, opts)

  if (!multi) {
    const path = pathByFid.get(frames[0].fid)!
    downloadHtmlFile(path, entries[path])
    if (opts.includeManifest !== false) {
      downloadJsonFile(path.replace(/\.html$/i, '-manifest.json'), manifest)
    }
    return
  }

  if (opts.includeManifest !== false) entries['manifest.json'] = JSON.stringify(manifest, null, 2)
  downloadZipFile(`frames-email-send-${esp}.zip`, entries)
}