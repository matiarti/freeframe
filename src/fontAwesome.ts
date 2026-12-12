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

function fontAwesomeKitId(): string {
  try {
    return (import.meta.env.VITE_FA_KIT || '').trim()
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

/** Captured HTML from local dev may reference /fontawesome; those files are not on Vercel. */
export function rewriteDeployFontAwesomeInHtml(html: string): string {
  if (typeof import.meta !== 'undefined' && import.meta.env?.PROD && html.includes('/fontawesome/')) {
    let out = html.replace(/<link[^>]+href=["']\/fontawesome\/[^"']+["'][^>]*>/gi, '')
    const headTag = fontAwesomeHeadTags()
    if (/<head[\s>]/i.test(out)) {
      if (!out.includes(FONT_AWESOME_CDN) && !out.includes('kit.fontawesome.com')) {
        out = out.replace(/<head(\s[^>]*)?>/i, (m) => `${m}${headTag}`)
      }
    } else if (!out.includes(FONT_AWESOME_CDN)) {
      out = `${headTag}${out}`
    }
    return out
  }
  return html
}

export function fontAwesomeHeadTags(): string {
  const kit = fontAwesomeKitId()
  if (kit) {
    return `<script src="https://kit.fontawesome.com/${encodeURIComponent(kit)}.js" crossorigin="anonymous"></script>`
  }
  // Self-hosted Pro CSS only in local dev; production deploys use CDN unless a kit is configured.
  if (fontAwesomeSelfHosted() && import.meta.env.DEV) {
    return FA_PRO_CSS.map(
      (href) => `<link rel="stylesheet" href="${href}" crossorigin="anonymous">`,
    ).join('')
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