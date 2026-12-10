// Rejects output that escapes the foundation. Returns a list of human-readable problems.
export function validate(html, { strict = true } = {}) {
  const problems = []
  const add = (m) => problems.push(m)

  if (/<script\b/i.test(html)) add('Contains <script>. Use static HTML/CSS only.')
  if (/<link\b|<iframe\b|<object\b|<embed\b/i.test(html)) add('Contains <link>/<iframe>/<object>/<embed>.')
  if (/(src|href)\s*=\s*["']?\s*https?:/i.test(html) || /url\(\s*["']?https?:/i.test(html) || /@import/i.test(html))
    add('References an external resource. Use inline SVG or CSS shapes instead.')

  // Drift mode: only the structural safety rules above; palette, fonts and radius are free.
  if (!strict) return problems

  const hex = html.match(/#[0-9a-fA-F]{3,8}\b/g)
  // ignore fragment-style hrefs like href="#top"
  const realHex = (hex || []).filter((h) => [3, 4, 6, 8].includes(h.length - 1) && !/href\s*=\s*["']#/.test(html.slice(Math.max(0, html.indexOf(h) - 8), html.indexOf(h))))
  if (realHex.length) add(`Hardcoded hex colors: ${[...new Set(realHex)].slice(0, 5).join(', ')}. Use var(--color-*).`)
  if (/\b(rgb|rgba|hsl|hsla|oklch|oklab|lab|lch)\s*\(/i.test(html)) add('Hardcoded rgb()/hsl()/oklch() colors. Use var(--color-*).')

  // every font-family declaration must go through a variable (or inherit)
  const fams = [...html.matchAll(/font-family\s*:\s*([^;"}]+)/gi)].map((m) => m[1].trim())
  const badFam = fams.filter((f) => !/var\(\s*--font-(heading|body)\s*\)|^inherit$/i.test(f))
  if (badFam.length) add(`Hardcoded font-family: ${badFam.slice(0, 3).join(' | ')}. Use var(--font-heading) or var(--font-body).`)

  // non-zero literal radius
  const rad = [...html.matchAll(/border-radius\s*:\s*([^;"}]+)/gi)].map((m) => m[1].trim())
  const badRad = rad.filter((r) => !/var\(|calc\(.*var\(|^0(px)?$|^50%$|^9999px$|^inherit$/i.test(r))
  if (badRad.length) add(`Literal border-radius: ${badRad.slice(0, 3).join(' | ')}. Use var(--radius) (or calc with it).`)

  if (!/<\w+/.test(html)) add('Output contained no HTML.')
  return problems
}

/** Pull the HTML out of a model reply (fenced block or raw). */
export function extractHtml(text) {
  const fenced = text.match(/```(?:html)?\s*\n([\s\S]*?)```/i)
  const raw = (fenced ? fenced[1] : text).trim()
  // we inject our own document shell + :root vars, so keep body content, but rescue <style> from <head>
  const headStyles = (raw.match(/<head[^>]*>([\s\S]*?)<\/head>/i)?.[1].match(/<style[\s\S]*?<\/style>/gi) || []).join('\n')
  const body = raw.match(/<body[^>]*>([\s\S]*?)<\/body>/i)
  let html = body ? body[1].trim() : raw.replace(/<!doctype[^>]*>|<\/?html[^>]*>|<head[\s\S]*?<\/head>/gi, '').trim()
  return (headStyles ? headStyles + '\n' : '') + html
}
