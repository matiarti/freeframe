import { setComponentFieldText } from './componentFields'
import { emailButtonLabelColor } from './emailContrast'
import { BUTTON_FA_ICONS, DEFAULT_FA_ICON_STYLE, faIconClass } from './fontAwesome'
import { tokenStore } from './tokens'

/** Figma-style component properties: enums, booleans, text → variant style rules on the master root. */

export type ComponentPropDef =
  | { key: string; label: string; type: 'enum'; options: string[]; default: string; group?: string }
  | { key: string; label: string; type: 'boolean'; default: boolean; group?: string }
  | { key: string; label: string; type: 'text'; default: string; field?: string; group?: string }

export type VariantRule = {
  when: Record<string, string | boolean>
  style?: Record<string, string>
  show?: string[]
  hide?: string[]
}

export type ComponentKitPreset = 'button' | 'featured-icon' | 'email-banner' | 'email-button' | 'email-shell'

export type ComponentControls = {
  props: ComponentPropDef[]
  rules: VariantRule[]
  defaults?: Record<string, string | boolean>
  preset?: ComponentKitPreset
}

const PROP_KEY_RE = /^[a-z][a-zA-Z0-9_]{0,31}$/

/** Text prop → editable field id on the master (legacy `label` without `field` still maps to `f0`). */
export function textPropField(p: ComponentPropDef): string | undefined {
  if (p.type !== 'text') return undefined
  if (p.field) return p.field
  if (p.key === 'label') return 'f0'
  return undefined
}

export function defaultPropValues(controls: ComponentControls): Record<string, string | boolean> {
  const out: Record<string, string | boolean> = { ...(controls.defaults || {}) }
  for (const p of controls.props) {
    if (out[p.key] !== undefined) continue
    out[p.key] = p.default
  }
  return out
}

export function parseInstanceProps(raw: string | null | undefined, controls: ComponentControls | undefined): Record<string, string | boolean> {
  const base = controls ? defaultPropValues(controls) : {}
  if (!raw?.trim()) return base
  try {
    const o = JSON.parse(raw) as Record<string, unknown>
    for (const [k, v] of Object.entries(o)) {
      if (!PROP_KEY_RE.test(k)) continue
      if (typeof v === 'boolean') base[k] = v
      else if (typeof v === 'string') {
        if (controls && (v === 'true' || v === 'false')) {
          const def = controls.props.find((p) => p.key === k)
          if (def?.type === 'boolean') base[k] = v === 'true'
          else base[k] = v
        } else base[k] = v
      }
    }
  } catch { /* ignore */ }
  return base
}

export function serializeInstanceProps(values: Record<string, string | boolean>): string {
  const slim: Record<string, string | boolean> = {}
  for (const [k, v] of Object.entries(values)) {
    if (!PROP_KEY_RE.test(k)) continue
    if (typeof v === 'boolean' || (typeof v === 'string' && v !== '')) slim[k] = v
  }
  return JSON.stringify(slim)
}

function ruleMatches(when: VariantRule['when'], values: Record<string, string | boolean>) {
  return Object.entries(when).every(([k, v]) => values[k] === v)
}

export function resolveVariantStyles(controls: ComponentControls, values: Record<string, string | boolean>) {
  const style: Record<string, string> = {}
  const show = new Set<string>()
  const hide = new Set<string>()
  for (const rule of controls.rules) {
    if (!ruleMatches(rule.when, values)) continue
    if (rule.style) Object.assign(style, rule.style)
    rule.show?.forEach((p) => show.add(p))
    rule.hide?.forEach((p) => hide.add(p))
  }
  return { style, show, hide }
}

export function findComponentRoot(slot: Element): HTMLElement | null {
  if (slot instanceof HTMLElement && slot.hasAttribute('data-pf-root')) return slot
  const marked = slot.querySelector('[data-pf-root]') as HTMLElement | null
  if (marked) return marked
  const first = slot.firstElementChild as HTMLElement | null
  return first
}

