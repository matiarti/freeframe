// Turns the asset list found in a page into small, self-contained pieces the canvas can reuse:
//  - photos / images -> tiny WebP thumbnails (data URIs), downloaded with the browser's own cookies and shrunk in a scratch page
//  - icons (inline SVG) -> kept as the real vector markup
// The AI never sees the pixels: it references them by id ({{a:ID}} / {{svg:ID}}) and the canvas swaps the real data in.
const MAX_SIDE = 128, QUALITY = 0.6, MAX_BYTES = 3_000_000, PER_ASSET_CHARS = 14_000, TOTAL_CHARS = 700_000

const SHRINK = async ({ uri, maxW, maxH, type, q }) => {
  const img = new Image()
  img.src = uri
  await img.decode()
  const nw = img.naturalWidth || 128, nh = img.naturalHeight || 128
  const k = Math.min(1, maxW / nw, maxH / nh)
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(nw * k)); c.height = Math.max(1, Math.round(nh * k))
  const g = c.getContext('2d')
  if (type === 'image/jpeg') { g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height) }
  g.drawImage(img, 0, 0, c.width, c.height)
  return { uri: c.toDataURL(type, q), w: nw, h: nh }
}

const mimeOf = (headers, url) => {
  const h = String(headers['content-type'] || '').split(';')[0].trim().toLowerCase()
  if (/^image\//.test(h)) return h
  if (/\.svg(\?|$)/i.test(url)) return 'image/svg+xml'
  return /\.png(\?|$)/i.test(url) ? 'image/png' : /\.webp(\?|$)/i.test(url) ? 'image/webp' : /\.gif(\?|$)/i.test(url) ? 'image/gif' : 'image/jpeg'
}

/** Shrinks any image data URI inside a scratch page. Returns a data URI (or null). */
export async function shrinkUri(scratch, uri, opts) {
  try { return await scratch.evaluate(SHRINK, { maxW: MAX_SIDE, maxH: MAX_SIDE, type: 'image/webp', q: QUALITY, ...opts, uri }) } catch { return null }
}

/**
 * raw: assets from flattenPage. ctx: the Playwright browser context (shares the page's cookies, so logged-in images work).
 * Never throws; whatever cannot be fetched in time is simply left out (the captured frame itself still shows it).
 */
export async function packAssets(ctx, raw, { budgetMs = 7000, scratch: given } = {}) {
  const out = []
  let chars = 0
  const scratch = given || (await ctx.newPage())
  const own = !given
  const deadline = Date.now() + budgetMs
  try {
    if (own) await scratch.setContent('<!doctype html><body></body>')
    const keep = (a) => { const n = JSON.stringify(a).length; if (chars + n > TOTAL_CHARS) return; chars += n; out.push(a) }
    for (const a of raw.filter((r) => r.kind === 'svg')) keep({ id: a.id, kind: 'svg', markup: a.markup, w: a.w, h: a.h, name: a.name, family: a.family })

    const imgs = raw.filter((r) => r.kind === 'img')
    let i = 0
    const worker = async () => {
      while (i < imgs.length && Date.now() < deadline) {
        const a = imgs[i++]
        try {
          let uri, mime
          if (/^data:image\//i.test(a.url)) { uri = a.url; mime = a.url.slice(5, a.url.indexOf(';')) }
          else if (/^https?:/i.test(a.url)) {
            const r = await ctx.request.get(a.url, { timeout: 3500, maxRedirects: 3 })
            if (!r.ok()) continue
            const body = await r.body()
            if (body.length > MAX_BYTES) continue
            mime = mimeOf(r.headers(), a.url)
            uri = `data:${mime};base64,${body.toString('base64')}`
          } else continue
          if (uri.length > PER_ASSET_CHARS * 100) continue
          // tiny rasters and small SVG files are already small; everything else is shrunk
          const small = uri.length < 4000 && !/svg/.test(mime)
          const shrunk = small ? { uri } : await shrinkUri(scratch, uri, {})
          if (shrunk && shrunk.uri.length <= PER_ASSET_CHARS) keep({ id: a.id, kind: 'img', uri: shrunk.uri, w: a.w, h: a.h, name: a.name })
        } catch { /* skip this one */ }
      }
    }
    await Promise.all([worker(), worker(), worker(), worker(), worker(), worker()])
  } finally { if (own) await scratch.close().catch(() => {}) }
  return out
}
