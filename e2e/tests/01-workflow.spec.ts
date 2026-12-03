import { test, expect } from '@playwright/test'
import { hold, openFresh, placeSvg } from '../helpers/app'
import { shot } from '../helpers/shot'

test.describe.configure({ mode: 'serial' })

test('place, frame and burn a job', async ({ page }) => {
  await openFresh(page)
  await shot(page, '13-plain-bed')

  await test.step('place', async () => {
    await placeSvg(page)
    await expect(page.getByRole('list', { name: 'Steps' }).locator('[aria-current=step]')).toContainText('Place')
    await shot(page, '01-place')
  })

  await test.step('material picker', async () => {
    await page.getByTitle('Material', { exact: true }).click()
    await expect(page.getByRole('dialog', { name: 'Material' })).toBeVisible()
    await shot(page, '02-material-picker')
    await page.keyboard.press('Escape')
    await page.getByRole('dialog', { name: 'Material' }).waitFor({ state: 'hidden' }).catch(() => {})
  })

  await test.step('laser tab', async () => {
    await page.getByRole('button', { name: 'Laser', exact: true }).click()
    await shot(page, '03-laser-tab')
    await page.getByRole('button', { name: 'Job position', exact: true }).click()
  })

  await test.step('frame', async () => {
    await page.getByRole('button', { name: 'Next: Frame' }).click()
    await expect(page.getByText('2 Frame.')).toBeVisible()
    const home = page.getByRole('button', { name: 'Home first' })
    // The head position is unknown on a fresh simulator; the button can appear a moment after the step opens.
    if (await home.waitFor({ timeout: 3000 }).then(() => true, () => false)) await home.click()
    await expect(home).toBeHidden({ timeout: 15_000 })
    await shot(page, '05-frame')
  })

  await test.step('burn', async () => {
    await page.getByRole('button', { name: 'Next: Burn' }).click()
    for (const b of await page.getByRole('group', { name: 'Before you start' }).getByRole('button').all()) await b.click()
    await expect(page.getByText('Hold to start')).toBeVisible()
    await shot(page, '06-burn-checks')
    await expect(page.getByRole('button', { name: 'Hold to start' })).toBeEnabled()
    await hold(page, page.getByRole('button', { name: 'Hold to start' }))
    await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible()
    await page.getByRole('button', { name: 'Pause' }).click()
    await expect(page.getByText('Paused, laser off, position kept')).toBeVisible()
    await shot(page, '07-paused', { mask: [page.locator('.run .pl')] })
    await page.getByRole('button', { name: 'Resume' }).click()
    await expect(page.getByText(/Finished in/)).toBeVisible({ timeout: 60_000 })
    await shot(page, '08-done', { mask: [page.locator('.run .msg').first()] })
  })
})
