import { test, expect } from '@playwright/test'
import { openFresh, placeSvg } from '../helpers/app'
import { shot, useScheme } from '../helpers/shot'

test('edit an operation', async ({ page }) => {
  await openFresh(page)
  await placeSvg(page)
  await page.getByRole('button', { name: 'Edit', exact: true }).first().click()
  await expect(page.getByLabel('Power').first()).toBeVisible()
  await shot(page, '04-edit-operation')
})

test('settings guide: basics and test grid', async ({ page }) => {
  await openFresh(page)
  await page.getByRole('button', { name: 'Settings guide' }).click()
  await expect(page.getByRole('tab', { name: /Basics/ })).toHaveAttribute('aria-selected', 'true')
  await shot(page, '10-guide-basics')
  await page.getByRole('tab', { name: /Test grid/ }).click()
  await expect(page.getByRole('group', { name: 'Grid type' }).or(page.getByLabel('Grid type'))).toBeVisible()
  await shot(page, '11-guide-test-grid')
})

test('materials sheet', async ({ page }) => {
  await openFresh(page)
  await page.getByRole('button', { name: 'Edit materials' }).click()
  await expect(page.getByRole('button', { name: 'New material' })).toBeVisible()
  await shot(page, '14-materials')
})

test('workshop (day) scheme', async ({ page }) => {
  await useScheme(page, 'day')
  await openFresh(page)
  await placeSvg(page)
  await expect(page.locator('html')).toHaveAttribute('data-scheme', 'day')
  await shot(page, '12-workshop-scheme')
})

test('test grid: place round 1, pick a square on the bed, refine into round 2', async ({ page }) => {
  await openFresh(page)
  await page.getByRole('button', { name: 'Settings guide' }).click()
  await page.getByRole('tab', { name: /Test grid/ }).click()
  await page.getByLabel('Label power').fill('55')
  await page.getByLabel('Label power').press('Enter')
  await page.getByRole('button', { name: 'Burn test grid' }).click()
  // Round 1 is loaded and the guide closes: the inspector has the test grid panel.
  await expect(page.getByText('Test grid, round 1')).toBeVisible()
  // The labels were set to 55 %: S550 of 1000.
  expect(await (await page.request.get('/api/job/gcode')).text()).toContain('S550')
  await page.locator('svg rect.vec.engrave').nth(12).click() // the middle square
  await expect(page.getByLabel('Picked square')).toContainText('35 %')
  await page.getByRole('button', { name: 'Refine around it' }).click()
  await expect(page.getByText('Test grid, round 2')).toBeVisible()
  await shot(page, '15-test-grid-round-2')
  // Starting over goes after the boards, as round 1 again.
  await page.getByRole('button', { name: 'Start over' }).click()
  await expect(page.getByText('Test grid, round 1')).toBeVisible()
})

test('test grid: a custom test with a base block and steps beside it', async ({ page }) => {
  await openFresh(page)
  await page.getByRole('button', { name: 'Settings guide' }).click()
  await page.getByRole('tab', { name: /Test grid/ }).click()
  await page.getByRole('group', { name: 'Grid type' }).getByRole('button', { name: 'Custom' }).click()
  // Base block 50 % at 2 passes, power changing by 10 % across, nothing down.
  await page.getByLabel('Base power').fill('50')
  await page.getByLabel('Base power').press('Enter')
  await page.getByLabel('Base passes').fill('2')
  await page.getByLabel('Base passes').press('Enter')
  await page.getByLabel('Across: setting that changes').selectOption('power')
  await page.getByLabel('Down: setting that changes').selectOption('')
  await expect(page.getByText('Power % across')).toBeVisible()
  await expect(page.locator('.tgrid .cell')).toHaveCount(5)
  await expect(page.locator('.tgrid .cell.base')).toHaveCount(1)
  await shot(page, '16-test-grid-custom')
  // Going past 100 % is refused with a reason, and nothing can be burned.
  await page.getByLabel('Base power').fill('95')
  await page.getByLabel('Base power').press('Enter')
  await expect(page.getByText(/Power would run from/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Burn test grid' })).toBeDisabled()
  await page.getByLabel('Base power').fill('50')
  await page.getByLabel('Base power').press('Enter')
  await page.getByRole('button', { name: 'Burn test grid' }).click()
  await expect(page.getByText('Test grid, round 1')).toBeVisible()
})
