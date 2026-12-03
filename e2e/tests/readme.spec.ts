import { test, expect } from '@playwright/test'
import { openFresh, placeSvg } from '../helpers/app'
import { README_DIR, shot } from '../helpers/shot'

// Writes the committed README header image. Skipped in normal runs so CI never
// rewrites a tracked file; refresh it with `make readme-shot`.
test.skip(!process.env.README_SHOT, 'set README_SHOT=1 (make readme-shot)')
test.use({ deviceScaleFactor: 2 })

test('README header screenshot', async ({ page }) => {
  await openFresh(page)
  await placeSvg(page)
  await page.getByRole('button', { name: 'Center on bed' }).click()
  await expect(page.getByRole('button', { name: 'Next: Frame' })).toBeEnabled()
  await page.mouse.move(700, 450) // keep the pointer off the toolbar tooltips
  await shot(page, 'readme-header', { dir: README_DIR })
})
