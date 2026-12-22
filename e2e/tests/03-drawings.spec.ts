import { test, expect } from '@playwright/test'
import { openFresh, placeSvg } from '../helpers/app'
import { shot } from '../helpers/shot'

test('save a drawing on the Pi, reopen, rename, export and delete it', async ({ page }) => {
  await openFresh(page)
  await placeSvg(page)

  await page.getByRole('button', { name: 'Drawings saved on the Pi' }).click()
  const sheet = page.getByRole('dialog', { name: 'Drawings' })
  await expect(sheet.getByText('No drawings yet')).toBeVisible()
  await sheet.getByRole('button', { name: 'Save current' }).click()
  await expect(sheet.getByRole('button', { name: /^Open badge/i }).first()).toBeVisible()
  await shot(page, '14-drawings')

  await sheet.getByRole('button', { name: /^Rename/ }).click()
  await sheet.getByLabel('Drawing name').fill('Name tag')
  await page.keyboard.press('Enter')
  await expect(sheet.getByText('Name tag')).toBeVisible()

  const download = page.waitForEvent('download')
  await sheet.getByRole('link', { name: 'Export Name tag' }).click()
  expect((await download).suggestedFilename()).toBe('name-tag.svg')

  // Reload: the drawing is still there and opens on the workspace.
  await page.reload()
  await page.getByRole('button', { name: 'Drawings saved on the Pi' }).click()
  await page.getByRole('dialog', { name: 'Drawings' }).getByRole('button', { name: 'Open', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Name tag' })).toBeVisible()
  await page.getByRole('button', { name: 'Place on bed' }).click()
  await expect(page.getByRole('button', { name: 'Next: Frame' })).toBeEnabled()

  await page.getByRole('button', { name: 'Drawings saved on the Pi' }).click()
  await sheet.getByRole('button', { name: 'Delete Name tag' }).click()
  await sheet.getByRole('button', { name: /^Delete Name tag\?/ }).click()
  await expect(sheet.getByText('No drawings yet')).toBeVisible()
})
