import { expect, type Page } from '@playwright/test'
import { join } from 'node:path'

export const fixture = (name: string) => join(import.meta.dirname, '..', 'fixtures', name)

/** Open the app with an empty bed (the job lives on the server, so clear it first). */
export async function openFresh(page: Page) {
  await page.request.delete('/api/job')
  await page.goto('/')
  await expect(page.getByRole('navigation', { name: 'Tools' })).toBeVisible()
  await expect(page.getByRole('button', { name: /Idle/ })).toBeVisible()
}

/** Import an SVG through the hidden file input and place it on the bed. */
export async function placeSvg(page: Page, name = 'badge.svg') {
  await page.locator('input[type=file]').setInputFiles(fixture(name))
  await page.getByRole('button', { name: 'Place on bed' }).click()
  await expect(page.getByRole('button', { name: 'Next: Frame' })).toBeEnabled()
}

/** Press and hold a button (pointer events) for ms milliseconds. */
export async function hold(page: Page, locator: ReturnType<Page['locator']>, ms = 1200) {
  const box = (await locator.boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.waitForTimeout(ms)
  await page.mouse.up()
}
