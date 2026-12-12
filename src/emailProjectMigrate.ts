import type { Editor } from 'tldraw'
import type { ComponentDef } from './componentStore.ts'
import { componentStore } from './componentStore.ts'
import { htmlFrames } from './canvas.ts'
import { inferComponentKitKind, mergeEmailButtonKitParts } from './componentKit.ts'
import { engine } from './persist.ts'
import {
  attachEmailCopyControls,
  looksLikeLegacyEmailButton,
  suggestBannerVariantForAccent,
} from './emailUpgrade.ts'
import { emailButtonComponentKit } from './emailComponentKits.ts'
import { parseInstanceProps, serializeInstanceProps, type ComponentControls } from './componentVariants.ts'
import { ensureEmailDocument, looksLikeEmailHtml } from './emailDocument.ts'

export type EmailMigrateReport = {
  upgradedButtons: string[]
  copyControlsAttached: string[]
  accentMerged: Array<{ from: string; to: string; instanceSlots: number }>
  removedComponents: string[]
  documentsWrapped: string[]
  duplicateFrames: Array<{ title: string; fids: string[] }>
  manualReview: string[]
}

export type FrameMigrateInput = { fid: string; title: string; html: string; raw?: boolean }

function upgradeButtonCopy(c: ComponentDef): ComponentDef {
  if (c.controls?.preset === 'email-button') return c
  if (!looksLikeLegacyEmailButton(c.html, c.name) && !/\bbutton\b|cta/i.test(c.name)) return c
  const kit = emailButtonComponentKit()
  return { ...c, html: mergeEmailButtonKitParts(c.html, kit.html), controls: kit.controls }
}

function controlsFor(components: ComponentDef[], id: string): ComponentControls | undefined {
  return components.find((c) => c.id === id)?.controls
}

function remapComponentSlots(
  html: string,
  fromId: string,
  toId: string,
  components: ComponentDef[],
  patchProps?: Record<string, string | boolean>,
): { html: string; count: number } {
  const full = /^\s*(<!doctype|<html)/i.test(html)
  const doc = new DOMParser().parseFromString(
    full ? html : '<!doctype html><body>' + html + '</body>',
    'text/html',
  )
  let count = 0
  const master = controlsFor(components, toId)
  doc.querySelectorAll(`[data-pf-comp="${fromId}"]`).forEach((slot) => {
    count++
    slot.setAttribute('data-pf-comp', toId)
    if (patchProps && master) {
      const base = parseInstanceProps(slot.getAttribute('data-pf-props'), master)
      slot.setAttribute('data-pf-props', serializeInstanceProps({ ...base, ...patchProps }))
    }
  })
  if (!count) return { html, count: 0 }
  const out = full ? '<!doctype html>\n' + doc.documentElement.outerHTML : doc.body.innerHTML
  return { html: out, count }
}

function pickCanonicalBanner(components: ComponentDef[]): ComponentDef | null {
  const banners = components.filter((c) => c.controls?.preset === 'email-banner' || inferComponentKitKind(c.html, c.name) === 'email-banner')
  return banners.find((c) => !/accent/i.test(c.name)) || banners[0] || null
}

function isAccentBannerDuplicate(c: ComponentDef, canonical: ComponentDef | null): boolean {
  if (!canonical || c.id === canonical.id) return false
  if (suggestBannerVariantForAccent(c.html, c.name)) return true
  if (!/accent/i.test(c.name)) return false
  const kind = inferComponentKitKind(c.html, c.name)
  return kind === 'email-banner' || kind === null
}

function duplicateFrameTitles(frames: FrameMigrateInput[]): EmailMigrateReport['duplicateFrames'] {
  const byTitle = new Map<string, string[]>()
  for (const f of frames) {
    const t = f.title.trim().toLowerCase()
    if (!t || /^(index|map)$/.test(t)) continue
    const list = byTitle.get(t) || []
    list.push(f.fid)
    byTitle.set(t, list)
  }
  return [...byTitle.entries()].filter(([, fids]) => fids.length > 1).map(([title, fids]) => ({ title, fids }))
}

/** Pure migration (no store / editor side effects). */
export function migrateEmailProjectData(
  componentsIn: ComponentDef[],
  framesIn: FrameMigrateInput[],
): { components: ComponentDef[]; frames: FrameMigrateInput[]; report: EmailMigrateReport } {
  const report: EmailMigrateReport = {
    upgradedButtons: [],
    copyControlsAttached: [],
    accentMerged: [],
    removedComponents: [],
    documentsWrapped: [],
    duplicateFrames: [],
    manualReview: [],
  }

  let components = componentsIn.map((c) => ({ ...c }))
  const frames = framesIn.map((f) => ({ ...f }))

  components = components.map((c) => {
    const up = upgradeButtonCopy(c)
    if (up.controls?.preset === 'email-button' && c.controls?.preset !== 'email-button') report.upgradedButtons.push(c.id)
    return up
  })

  components = components.map((c) => {
    const next = attachEmailCopyControls(c)
    if ((next.controls?.props.length ?? 0) > (c.controls?.props.length ?? 0)) report.copyControlsAttached.push(c.id)
    return next
  })

  const canonical = pickCanonicalBanner(components)
  const removeIds = new Set<string>()
  for (const dup of components.filter((c) => isAccentBannerDuplicate(c, canonical))) {
    if (!canonical) continue
    let slots = 0
    for (const f of frames) {
      const r = remapComponentSlots(f.html, dup.id, canonical.id, components, { variant: 'accent' })
      if (r.count) {
        slots += r.count
        f.html = r.html
      }
    }
    report.accentMerged.push({ from: dup.id, to: canonical.id, instanceSlots: slots })
    removeIds.add(dup.id)
    report.removedComponents.push(dup.id)
  }
  if (removeIds.size) components = components.filter((c) => !removeIds.has(c.id))

  for (const f of frames) {
    if (f.raw !== false && looksLikeEmailHtml(f.html)) {
      const next = ensureEmailDocument(f.html, { lang: 'en' })
      if (next !== f.html) {
        report.documentsWrapped.push(f.fid)
        f.html = next
      }
    }
  }

  report.duplicateFrames = duplicateFrameTitles(frames)
  for (const d of report.duplicateFrames) {
    report.manualReview.push(`Duplicate titles “${d.title}”: ${d.fids.join(', ')}`)
  }
  for (const f of frames.filter((x) => /^(index|map)$/i.test(x.title.trim()))) {
    report.manualReview.push(`Review navigation frame ${f.fid} (“${f.title}”) — not auto-updated`)
  }

  return { components, frames, report }
}

export function applyEmailProjectMigration(editor: Editor): EmailMigrateReport {
  const framesIn: FrameMigrateInput[] = htmlFrames(editor).map((s) => ({
    fid: s.props.fid,
    title: s.props.title,
    html: s.props.html,
    raw: s.props.raw,
  }))
  const { components, frames, report } = migrateEmailProjectData(componentStore.list(), framesIn)

  componentStore.hydrate(components)
  editor.markHistoryStoppingPoint('email project migration')
  for (const f of frames) {
    const shape = htmlFrames(editor).find((s) => s.props.fid === f.fid)
    if (!shape || shape.props.html === f.html) continue
    editor.updateShape({ id: shape.id, type: 'html-frame', props: { html: f.html } } as any)
  }
  engine.dirty()
  return report
}