function insertBeforeLabel(root: HTMLElement, node: Node) {
  const field = root.querySelector('[data-pf-field]')
  if (field instanceof Element) {
    let el: Element | null = field
    while (el && el.parentElement !== root) el = el.parentElement
    if (el?.parentElement === root) {
      root.insertBefore(node, el)
      return
    }
  }
  root.insertBefore(node, root.firstChild)
}

/** Icon/spinner must live inside the component root, before the label field. */
export function ensureFaIconPart(slot: Element, kitHtml: string) {
  const root = findComponentRoot(slot) || (slot.firstElementChild as HTMLElement | null)
  if (!root) return
  if (!root.hasAttribute('data-pf-root')) root.setAttribute('data-pf-root', '1')
  const t = slot.ownerDocument?.createElement('template')
  if (!t) return
  t.innerHTML = kitHtml.trim()
  const template = t.content.querySelector('[data-pf-part="icon"]')
  if (!template) return
  let icon = slot.querySelector('[data-pf-part="icon"]') as HTMLElement | null
  const svg = root.querySelector('svg')
  if (!icon && svg) {
    const node = template.cloneNode(true) as HTMLElement
    svg.replaceWith(node)
    icon = node
  } else if (!icon) {
    icon = template.cloneNode(true) as HTMLElement
    root.appendChild(icon)
  } else if (icon.tagName !== 'I') {
    icon.replaceWith(template.cloneNode(true))
    icon = slot.querySelector('[data-pf-part="icon"]') as HTMLElement
  }
  if (icon) {
    icon.removeAttribute('hidden')
    icon.hidden = false
    icon.style.setProperty('display', 'inline-block')
    icon.style.setProperty('color', 'inherit')
  }
}

export function normalizeComponentParts(slot: Element, kitHtml?: string) {
  const root = findComponentRoot(slot)
  if (!root) return
  for (const part of ['spinner', 'icon'] as const) {
    let el = slot.querySelector(`[data-pf-part="${part}"]`) as HTMLElement | null
    if (!el && kitHtml) {
      const t = slot.ownerDocument?.createElement('template')
      if (!t) continue
      t.innerHTML = kitHtml.trim()
      const proto = t.content.querySelector(`[data-pf-part="${part}"]`)
      if (proto) insertBeforeLabel(root, proto.cloneNode(true))
      continue
    }
    if (!el) continue
    if (!root.contains(el)) {
      el.remove()
      insertBeforeLabel(root, el)
    }
  }
}

export function iconEnabled(values: Record<string, string | boolean>) {
  if (values.icon === true) return true
  if (values.icon === false) return false
  return values.icon === 'true'
}

export function usesButtonIconToggle(controls: ComponentControls | undefined) {
  return !!controls?.props.some((p) => p.key === 'icon' && p.type === 'boolean')
}

export function usesFaIconProps(controls: ComponentControls | undefined) {
  return !!controls?.props.some((p) => p.key === 'iconStyle' || p.key === 'iconName')
}

export function showFaIconConfig(controls: ComponentControls | undefined, values: Record<string, string | boolean>) {
  if (!usesFaIconProps(controls)) return false
  if (controls?.preset === 'email-banner') return values.showIcon !== false
  return usesButtonIconToggle(controls) ? iconEnabled(values) : true
}

