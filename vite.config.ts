import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { viteSingleFile } from 'vite-plugin-singlefile'
import { normalizeFontAwesomeKitId } from './src/fontAwesome.ts'

const root = path.dirname(fileURLToPath(import.meta.url))
const faInstalled = fs.existsSync(path.join(root, 'public/fontawesome/css/fontawesome.min.css'))

export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, root, '')
  const faKit = normalizeFontAwesomeKitId(env.FA_SECRET || '')
  // FA_PRO=1 alone must not enable Pro CSS paths without actual kit or self-hosted files (Vercel has neither).
  const faPro = faInstalled || !!faKit
  const tldrawLicense = (env.VITE_TLDRAW_LICENSE_KEY || env.TLDRAW_LICENSE_KEY || '').trim()
  return {
    plugins: [react(), tailwindcss(), ...(command === 'build' ? [viteSingleFile()] : [])],
    define: {
      'import.meta.env.VITE_FA_PRO': JSON.stringify(faPro ? '1' : ''),
      'import.meta.env.VITE_FA_KIT': JSON.stringify(faKit),
      'import.meta.env.VITE_FA_SELF_HOST': JSON.stringify(faInstalled ? '1' : ''),
      'import.meta.env.VITE_TLDRAW_LICENSE_KEY': JSON.stringify(tldrawLicense),
    },
    // 127.0.0.1 explicitly: the API only listens on loopback IPv4. ws:true carries the live-browser WebSocket.
    server: { proxy: { '/api': { target: 'http://127.0.0.1:8787', ws: true } } },
  }
})
