import { test, expect, type Page } from '@playwright/test'
import { openFresh } from '../helpers/app'
import { shot } from '../helpers/shot'

async function drag(page: Page, from: [number, number], to: [number, number]) {
  const box = (await page.getByRole('img', { name: 'Laser bed' }).boundingBox())!
  await page.mouse.move(box.x + from[0], box.y + from[1])
  await page.mouse.down()
  await page.mouse.move(box.x + (from[0] + to[0]) / 2, box.y + (from[1] + to[1]) / 2)
  await page.mouse.move(box.x + to[0], box.y + to[1])
  await page.mouse.up()
}

test('draw shapes on the bed, change, undo, delete and save them', async ({ page }) => {
  await openFresh(page)

  await page.getByRole('button', { name: 'Draw a rectangle' }).click()
  await drag(page, [300, 250], [420, 330])
  await expect(page.getByText(/mm, 1 shape$/)).toBeVisible()

  await page.getByRole('button', { name: 'Draw an ellipse' }).click()
  await page.getByRole('group', { name: 'Shape options' }).getByRole('button', { name: 'Engrave' }).click()
  await drag(page, [500, 250], [600, 330])
  await expect(page.getByText(/mm, 2 shapes$/)).toBeVisible()
  await shot(page, '15-draw')

  // Select the rectangle by its outline, then delete it.
  await page.getByRole('button', { name: 'Select' }).click()
  await drag(page, [300, 290], [300, 290])
  await expect(page.getByRole('group', { name: 'Shape options' })).toBeVisible()
  await page.keyboard.press('Delete')
  await expect(page.getByText(/mm, 1 shape$/)).toBeVisible()

  await page.keyboard.press('Control+z')
  await expect(page.getByText(/mm, 2 shapes$/)).toBeVisible()

  // The drawing can be saved to the Pi, as SVG with the operation colours.
  await page.getByRole('button', { name: 'Drawings saved on the Pi' }).click()
  const sheet = page.getByRole('dialog', { name: 'Drawings' })
  await sheet.getByRole('button', { name: 'Save current' }).click()
  await expect(sheet.getByText('Drawing', { exact: true })).toBeVisible()
  const list = await (await page.request.get('/api/drawings')).json()
  const svg = await (await page.request.get(`/api/drawings/${list[0].id}`)).text()
  expect(svg).toContain('stroke="#ff0000"')
  expect(svg).toContain('stroke="#0000ff"')
  expect(svg).toContain('<ellipse')
  await sheet.getByRole('button', { name: 'Delete Drawing' }).click()
  await sheet.getByRole('button', { name: /^Delete Drawing\?/ }).click()
})