export function applyComponentControls(slot: Element, controls: ComponentControls | undefined, values: Record<string, string | boolean>) {
  if (!controls) return
  const buttonIcon = usesButtonIconToggle(controls)
  if (buttonIcon) {
    normalizeComponentParts(slot, BUTTON_MASTER_HTML)
  } else if (controls.preset === 'featured-icon') {
    ensureFaIconPart(slot, FEATURED_ICON_MASTER_HTML)
  } else if (controls.preset === 'email-banner') {
    /* parts merged when controls were attached */
  } else if (usesFaIconProps(controls)) {
    ensureFaIconPart(slot, FEATURED_ICON_MASTER_HTML)
  }
  const root = findComponentRoot(slot)
  if (!root) return
  let show = new Set<string>()
  let hide = new Set<string>()
  if (controls.rules.length) {
    const resolved = resolveVariantStyles(controls, values)
    show = resolved.show
    hide = resolved.hide
    for (const [prop, value] of Object.entries(resolved.style)) {
      if (value) root.style.setProperty(prop, value)
      else root.style.removeProperty(prop)
    }
    if (values.fullWidth === true && slot instanceof HTMLElement && controls.preset !== 'email-button') {
      slot.style.setProperty('display', 'block')
      slot.style.setProperty('width', '100%')
      slot.style.setProperty('max-width', '100%')
      root.style.setProperty('display', 'flex')
      root.style.setProperty('width', '100%')
      root.style.setProperty('box-sizing', 'border-box')
    }
  }
  for (const p of controls.props) {
    const field = textPropField(p)
    if (!field) continue
    const v = values[p.key]
    if (typeof v === 'string') setComponentFieldText(slot, field, v)
  }
  if (typeof values.href === 'string' && values.href) {
    const cta = root.querySelector('a[data-pf-part="cta"], a[data-pf-root]') as HTMLAnchorElement | null
    if (cta) cta.href = values.href
  }
  if (controls.preset === 'email-shell') {
    const map: [string, string][] = [
      ['unsubscribeUrl', 'unsubscribe'],
      ['preferencesUrl', 'preferences'],
    ]
    for (const [key, part] of map) {
      const url = values[key]
      if (typeof url !== 'string' || !url) continue
      slot.querySelector(`[data-pf-part="${part}"]`)?.setAttribute('href', url)
    }
  }
  if (controls.preset === 'email-button') {
    const cta = root.querySelector('a[data-pf-part="cta"]') as HTMLAnchorElement | null
    if (cta) {
      const tokens = tokenStore.get()
      const variant = String(values.variant ?? 'primary')
      const fill = tokens.colorEmailButtonFill || tokens.colorPrimary
      if (variant === 'primary' && root instanceof HTMLElement) {
        root.style.setProperty('background-color', fill)
      }
      const textColor =
        variant === 'primary'
          ? emailButtonLabelColor(fill, tokens.colorPrimaryText, tokens)
          : variant === 'outline'
            ? tokens.colorPrimary
            : tokens.colorText
      cta.style.setProperty('color', textColor)
      if (variant === 'outline') {
        cta.style.setProperty('background-color', 'transparent')
        cta.style.setProperty('border', '2px solid var(--color-primary)')
      } else {
        cta.style.removeProperty('border')
        cta.style.setProperty('background-color', 'transparent')
      }
      const size = String(values.size ?? 'md')
      const pad = size === 'sm' ? '10px 20px' : size === 'lg' ? '14px 32px' : '12px 24px'
      cta.style.setProperty('padding', pad)
      cta.style.setProperty('mso-padding-alt', pad)
      cta.style.setProperty('font-size', size === 'sm' ? '14px' : size === 'lg' ? '18px' : '16px')
      if (values.fullWidth === true) {
        cta.style.setProperty('display', 'block')
        cta.style.setProperty('width', '100%')
        cta.style.setProperty('box-sizing', 'border-box')
      } else {
        cta.style.setProperty('display', 'inline-block')
        cta.style.removeProperty('width')
      }
    }
  }
  const iconName = typeof values.iconName === 'string' ? values.iconName : 'arrow-right'
  const iconStyle = typeof values.iconStyle === 'string' ? values.iconStyle : DEFAULT_FA_ICON_STYLE
  const iconEl = slot.querySelector('[data-pf-part="icon"]') as HTMLElement | null
  if (iconEl) {
    iconEl.className = faIconClass(iconStyle, iconName)
    iconEl.setAttribute('aria-hidden', 'true')
    iconEl.style.setProperty('color', 'inherit')
  }

  const partDisplay: Record<string, string> = { icon: 'inline-block', spinner: 'inline-flex' }
  const loading = buttonIcon && values.state === 'loading'
  const bannerIcon = controls.preset === 'email-banner'
  const wantIcon = buttonIcon
    ? iconEnabled(values) && !loading
    : bannerIcon
      ? values.showIcon !== false
      : usesFaIconProps(controls)
  const wantSpinner = buttonIcon && loading
  slot.querySelectorAll('[data-pf-part]').forEach((el) => {
    const part = el.getAttribute('data-pf-part')
    if (!part) return
    const node = el as HTMLElement
    let visible: boolean
    if (part === 'icon') visible = wantIcon && !hide.has(part)
    else if (part === 'spinner') visible = wantSpinner
    else if (part === 'icon-cell') visible = wantIcon && !hide.has(part)
    else if (hide.has(part)) visible = false
    else if (show.has(part)) visible = true
    else visible = true
    if (visible) {
      node.removeAttribute('hidden')
      node.hidden = false
      node.style.setProperty('display', partDisplay[part] || 'inline-flex')
    } else {
      node.hidden = true
      node.style.setProperty('display', 'none')
    }
  })
  if (wantIcon) {
    const liveIcon = root.querySelector('[data-pf-part="icon"]') as HTMLElement | null
    if (liveIcon) {
      liveIcon.className = faIconClass(iconStyle, iconName)
      liveIcon.removeAttribute('hidden')
      liveIcon.hidden = false
      liveIcon.style.setProperty('display', 'inline-block')
      liveIcon.style.setProperty('color', 'inherit')
    }
  }
}

