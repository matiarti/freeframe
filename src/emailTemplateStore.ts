import { useSyncExternalStore } from 'react'
import { stampFields } from './componentFields'

export type EmailTemplateDef = {
  id: string
  name: string
  html: string
  w: number
  h: number
  derivedFromTemplateId?: string
  savedAt?: number
  sourceFrameFid?: string
}

let list: EmailTemplateDef[] = []
let rev = 0
const listeners = new Set<() => void>()
const emit = () => { rev++; listeners.forEach((l) => l()) }

const ID_RE = /^et\d+$/
const DEFAULT_W = 600
const DEFAULT_H = 900

export const emailTemplateStore = {
  list: () => list,
  get: (id: string) => list.find((t) => t.id === id),
  subscribe(l: () => void) {
    listeners.add(l)
    return () => listeners.delete(l)
  },
  hydrate(saved: EmailTemplateDef[] | undefined) {
    list = Array.isArray(saved)
      ? saved.filter((t) => t && ID_RE.test(t.id) && typeof t.html === 'string').map(normalize)
      : []
    rev++
    emit()
  },
  snapshot: () => list.map((t) => ({ ...t })),
  nextId(extra: string[] = []) {
    const used = new Set([...list.map((t) => t.id), ...extra])
    let n = 1
    while (used.has('et' + n)) n++
    return 'et' + n
  },
  upsert(t: EmailTemplateDef) {
    const i = list.findIndex((x) => x.id === t.id)
    const row = normalize({
      ...t,
      name: t.name.slice(0, 80) || t.id,
      html: tagSections(stampFields(t.html)),
    })
    if (i >= 0) list = [...list.slice(0, i), row, ...list.slice(i + 1)]
    else list = [...list, row]
    emit()
  },
  setHtml(id: string, html: string) {
    const t = list.find((x) => x.id === id)
    if (!t) return
    emailTemplateStore.upsert({ ...t, html })
  },
  rename(id: string, name: string) {
    const t = list.find((x) => x.id === id)
    if (t) emailTemplateStore.upsert({ ...t, name })
  },
  remove(id: string) {
    list = list.filter((t) => t.id !== id)
    emit()
  },
}

function normalize(t: EmailTemplateDef): EmailTemplateDef {
  return {
    id: t.id,
    name: t.name,
    html: t.html,
    w: Number.isFinite(t.w) && t.w > 0 ? Math.round(t.w) : DEFAULT_W,
    h: Number.isFinite(t.h) && t.h > 0 ? Math.round(t.h) : DEFAULT_H,
    ...(t.derivedFromTemplateId ? { derivedFromTemplateId: t.derivedFromTemplateId } : {}),
    ...(t.savedAt ? { savedAt: t.savedAt } : {}),
    ...(t.sourceFrameFid ? { sourceFrameFid: t.sourceFrameFid } : {}),
  }
}

const SECTION_HINTS: [RegExp, string][] = [
 [/^h[1-6]$|header|masthead|brand/i, 'header'],
 [/\bfooter\b/i, 'footer'],
 [/\bcta\b|button|action/i, 'cta'],
 [/\bhero\b|intro|greeting/i, 'hero'],
]

function guessSection(el: Element, index: number): string {
  const tag = el.tagName.toLowerCase()
  if (/^h[1-6]$/.test(tag) || tag === 'header') return 'header'
  if (tag === 'footer') return 'footer'
  const hint = (el.getAttribute('role') || '') + ' ' + (el.id || '') + ' ' + (typeof el.className === 'string' ? el.className : '')
  for (const [re, name] of SECTION_HINTS) if (re.test(hint)) return name
  return `section-${index + 1}`
}

function tagSections(html: string): string {
  const doc = new DOMParser().parseFromString('<!doctype html><body>' + html + '</body>', 'text/html')
  Array.from(doc.body.children).forEach((el, i) => {
    if (!el.hasAttribute('data-pf-section')) el.setAttribute('data-pf-section', guessSection(el, i))
  })
  return doc.body.innerHTML
}

export type TemplateSectionInfo = { id: string; label: string }

export function listTemplateSections(html: string): TemplateSectionInfo[] {
  const doc = new DOMParser().parseFromString('<!doctype html><body>' + html + '</body>', 'text/html')
  return Array.from(doc.body.children)
    .filter((el) => el.hasAttribute('data-pf-section'))
    .map((el) => {
      const id = el.getAttribute('data-pf-section')!
      const label = id.replace(/-/g, ' ')
      return { id, label }
    })
}

export const useEmailTemplates = () => useSyncExternalStore(emailTemplateStore.subscribe, () => rev)