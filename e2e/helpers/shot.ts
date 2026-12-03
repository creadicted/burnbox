import type { Locator, Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

const OUT = join(import.meta.dirname, '..', '..', 'docs', 'public', 'screenshots')

/** Save a documentation screenshot as docs/public/screenshots/<name>.png (or into opts.dir). */
export async function shot(page: Page, name: string, opts: { mask?: Locator[]; locator?: Locator; dir?: string } = {}) {
  const out = opts.dir ?? OUT
  mkdirSync(out, { recursive: true })
  await page.evaluate(() => document.fonts.ready)
  const target = opts.locator ?? page
  await target.screenshot({ path: join(out, `${name}.png`), mask: opts.mask, maskColor: '#26262b', animations: 'disabled' })
}

/** Pre-seed the colour scheme before the app loads. */
export async function useScheme(page: Page, scheme: 'night' | 'day') {
  await page.addInitScript(s => localStorage.setItem('bb-scheme', s), scheme)
}

/** The one screenshot that is committed (README header). */
export const README_DIR = join(import.meta.dirname, '..', '..', 'docs', 'assets')
