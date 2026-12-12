import { lum, toHex } from './foundationColor.ts'
import type { Tokens } from './tokens.ts'

function hexLuminance(hex: string): number {
  const h = toHex(hex)
  if (!h || h.length < 7) return 0.5
  return lum(h)
}

/** WCAG contrast ratio between two sRGB hex colors. */
export function contrastRatio(fg: string, bg: string): number {
  const L1 = hexLuminance(fg) + 0.05
  const L2 = hexLuminance(bg) + 0.05
  return L1 > L2 ? L1 / L2 : L2 / L1
}

/** Pick button label color that meets ~4.5:1 on the fill without changing brand primary in Foundation. */
export function emailButtonLabelColor(fill: string, preferredText: string, tokens: Tokens): string {
  const fillHex = toHex(fill) || toHex(tokens.colorPrimary) || '#333333'
  const pref = toHex(preferredText) || toHex(tokens.colorPrimaryText) || '#ffffff'
  if (contrastRatio(pref, fillHex) >= 4.5) return pref
  const dark = toHex(tokens.colorText) || '#16161a'
  const light = '#ffffff'
  if (contrastRatio(dark, fillHex) >= 4.5) return dark
  if (contrastRatio(light, fillHex) >= 4.5) return light
  return hexLuminance(fillHex) > 0.45 ? dark : light
}