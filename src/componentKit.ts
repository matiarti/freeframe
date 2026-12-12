import type { ComponentControls } from './componentVariants'

export type ComponentKitKind = 'button' | 'featured-icon' | 'email-banner' | 'email-button' | 'email-shell'

function parseBody(html: string) {
  return new DOMParser().parseFromString('<!doctype html><body>' + html + '</body>', 'text/html')
}

function looksLikeButtonMarkup(doc: Document): boolean {
  if (doc.querySelector('a[data-pf-root], button[data-pf-root]')) return true
  if (doc.querySelector('[data-pf-part="spinner"]')) return true
  const interactive = doc.querySelector('a[href], button')
  if (interactive?.querySelector('[data-pf-field]')) return true
  const root = doc.body.firstElementChild
  if (root && /^(A|BUTTON)$/i.test(root.tagName) && root.querySelector('[data-pf-field]')) return true
  return false
}

function looksLikeEmailBannerMarkup(doc: Document): boolean {
  if (doc.querySelector('[data-pf-part="title"], [data-pf-part="link"]')) return true
  if (doc.querySelector('[data-pf-root]') && doc.querySelector('table') && doc.querySelector('[data-pf-field]')) return true
  return false
}

export function inferComponentKitKind(html: string, name: string): ComponentKitKind | null {
  const n = name.toLowerCase().replace(/\s+/g, '-')
  if (/button/.test(n)) return 'button'
  if (/email[-_]?banner|\bbanner\b/.test(n) && !/button/.test(n)) return 'email-banner'
  if (/email[-_]?button|email[-_]?cta/.test(n)) return 'email-button'
  if (/email[-_]?shell/.test(n)) return 'email-shell'
  if (/featured[-_]?icon|email[-_]?icon|icon[-_]?badge|icon[-_]?circle/.test(n)) return 'featured-icon'

  const doc = parseBody(html)
  if (doc.querySelector('a[data-pf-part="cta"]')) return 'email-button'
  if (doc.querySelector('[data-pf-part="preheader"]') && doc.querySelector('[data-pf-part="footer"]')) return 'email-shell'
  if (looksLikeEmailBannerMarkup(doc)) return 'email-banner'
  if (looksLikeButtonMarkup(doc)) return 'button'

  const root = doc.body.firstElementChild
  if (!root) return null
  const circleHost =
    doc.querySelector('[style*="border-radius:50%"], [style*="border-radius: 50%"]') ||
    doc.querySelector('[style*="border-radius:9999"], [style*="border-radius: 9999"]')
  const host = circleHost ?? root
  if (host.querySelector('svg, [data-pf-part="icon"], i[class*="fa-"]')) return 'featured-icon'
  return null
}

export function controlPreset(controls: ComponentControls | undefined): ComponentKitKind | null {
  if (!controls) return null
  if (
    controls.preset === 'button' ||
    controls.preset === 'featured-icon' ||
    controls.preset === 'email-banner' ||
    controls.preset === 'email-button' ||
    controls.preset === 'email-shell'
  ) {
    return controls.preset
  }
  const variant = controls.props.find((p) => p.key === 'variant' && p.type === 'enum')
  if (variant && 'options' in variant && variant.options.includes('accent')) return 'email-banner'
  if (variant && 'options' in variant && variant.options.includes('primary')) return 'button'
  if (controls.props.some((p) => p.key === 'tone')) return 'featured-icon'
  return null
}

export function controlsMismatch(html: string, name: string, controls: ComponentControls | undefined): boolean {
  const want = inferComponentKitKind(html, name)
  if (!want || !controls) return false
  const have = controlPreset(controls)
  return have != null && have !== want
}

