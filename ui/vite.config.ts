import { readFileSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// The Go binary embeds the build output. During `npm run dev` the API is
// proxied to a backend started with `go run . -sim`.
const version = readFileSync(new URL('../VERSION', import.meta.url), 'utf8').trim()

export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(version) },
  plugins: [react()],
  build: { outDir: '../internal/server/dist', emptyOutDir: true },
  server: { proxy: { '/api': 'http://localhost:8080' } },
})
