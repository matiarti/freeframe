import { startServer } from '../server/server.mjs'

let srvPromise

function api() {
  if (!srvPromise) {
    srvPromise = startServer({
      listen: false,
      publicUrl: process.env.PUBLIC_URL || (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : undefined),
    })
  }
  return srvPromise
}

/** Vercel serverless entry: all /api/* routes are rewritten here (see vercel.json). */
export default async (req, res) => {
  const srv = await api()
  srv.emit('request', req, res)
}