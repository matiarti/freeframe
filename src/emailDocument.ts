const PREHEADER_SEL = '[data-pf-part="preheader"], .preheader, [class*="preheader"]'

export function looksLikeEmailHtml(html: string): boolean {
  const s = html.slice(0, 8000).toLowerCase()
  if (s.includes('data-pf-part="preheader"') || s.includes('role="presentation"')) return true
  if ((s.match(/<table/g) || []).length >= 2 && (s.includes('600px') || s.includes('max-width:600') || s.includes('width="600"'))) return true
  return false
}

function parseDoc(html: string) {
  const full = /^\s*(<!doctype|<html)/i.test(html)
  const hadBody = /^\s*<body[\s>]/i.test(html)
  const doc = new DOMParser().parseFromString(
    full ? html : '<!doctype html>' + (hadBody ? html : '<body>' + html),
    'text/html',
  )
  return { doc, full, hadBody }
}

export type EmailDocumentOpts = {
  lang?: string
  preheader?: string
  colorScheme?: 'light' | 'dark' | 'light dark'
}

/** Add lang, color-scheme, charset, and hidden preheader when missing (canvas + import). */
export function ensureEmailDocument(html: string, opts: EmailDocumentOpts = {}): string {
  const trimmed = html.trim()
  if (trimmed && !/^\s*(<!doctype|<html)/i.test(trimmed)) {
    return ensureEmailDocument(`<!doctype html><html><head></head><body>${trimmed}</body></html>`, opts)
  }
  const { doc, full, hadBody } = parseDoc(html)
  const root = doc.documentElement
  const lang = opts.lang || 'en'
  if (!root.getAttribute('lang')) root.setAttribute('lang', lang)

  let head = doc.head
  if (!head && full) {
    head = doc.createElement('head')
    root.insertBefore(head, doc.body)
  }
  if (head) {
    if (!head.querySelector('meta[charset]')) {
      const m = doc.createElement('meta')
      m.setAttribute('charset', 'utf-8')
      head.insertBefore(m, head.firstChild)
    }
    const scheme = opts.colorScheme || 'light dark'
    if (!head.querySelector('meta[name="color-scheme"]')) {
      const m = doc.createElement('meta')
      m.setAttribute('name', 'color-scheme')
      m.setAttribute('content', scheme)
      head.appendChild(m)
    }
    if (!head.querySelector('meta[name="supported-color-schemes"]')) {
      const m = doc.createElement('meta')
      m.setAttribute('name', 'supported-color-schemes')
      m.setAttribute('content', 'light dark')
      head.appendChild(m)
    }
  }

  const body = doc.body
  if (body) {
    const pre = opts.preheader?.trim()
    const existing = body.querySelector(PREHEADER_SEL)
    if (pre && !existing) {
      const td = doc.createElement('div')
      td.setAttribute('data-pf-part', 'preheader')
      td.setAttribute('style', 'display:none;max-height:0;overflow:hidden;mso-hide:all;font-size:1px;line-height:1px;max-width:0;opacity:0')
      td.textContent = pre
      body.insertBefore(td, body.firstChild)
    }
  }

  if (full) return '<!doctype html>\n' + root.outerHTML
  if (hadBody) return doc.head.innerHTML + doc.body.outerHTML
  return doc.body.innerHTML
}

/** Imported/pasted email HTML: document shell + optional body-only normalize. */
export function normalizeImportedEmailHtml(html: string, sizePreset?: string): string {
  const trimmed = html.trim()
  if (!trimmed) return trimmed
  const email = sizePreset === 'email' || looksLikeEmailHtml(trimmed)
  if (!email) return trimmed
  return ensureEmailDocument(trimmed, { lang: 'en', colorScheme: 'light dark' })
}