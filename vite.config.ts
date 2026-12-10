import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

export default defineConfig({
  plugins: [react(), tailwindcss(), viteSingleFile()],
  // 127.0.0.1 explicitly: the API only listens on loopback IPv4. ws:true carries the live-browser WebSocket.
  server: { proxy: { '/api': { target: 'http://127.0.0.1:8787', ws: true } } },
})