export function findFeaturedIconRoot(doc: Document): HTMLElement | null {
  const marked = doc.body.querySelector('[data-pf-root]') as HTMLElement | null
  if (marked) return marked
  const svg = doc.body.querySelector('svg')
  if (svg) {
    let el: HTMLElement | null = svg.parentElement
    while (el && el !== doc.body) {
      const st = el.getAttribute('style') || ''
      if (/border-radius:\s*50%|border-radius:\s*9999|width:\s*4[068]px|width:\s*56px/.test(st)) return el
      el = el.parentElement
    }
    return svg.parentElement as HTMLElement
  }
  const icon = doc.body.querySelector('[data-pf-part="icon"], i[class*="fa-"]') as HTMLElement | null
  if (icon) return (icon.closest('[data-pf-root]') as HTMLElement) || (icon.parentElement as HTMLElement)
  return doc.body.firstElementChild as HTMLElement | null
}

export function mergeFeaturedIconKitParts(html: string, kitHtml: string): string {
  const doc = parseBody(html)
  const kitDoc = parseBody(kitHtml)
  const kitIcon = kitDoc.body.querySelector('[data-pf-part="icon"]')
  const root = findFeaturedIconRoot(doc)
  if (!root || !kitIcon) return html
  root.setAttribute('data-pf-root', '1')

  let icon = root.querySelector('[data-pf-part="icon"]') as HTMLElement | null
  const svg = root.querySelector('svg')
  if (svg && !icon) {
    const node = kitIcon.cloneNode(true) as HTMLElement
    node.style.removeProperty('display')
    node.hidden = false
    svg.replaceWith(node)
    icon = node
  } else if (!icon) {
    const node = kitIcon.cloneNode(true) as HTMLElement
    node.style.removeProperty('display')
    node.hidden = false
    root.appendChild(node)
    icon = node
  } else if (icon.tagName !== 'I') {
    icon.replaceWith(kitIcon.cloneNode(true))
  } else {
    if (icon.hasAttribute('hidden')) icon.removeAttribute('hidden')
    icon.hidden = false
    icon.style.setProperty('display', 'inline-block')
  }
  root.querySelectorAll('svg').forEach((s) => {
    if (s.closest('[data-pf-part="icon"]')) return
    if (root.contains(s)) s.remove()
  })
  return doc.body.innerHTML
}

export function findEmailBannerRoot(doc: Document): HTMLElement | null {
  const marked = doc.body.querySelector('[data-pf-root]') as HTMLElement | null
  if (marked) return marked
  const field = doc.body.querySelector('[data-pf-field]') as HTMLElement | null
  if (field) {
    let el: HTMLElement | null = field
    while (el && el !== doc.body) {
      const st = el.getAttribute('style') || ''
      if (el.tagName === 'TD' || (el.tagName === 'DIV' && /background/i.test(st))) return el
      el = el.parentElement
    }
    return field.parentElement as HTMLElement
  }
  return doc.body.firstElementChild as HTMLElement | null
}

export function mergeEmailBannerKitParts(html: string, kitHtml: string): string {
  const doc = parseBody(html)
  const kitDoc = parseBody(kitHtml)
  const root = findEmailBannerRoot(doc)
  if (!root) return html
  root.setAttribute('data-pf-root', '1')
  for (const part of ['icon-cell', 'icon', 'title', 'link'] as const) {
    const template = kitDoc.body.querySelector(`[data-pf-part="${part}"]`)
    if (!template) continue
    let existing = root.querySelector(`[data-pf-part="${part}"]`) as HTMLElement | null
    if (!existing && part === 'icon') {
      const fa = root.querySelector('i[class*="fa-"]') as HTMLElement | null
      if (fa) {
        fa.setAttribute('data-pf-part', 'icon')
        existing = fa
      }
    }
    if (!existing) root.insertBefore(template.cloneNode(true), root.firstChild)
  }
  return doc.body.innerHTML
}

export function mergeEmailButtonKitParts(html: string, kitHtml: string): string {
  const doc = parseBody(html)
  const label =
    doc.body.querySelector('[data-pf-field="f0"]')?.textContent?.trim() ||
    doc.body.querySelector('[data-pf-root]')?.textContent?.trim() ||
    'Button label'
  const kitDoc = parseBody(kitHtml)
  const field = kitDoc.body.querySelector('[data-pf-field="f0"]')
  if (field) field.textContent = label
  return kitDoc.body.innerHTML
}