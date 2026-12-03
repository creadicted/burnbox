import { defineConfig } from '@playwright/test'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const PORT = 8081
// A fresh config per run, so the first-run Machine sheet is reproducible.
const dir = process.env.BURNBOX_E2E_DIR ?? mkdtempSync(join(tmpdir(), 'burnbox-e2e-'))

export default defineConfig({
  testDir: './tests',
  fullyParallel: false,
  workers: 1, // one shared simulated machine
  retries: process.env.CI ? 1 : 0,
  forbidOnly: !!process.env.CI,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 1440, height: 860 },
    deviceScaleFactor: 1,
    reducedMotion: 'reduce',
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
  webServer: {
    // Serves the embedded production UI: run `make ui` first.
    command: `go run . -sim -config ${join(dir, 'burnbox.json')} -listen :${PORT}`,
    cwd: '..',
    url: `http://localhost:${PORT}/api/state`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
})
