import type { Tokens } from './tokens.ts'
import { tokensToCss } from './tokens.ts'

const VAR_MAP: Record<string, string> = {}

function buildVarMap(tokens: Tokens) {
  VAR_MAP['--color-bg'] = tokens.colorBg
  VAR_MAP['--color-surface'] = tokens.colorSurface
  VAR_MAP['--color-text'] = tokens.colorText
  VAR_MAP['--color-muted'] = tokens.colorMuted
  VAR_MAP['--color-primary'] = tokens.colorPrimary
  VAR_MAP['--color-primary-text'] = tokens.colorPrimaryText
  if (tokens.colorEmailButtonFill) VAR_MAP['--color-email-button-fill'] = tokens.colorEmailButtonFill
  VAR_MAP['--color-border'] = tokens.colorBorder
  VAR_MAP['--font-heading'] = tokens.fontHeading
  VAR_MAP['--font-body'] = tokens.fontBody
  VAR_MAP['--radius'] = `${tokens.radius}px`
  VAR_MAP['--space'] = `${tokens.space}px`
  VAR_MAP['--font-size'] = `${tokens.baseSize}px`
}

function resolveCalc(expr: string, tokens: Tokens): string {
  let s = expr
  const space = tokens.space
  const radius = tokens.radius
  s = s.replace(/calc\(var\(--space\)\s*\*\s*([\d.]+)\)/gi, (_, n) => `${Math.round(space * Number(n))}px`)
  s = s.replace(/calc\(var\(--radius\)\s*\*\s*([\d.]+)\)/gi, (_, n) => `${Math.round(radius * Number(n))}px`)
  s = s.replace(/var\(--space\)/gi, `${space}px`)
  s = s.replace(/var\(--radius\)/gi, `${radius}px`)
  s = s.replace(/var\(--font-size\)/gi, `${tokens.baseSize}px`)
  for (const [k, v] of Object.entries(VAR_MAP)) {
    s = s.split(`var(${k})`).join(v)
  }
  return s
}

function inlineStyleValue(style: string, tokens: Tokens): string {
  buildVarMap(tokens)
  let out = style
  out = out.replace(/color-mix\([^)]+\)/gi, (m) => {
    if (m.includes('var(--color-primary)') && m.includes('var(--color-surface)')) return tokens.colorBg
    if (m.includes('var(--color-primary)')) return tokens.colorPrimary
    return m
  })
  out = resolveCalc(out, tokens)
  return out.replace(/\s+/g, ' ').trim()
}

/** Replace var()/calc() token usage in inline `style` attributes (send-friendly subset). */
export function inlineFoundationInHtml(html: string, tokens: Tokens): string {
  buildVarMap(tokens)
  const doc = new DOMParser().parseFromString(
    /^\s*<html/i.test(html) ? html : '<!doctype html><body>' + html + '</body>',
    'text/html',
  )
  doc.querySelectorAll('[style]').forEach((el) => {
    const s = el.getAttribute('style')
    if (s && /var\(--|calc\(/.test(s)) el.setAttribute('style', inlineStyleValue(s, tokens))
  })
  if (/^\s*<html/i.test(html)) return '<!doctype html>\n' + doc.documentElement.outerHTML
  return doc.body.innerHTML
}

export function stripClassHooks(doc: Document) {
  doc.querySelectorAll('style').forEach((el) => {
    if (!el.textContent?.includes('data-pf')) el.remove()
  })
  doc.querySelectorAll('[class]').forEach((el) => {
    const c = el.getAttribute('class') || ''
    if (/^(wrap|card|foot|header)\b/.test(c) || c.includes('email-')) el.removeAttribute('class')
  })
}

/** Minimal send export: inline styles, drop class-based layout CSS when possible. */
export function prepareEmailSendHtml(html: string, tokens: Tokens): string {
  let out = inlineFoundationInHtml(html, tokens)
  const doc = new DOMParser().parseFromString(
    /^\s*<html/i.test(out) ? out : '<!doctype html><body>' + out + '</body>',
    'text/html',
  )
  stripClassHooks(doc)
  const headStyle = doc.createElement('style')
  headStyle.textContent = tokensToCss(tokens).replace(/\[data-pf-comp\][^{]+{[^}]+}/g, '')
  if (!doc.head) doc.documentElement.insertBefore(doc.createElement('head'), doc.body)
  if (!doc.head.querySelector('style[data-pf-email]')) {
    headStyle.setAttribute('data-pf-email', '1')
    doc.head.appendChild(headStyle)
  }
  if (/^\s*<html/i.test(out)) return '<!doctype html>\n' + doc.documentElement.outerHTML
  return doc.body.innerHTML
}