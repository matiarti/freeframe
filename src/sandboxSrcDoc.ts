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

const ON_ATTR = /^on/i
const JS_URL = /\bjavascript:/i

function sandboxNeedsSanitize(html: string) {
  return (
    /<script\b/i.test(html) ||
    /\s(on[a-z]+|formaction)\s*=/i.test(html) ||
    JS_URL.test(html) ||
    /<iframe\b[^>]*\bsrcdoc\s*=/i.test(html)
  )
}

function stripInteractiveAttrs(el: Element) {
  for (const { name, value } of [...el.attributes]) {
    if (ON_ATTR.test(name) || JS_URL.test(value)) el.removeAttribute(name)
  }
}

/** Sandboxed canvas iframes cannot run script; drop executable markup so the console stays quiet. */
export function stripScriptsForSandbox(html: string): string {
  if (!sandboxNeedsSanitize(html)) return html
  const p = parseFrameHtml(html)
  p.doc.querySelectorAll('script').forEach((n) => n.remove())
  for (const el of p.doc.querySelectorAll('*')) {
    stripInteractiveAttrs(el)
    if (el.tagName === 'IFRAME') {
      const srcdoc = el.getAttribute('srcdoc')
      if (srcdoc) el.setAttribute('srcdoc', stripScriptsForSandbox(srcdoc))
    }
  }
  let out = serializeFrameHtml(p)
  // Fallback for markup the parser mishandles (some captured pages are messy).
  out = out.replace(/<script\b[\s\S]*?<\/script>/gi, '')
  out = out.replace(/\s(on[a-z]+)\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
  return out
}