/** Keep imported pages small enough for the context window: drop scripts, comments, base64 blobs, heavy SVG, whitespace. */
export function simplifyHtml(html, max = 60000) {
  let h = String(html)
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/data:[^"')\s]{120,}/g, 'data:…')
    .replace(/<svg[\s\S]*?<\/svg>/gi, (m) => (m.length > 600 ? '<svg data-icon></svg>' : m))
    .replace(/\s+/g, ' ')
  if (h.length > max) h = h.slice(0, max) + '\n<!-- …truncated -->'
  return h
}
