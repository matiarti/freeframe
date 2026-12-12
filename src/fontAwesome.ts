/** Font Awesome — free CDN by default; Pro via self-hosted files or Kit (see .env). */
export const FONT_AWESOME_CDN =
  'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.2/css/all.min.css'

const FA_SELF_HOST = '/fontawesome'
const FA_PRO_CSS = [
  `${FA_SELF_HOST}/css/fontawesome.min.css`,
  `${FA_SELF_HOST}/css/solid.min.css`,
  `${FA_SELF_HOST}/css/regular.min.css`,
  `${FA_SELF_HOST}/css/light.min.css`,
  `${FA_SELF_HOST}/css/thin.min.css`,
  `${FA_SELF_HOST}/css/duotone.min.css`,
  `${FA_SELF_HOST}/css/brands.min.css`,
] as const

export const BUTTON_FA_ICONS = [
  'arrow-right',
  'check',
  'user',
  'envelope',
  'calendar-days',
  'phone',
  'heart',
  'star',
  'lock',
  'chevron-right',
] as const

export type ButtonFaIcon = (typeof BUTTON_FA_ICONS)[number]

export const FA_ICON_STYLES = [
  { value: 'regular', label: 'Regular', className: 'fa-regular' },
  { value: 'solid', label: 'Solid', className: 'fa-solid' },
  { value: 'light', label: 'Light', className: 'fa-light' },
  { value: 'thin', label: 'Thin', className: 'fa-thin' },
  { value: 'duotone', label: 'Duotone', className: 'fa-duotone' },
  { value: 'brands', label: 'Brands', className: 'fa-brands' },
] as const

export type FaIconStyle = (typeof FA_ICON_STYLES)[number]['value']

export const DEFAULT_FA_ICON_STYLE: FaIconStyle = 'regular'

const STYLE_CLASS = new Map(FA_ICON_STYLES.map((s) => [s.value, s.className]))

const FA6_ICON_ALIASES: Record<string, string> = {
  home: 'house',
  'house-damage': 'house-chimney-crack',
  times: 'xmark',
  close: 'xmark',
  remove: 'xmark',
  cog: 'gear',
  cogs: 'gears',
  'envelope-o': 'envelope',
  'file-text': 'file-lines',
  'file-text-o': 'file-lines',
  calendar: 'calendar-days',
  'calendar-o': 'calendar-days',
}

/** Free CDN only — tiny Regular subset (FA 6.5.x `unicode-range` on fa-regular-400). */
const FREE_CDN_REGULAR_SLUGS = new Set([
  'arrows',
  'arrows-left-right',
  'arrows-v',
  'chart-bar',
  'compress',
  'diamond',
  'exchange',
  'expand',
  'external-link',
  'facebook',
  'globe',
  'level-down',
  'level-up',
  'lira-sign',
  'long-arrow-down',
  'long-arrow-left',
  'long-arrow-right',
  'long-arrow-up',
  'map-marker',
  'message',
  'mobile-button',
  'money-bill',
  'rupee',
  'sign-in',
  'sign-out',
  'sort-alpha-up',
  'sort-amount-down',
  'sort-amount-up',
  'sort-numeric-up',
  'square-arrow-up-right',
  'tablet-button',
  'tasks',
  'trash',
  'unlock-keyhole',
  'up-down-left-right',
  'wand-magic',
])

function readViteFlag(v: string | undefined): boolean {
  return v === '1' || v === 'true'
}

/** True when Vite was built with Pro self-host and/or FA_SECRET kit. */
export function fontAwesomeUsesPro(): boolean {
  try {
    return readViteFlag(import.meta.env.VITE_FA_PRO)
  } catch {
    return false
  }
}

/** Kit code from fontawesome.com/kits (e.g. `a1b2c3d4e5`) — not a license UUID or API token. */
export function normalizeFontAwesomeKitId(raw: string): string {
  const id = raw.trim()
  if (!id) return ''
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(id)) return ''
  if (!/^[a-z0-9]{6,24}$/i.test(id)) return ''
  return id
}

function fontAwesomeKitId(): string {
  try {
    return normalizeFontAwesomeKitId(import.meta.env.VITE_FA_KIT || '')
  } catch {
    return ''
  }
}

function fontAwesomeSelfHosted(): boolean {
  try {
    return readViteFlag(import.meta.env.VITE_FA_SELF_HOST)
  } catch {
    return false
  }
}

