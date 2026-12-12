import { startServer } from '../server/server.mjs'

let srv

function api() {
  if (!srv) {
    srv = startServer({
      listen: false,
      publicUrl: process.env.PUBLIC_URL || (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : undefined),
    })
  }
  return srv
}

/** Vercel serverless entry: all /api/* routes are rewritten here (see vercel.json). */
export default (req, res) => api().emit('request', req, res)