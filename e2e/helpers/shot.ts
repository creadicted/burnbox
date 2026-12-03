import type { Locator, Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

const OUT = join(import.meta.dirname, '..', '..', 'docs', 'public', 'screenshots')

/** Save a documentation screenshot as docs/public/screenshots/<name>.png. */
export async function shot(page: Page, name: string, opts: { mask?: Locator[]; locator?: Locator } = {}) {
  mkdirSync(OUT, { recursive: true })
  await page.evaluate(() => document.fonts.ready)
  const target = opts.locator ?? page
  await target.screenshot({ path: join(OUT, `${name}.png`), mask: opts.mask, maskColor: '#26262b', animations: 'disabled' })
}

/** Pre-seed the colour scheme before the app loads. */
export async function useScheme(page: Page, scheme: 'night' | 'day') {
  await page.addInitScript(s => localStorage.setItem('bb-scheme', s), scheme)
}