const FA_LINKED_IN_HTML =
  /kit\.fontawesome\.com|cdnjs\.cloudflare\.com\/ajax\/libs\/font-awesome|<link[^>]+href=["']\/fontawesome\//i

/** Imported / captured HTML that expects Font Awesome (classes or common email `.ico` hooks). */
export function htmlUsesFontAwesome(html: string): boolean {
  return (
    /\bfa-(solid|regular|light|thin|duotone|brands|sharp)\b|\bfa[srldb]?\s+fa-/i.test(html) ||
    /font\s*awesome/i.test(html) ||
    /\bclass=["'][^"']*\bico\b/i.test(html)
  )
}

function injectFontAwesomeHead(html: string, headTag: string): string {
  if (/<head[\s>]/i.test(html)) {
    return html.replace(/<head(\s[^>]*)?>/i, (m) => `${m}${headTag}`)
  }
  return `<!doctype html><html><head><meta charset="utf-8">${headTag}</head><body>${html}</body></html>`
}

/** Strip dead self-host links on deploy; inject kit/CDN when markup still needs FA. */
export function prepareFrameFontAwesome(html: string, opts?: { allowScripts?: boolean }): string {
  const allowScripts = opts?.allowScripts ?? true
  let out = html
  if (typeof import.meta !== 'undefined' && import.meta.env?.PROD && out.includes('/fontawesome/')) {
    out = out.replace(/<link[^>]+href=["']\/fontawesome\/[^"']+["'][^>]*>/gi, '')
  }
  if (!htmlUsesFontAwesome(out) || FA_LINKED_IN_HTML.test(out)) return out
  return injectFontAwesomeHead(out, fontAwesomeHeadTags({ allowScripts }))
}

/** @deprecated Use prepareFrameFontAwesome */
export function rewriteDeployFontAwesomeInHtml(html: string): string {
  return prepareFrameFontAwesome(html)
}

export function fontAwesomeHeadTags(opts?: { allowScripts?: boolean }): string {
  const allowScripts = opts?.allowScripts ?? true
  // Local dev: self-hosted Pro wins over kit (kit env is mainly for production builds).
  if (fontAwesomeSelfHosted() && import.meta.env.DEV) {
    return FA_PRO_CSS.map(
      (href) => `<link rel="stylesheet" href="${href}" crossorigin="anonymous">`,
    ).join('')
  }
  const kit = fontAwesomeKitId()
  if (kit && allowScripts) {
    return `<script src="https://kit.fontawesome.com/${encodeURIComponent(kit)}.js" crossorigin="anonymous"></script>`
  }
  if (kit && !allowScripts) {
    return `<link rel="stylesheet" href="${FONT_AWESOME_CDN}" crossorigin="anonymous" referrerpolicy="no-referrer">`
  }
  return `<link rel="stylesheet" href="${FONT_AWESOME_CDN}" crossorigin="anonymous" referrerpolicy="no-referrer">`
}

export function normalizeIconSlug(iconName: string): string {
  let slug = iconName.trim()
  slug = slug.replace(/^(fa-solid|fa-regular|fa-light|fa-thin|fa-brands|fa-duotone)\s+fa-/, '')
  slug = slug.replace(/^fa-/, '').replace(/\s+/g, '')
  slug = FA6_ICON_ALIASES[slug] ?? slug
  return slug || 'arrow-right'
}

export function resolveFaIconStyle(style: string | undefined, iconName: string): FaIconStyle {
  const slug = normalizeIconSlug(iconName)
  const requested = (FA_ICON_STYLES.some((s) => s.value === style) ? style : DEFAULT_FA_ICON_STYLE) as FaIconStyle
  if (fontAwesomeUsesPro()) return requested
  if (requested === 'brands') return 'brands'
  if (requested === 'regular') return FREE_CDN_REGULAR_SLUGS.has(slug) ? 'regular' : 'solid'
  if (requested === 'light' || requested === 'thin' || requested === 'duotone') return 'solid'
  return requested
}

export function faIconClass(style: string | undefined, iconName: string): string {
  const resolved = resolveFaIconStyle(style, iconName)
  const family = STYLE_CLASS.get(resolved)!
  return `${family} fa-${normalizeIconSlug(iconName)}`
}

export function faIconMarkup(style: string | undefined, iconName: string): string {
  return `<i class="${faIconClass(style, iconName)}"></i>`
}

export function faIconUsesSolidFallback(style: string | undefined, iconName: string): boolean {
  if (fontAwesomeUsesPro()) return false
  const slug = normalizeIconSlug(iconName)
  const requested = (FA_ICON_STYLES.some((s) => s.value === style) ? style : DEFAULT_FA_ICON_STYLE) as FaIconStyle
  return requested === 'regular' && !FREE_CDN_REGULAR_SLUGS.has(slug)
}

/** @deprecated Use faIconClass('solid', name) */
export function faSolidClass(iconName: string): string {
  return faIconClass('solid', iconName)
}