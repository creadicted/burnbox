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
  await page.getByRole('button', { name: 'Burn test grid' }).click()
  // Round 1 is loaded and the guide closes: the inspector has the test grid panel.
  await expect(page.getByText('Test grid, round 1')).toBeVisible()
  await page.locator('svg rect.vec.engrave').nth(12).click() // the middle square
  await expect(page.getByLabel('Picked square')).toContainText('35 %')
  await page.getByRole('button', { name: 'Refine around it' }).click()
  await expect(page.getByText('Test grid, round 2')).toBeVisible()
  await shot(page, '15-test-grid-round-2')
  // Starting over goes after the boards, as round 1 again.
  await page.getByRole('button', { name: 'Start over' }).click()
  await expect(page.getByText('Test grid, round 1')).toBeVisible()
})