/** Base markup for a tokenized button with optional icon + label field. */
export const BUTTON_MASTER_HTML = `<a data-pf-root href="#" style="display:inline-flex;align-items:center;justify-content:center;gap:calc(var(--space)*1);box-sizing:border-box;border:1px solid transparent;text-decoration:none;font-family:var(--font-body);font-weight:500;line-height:1;white-space:nowrap">
  <span data-pf-part="spinner" hidden aria-hidden="true" style="display:none;width:1em;height:1em;border:2px solid currentColor;border-right-color:transparent;border-radius:50%"></span>
  <i data-pf-part="icon" class="fa-regular fa-arrow-right" hidden aria-hidden="true" style="display:none;font-size:1em;width:1.25em;text-align:center;color:inherit"></i>
  <span data-pf-field="f0">Button</span>
</a>`

export const FEATURED_ICON_MASTER_HTML = `<div data-pf-root style="display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;border-radius:50%;width:48px;height:48px;font-size:24px;line-height:1;background:color-mix(in srgb, var(--color-primary) 14%, transparent);color:var(--color-primary)">
  <i data-pf-part="icon" class="fa-regular fa-envelope" aria-hidden="true" style="display:inline-block;font-size:1em;width:1em;text-align:center;color:inherit"></i>
</div>`

export const FEATURED_ICON_CONTROLS: ComponentControls = {
  preset: 'featured-icon',
  props: [
    { key: 'size', label: 'Size', type: 'enum', group: 'Appearance', options: ['sm', 'md', 'lg'], default: 'md' },
    { key: 'tone', label: 'Tone', type: 'enum', group: 'Appearance', options: ['primary', 'neutral', 'soft'], default: 'primary' },
    { key: 'iconStyle', label: 'Icon style', type: 'enum', group: 'Icon', options: ['regular', 'solid', 'light', 'thin', 'duotone', 'brands'], default: 'regular' },
    { key: 'iconName', label: 'Icon name', type: 'text', group: 'Icon', default: 'envelope' },
  ],
  rules: [
    { when: { size: 'sm' }, style: { width: '40px', height: '40px', 'font-size': '20px' } },
    { when: { size: 'md' }, style: { width: '48px', height: '48px', 'font-size': '24px' } },
    { when: { size: 'lg' }, style: { width: '56px', height: '56px', 'font-size': '28px' } },
    { when: { tone: 'primary' }, style: { 'background-color': 'color-mix(in srgb, var(--color-primary) 14%, transparent)', color: 'var(--color-primary)' } },
    { when: { tone: 'neutral' }, style: { 'background-color': 'var(--color-surface)', color: 'var(--color-text)', border: '1px solid var(--color-border)' } },
    { when: { tone: 'soft' }, style: { 'background-color': 'color-mix(in srgb, var(--color-text) 8%, transparent)', color: 'var(--color-text)' } },
    { when: {}, show: ['icon'] },
  ],
}

