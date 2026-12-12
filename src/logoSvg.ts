const MAX_BYTES = 400_000
const UNSAFE_SVG = /<script|<foreignObject|\son\w+\s*=|javascript:/i

export function sanitizeSvgMarkup(markup: string): string | null {
  const t = markup.trim()
  if (!t.startsWith('<svg') || t.length > MAX_BYTES || UNSAFE_SVG.test(t)) return null
  return t
}

export function decodeSvgDataUri(uri: string): string | null {
  if (!/^data:image\/svg\+xml/i.test(uri)) return null
  try {
    const raw = uri.includes(';base64,') ? decodeURIComponent(escape(atob(uri.split(';base64,')[1] || ''))) : decodeURIComponent(uri.slice(uri.indexOf(',') + 1))
    return sanitizeSvgMarkup(raw)
  } catch {
    return null
  }
}