import type { Logo } from './logos.ts'
import { decodeSvgDataUri } from './logoSvg.ts'

/** Rasterize SVG logo data URI to PNG for email clients that ignore SVG (browser only). */
export async function rasterizeLogoDataUri(uri: string, w: number, h: number): Promise<string | null> {
  if (!uri.startsWith('data:image/svg')) return null
  if (typeof document === 'undefined') return null
  const svgText = decodeSvgDataUri(uri)
  if (!svgText) return null
  const blob = new Blob([svgText], { type: 'image/svg+xml' })
  const url = URL.createObjectURL(blob)
  try {
    const img = new Image()
    await new Promise<void>((res, rej) => {
      img.onload = () => res()
      img.onerror = () => rej(new Error('svg load'))
      img.src = url
    })
    const cw = Math.max(1, Math.min(800, w || img.naturalWidth || 120))
    const ch = Math.max(1, Math.min(400, h || img.naturalHeight || 32))
    const canvas = document.createElement('canvas')
    canvas.width = cw
    canvas.height = ch
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    ctx.drawImage(img, 0, 0, cw, ch)
    return canvas.toDataURL('image/png')
  } catch {
    return null
  } finally {
    URL.revokeObjectURL(url)
  }
}

export async function logoUriForEmailSend(logo: Logo | null, appearance: 'light' | 'dark'): Promise<string | null> {
  if (!logo) return null
  if (logo.kind === 'raster') {
    const uri = appearance === 'dark' && logo.darkDataUri ? logo.darkDataUri : logo.dataUri
    return uri.startsWith('data:image/png') || uri.startsWith('data:image/jpeg') ? uri : uri
  }
  const uri = appearance === 'dark' && logo.darkDataUri ? logo.darkDataUri : logo.dataUri
  const png = await rasterizeLogoDataUri(uri, logo.w, logo.h)
  return png || uri
}

export function swapLogoPlaceholdersForRaster(html: string, pngUri: string): string {
  let out = html.replace(/\{\{\s*logo\s*\}\}/gi, pngUri)
  out = out.replace(/src="data:image\/svg\+xml[^"]+"/gi, `src="${pngUri}"`)
  return out
}