export const BUTTON_CONTROLS: ComponentControls = {
  preset: 'button',
  props: [
    { key: 'variant', label: 'Variant', type: 'enum', group: 'Appearance', options: ['primary', 'secondary', 'soft', 'ghost', 'link'], default: 'primary' },
    { key: 'size', label: 'Size', type: 'enum', group: 'Appearance', options: ['sm', 'md', 'lg'], default: 'md' },
    { key: 'state', label: 'State', type: 'enum', group: 'State', options: ['default', 'hover', 'focus', 'loading', 'disabled'], default: 'default' },
    { key: 'fullWidth', label: 'Full width', type: 'boolean', group: 'Layout', default: false },
    { key: 'icon', label: 'Show icon', type: 'boolean', group: 'Content', default: false },
    { key: 'iconStyle', label: 'Icon style', type: 'enum', group: 'Content', options: ['regular', 'solid', 'light', 'thin', 'duotone', 'brands'], default: 'regular' },
    { key: 'iconName', label: 'Icon name', type: 'text', group: 'Content', default: 'arrow-right' },
    { key: 'label', label: 'Text', type: 'text', group: 'Content', default: 'Button', field: 'f0' },
  ],
  rules: [
    { when: { variant: 'primary' }, style: { 'background-color': 'var(--color-primary)', color: 'var(--color-primary-text)', 'border-color': 'transparent' } },
    { when: { variant: 'secondary' }, style: { 'background-color': 'var(--color-surface)', color: 'var(--color-text)', 'border-color': 'var(--color-border)' } },
    { when: { variant: 'soft' }, style: { 'background-color': 'color-mix(in srgb, var(--color-primary) 14%, transparent)', color: 'var(--color-primary)', 'border-color': 'transparent' } },
    { when: { variant: 'ghost' }, style: { 'background-color': 'transparent', color: 'var(--color-text)', 'border-color': 'transparent' } },
    { when: { variant: 'link' }, style: { 'background-color': 'transparent', color: 'var(--color-primary)', 'border-color': 'transparent', 'text-decoration': 'underline', padding: '0', height: 'auto', 'min-height': '0' } },
    { when: { size: 'sm' }, style: { height: 'calc(var(--space)*4)', fontSize: '.875em', padding: '0 calc(var(--space)*2)', borderRadius: 'calc(var(--radius)*.5)' } },
    { when: { size: 'md' }, style: { height: 'calc(var(--space)*5)', fontSize: '1em', padding: '0 calc(var(--space)*3)', borderRadius: 'calc(var(--radius)*.5)' } },
    { when: { size: 'lg' }, style: { height: 'calc(var(--space)*6)', fontSize: '1.125em', padding: '0 calc(var(--space)*4)', borderRadius: 'calc(var(--radius)*.5)' } },
    { when: { fullWidth: true }, style: { width: '100%' } },
    { when: { icon: true }, show: ['icon'] },
    { when: { icon: false }, hide: ['icon'] },
    { when: { state: 'loading' }, show: ['spinner'], hide: ['icon'] },
    { when: { state: 'disabled' }, style: { opacity: '0.45', pointerEvents: 'none' } },
    { when: { state: 'focus' }, style: { outline: '2px solid var(--color-primary)', outlineOffset: '2px' } },
    { when: { variant: 'primary', state: 'hover' }, style: { filter: 'brightness(0.94)' } },
    { when: { variant: 'secondary', state: 'hover' }, style: { 'background-color': 'color-mix(in srgb, var(--color-text) 6%, var(--color-surface))' } },
    { when: { variant: 'ghost', state: 'hover' }, style: { 'background-color': 'color-mix(in srgb, var(--color-text) 8%, transparent)' } },
  ],
}

