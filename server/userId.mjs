import crypto from 'node:crypto'

/** Same OAuth account → same id on every server instance (needed for ephemeral SQLite on Vercel). */
export function stableUserId(provider, providerId) {
  const h = crypto.createHash('sha256').update(`${provider}\0${String(providerId)}`).digest('hex')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(12, 15)}-${'89ab'[parseInt(h[15], 16) % 4]}${h.slice(16, 19)}-${h.slice(19, 31)}`
}