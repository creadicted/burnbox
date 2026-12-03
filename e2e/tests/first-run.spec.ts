import { test, expect } from '@playwright/test'
import { shot } from '../helpers/shot'

// -sim marks the machine as set up, so the first-run wizard title is not reachable;
// open the Machine sheet from the machine chip instead.
test('Machine sheet opens from the top bar', async ({ page }) => {
  await page.goto('/')
  await page.getByTitle('Machine', { exact: true }).click()
  await expect(page.getByText('Machine', { exact: true }).first()).toBeVisible()
  // controller checks show "…" until the simulator answers
  await expect(page.getByText('…', { exact: true })).toHaveCount(0)
  await shot(page, '09-machine')
})
