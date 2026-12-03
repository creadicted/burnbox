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