export function buttonComponentKit(): { html: string; controls: ComponentControls } {
  return { html: BUTTON_MASTER_HTML, controls: BUTTON_CONTROLS }
}

export function featuredIconComponentKit(): { html: string; controls: ComponentControls } {
  return { html: FEATURED_ICON_MASTER_HTML, controls: FEATURED_ICON_CONTROLS }
}

export const EMAIL_BANNER_MASTER_HTML = `<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="width:100%;border-collapse:collapse">
<tr><td>
<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="width:100%;border-collapse:collapse">
<tr>
<td data-pf-root style="padding:calc(var(--space)*2);background:color-mix(in srgb, var(--color-primary) 8%, var(--color-surface));border:1px solid var(--color-border);border-radius:calc(var(--radius)*.5);font-family:var(--font-body);box-sizing:border-box">
<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="width:100%;border-collapse:collapse">
<tr>
<td data-pf-part="icon-cell" style="width:28px;vertical-align:top;padding-right:calc(var(--space)*2)">
<i data-pf-part="icon" class="fa-regular fa-envelope" aria-hidden="true" style="display:inline-block;font-size:1.25em;color:var(--color-primary)"></i>
</td>
<td style="vertical-align:top">
<p data-pf-part="title" style="margin:0 0 calc(var(--space)*1);font-family:var(--font-heading);font-weight:600;color:var(--color-text);font-size:1em;line-height:1.3"><span data-pf-field="f1">Banner title</span></p>
<p style="margin:0;color:var(--color-muted);line-height:1.5;font-size:0.9375em"><span data-pf-field="f0">Supporting copy for this banner.</span></p>
<p data-pf-part="link" style="margin:calc(var(--space)*2) 0 0"><a href="#" style="color:var(--color-primary);font-weight:500;text-decoration:none">Read more</a></p>
</td>
</tr>
</table>
</td>
</tr>
</table>
</td></tr>
</table>`

export const EMAIL_BANNER_CONTROLS: ComponentControls = {
  preset: 'email-banner',
  props: [
    { key: 'variant', label: 'Layout', type: 'enum', group: 'Appearance', options: ['default', 'accent'], default: 'default' },
    { key: 'showIcon', label: 'Show icon', type: 'boolean', group: 'Content', default: true },
    { key: 'showTitle', label: 'Show title', type: 'boolean', group: 'Content', default: true },
    { key: 'showLink', label: 'Show link', type: 'boolean', group: 'Content', default: true },
    { key: 'iconStyle', label: 'Icon style', type: 'enum', group: 'Icon', options: ['regular', 'solid', 'light', 'thin', 'duotone', 'brands'], default: 'regular' },
    { key: 'iconName', label: 'Icon name', type: 'text', group: 'Icon', default: 'envelope' },
    { key: 'title', label: 'Title', type: 'text', group: 'Content', default: 'Banner title', field: 'f1' },
    { key: 'body', label: 'Body', type: 'text', group: 'Content', default: 'Supporting copy for this banner.', field: 'f0' },
  ],
  rules: [
    { when: { variant: 'default' }, style: { 'border-left': '', 'background-color': 'color-mix(in srgb, var(--color-primary) 8%, var(--color-surface))' } },
    { when: { variant: 'accent' }, hide: ['icon-cell', 'title', 'link'], style: { 'border-left': '4px solid var(--color-primary)', 'background-color': 'color-mix(in srgb, var(--color-primary) 10%, var(--color-surface))' } },
    { when: { showIcon: false }, hide: ['icon', 'icon-cell'] },
    { when: { showTitle: false }, hide: ['title'] },
    { when: { showLink: false }, hide: ['link'] },
  ],
}

export function emailBannerComponentKit(): { html: string; controls: ComponentControls } {
  return { html: EMAIL_BANNER_MASTER_HTML, controls: EMAIL_BANNER_CONTROLS }
}