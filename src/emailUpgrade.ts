import { stampFields } from './componentFields.ts'
import type { ComponentDef } from './componentStore.ts'
import { componentStore } from './componentStore.ts'
import { inferComponentKitKind, mergeEmailButtonKitParts } from './componentKit.ts'
import { emailButtonComponentKit } from './emailComponentKits.ts'
import type { ComponentPropDef } from './componentVariants.ts'

function parseBody(html: string) {
  return new DOMParser().parseFromString('<!doctype html><body>' + html + '</body>', 'text/html')
}

/** Span/button CTAs without a real link — common in hand-built email frames. */
export function looksLikeLegacyEmailButton(html: string, name = ''): boolean {
  if (/email[-_]?button|email[-_]?cta/i.test(name)) return false
  const doc = parseBody(html)
  if (doc.querySelector('a[data-pf-part="cta"]')) return false
  const root = doc.body.querySelector('[data-pf-root]')
  if (!root) {
    const span = doc.body.querySelector('span[style*="background"], .btn, [class*="button"]')
    return !!span && !doc.body.querySelector('a[href]')
  }
  if (root.tagName === 'A') return false
  if (root.tagName === 'SPAN' || root.tagName === 'BUTTON') return true
  return !!root.querySelector('span') && !root.querySelector('a[href]')
}

export function upgradeLegacyEmailButton(id: string): boolean {
  const c = componentStore.get(id)
  if (!c) return false
  if (c.controls?.preset === 'email-button') return true
  if (!looksLikeLegacyEmailButton(c.html, c.name) && !/\bbutton\b|cta/i.test(c.name)) return false
  const kit = emailButtonComponentKit()
  componentStore.upsert({ ...c, html: mergeEmailButtonKitParts(c.html, kit.html), controls: kit.controls })
  return true
}

/** Accent-only banner masters should use email-banner `variant: accent` on one master instead of duplicating c13. */
export function suggestBannerVariantForAccent(html: string, name: string): 'accent' | null {
  if (!/accent/i.test(name)) return null
  if (inferComponentKitKind(html, name) !== 'email-banner') return null
  return 'accent'
}

const NAMED_COPY: Array<{ key: string; label: string; field: string; default: string }> = [
  { key: 'greeting', label: 'Greeting', field: 'f0', default: '{{first_name}}' },
  { key: 'body', label: 'Body', field: 'f1', default: '{{body}}' },
]

/** Add readable instance props (greeting, body) mapped to f0/f1 without renaming masters. */
export function attachEmailCopyControls(c: ComponentDef): ComponentDef {
  const preset = c.controls?.preset
  if (preset === 'email-banner' || preset === 'email-shell' || preset === 'email-button' || preset === 'featured-icon') return c
  let html = c.html
  if (!html.includes('data-pf-field')) html = stampFields(html)
  const fields = [...parseBody(html).body.querySelectorAll('[data-pf-field]')]
    .map((el) => el.getAttribute('data-pf-field'))
    .filter((f): f is string => !!f && /^f\d+$/.test(f))
  if (!fields.length) return c.html === html ? c : { ...c, html }
  const props: ComponentPropDef[] = [...(c.controls?.props ?? [])]
  const keys = new Set(props.map((p) => p.key))
  const byField = Object.fromEntries(NAMED_COPY.map((n) => [n.field, n]))
  for (const fid of fields) {
    const spec = byField[fid]
    if (!spec || keys.has(spec.key)) continue
    props.push({ key: spec.key, label: spec.label, type: 'text', field: spec.field, default: spec.default, group: 'Content' })
    keys.add(spec.key)
  }
  if (props.length === (c.controls?.props?.length ?? 0) && html === c.html) return c
  return {
    ...c,
    html,
    controls: { props, rules: c.controls?.rules ?? [], ...(c.controls?.preset ? { preset: c.controls.preset } : {}), ...(c.controls?.defaults ? { defaults: c.controls.defaults } : {}) },
  }
}