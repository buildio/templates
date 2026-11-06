import { test, expect } from '@playwright/test'
import { randomUUID } from 'node:crypto'

test('page and assets load with desktop/mobile layouts', async ({ page, request }) => {
  const errors = []; page.on('pageerror', error => errors.push(error.message))
  await page.goto('/'); await expect(page.getByRole('heading', { name: 'Node.js', exact: true })).toBeVisible()
  await expect(page.locator('#error')).toHaveText('')
  expect((await request.get('/assets/missing.js')).status()).toBe(404)
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 })
    await expect(page.getByLabel('New task', { exact: true })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  }
  expect(errors).toEqual([])
})
test('create/edit/complete survive reload and deletion cleans up', async ({ page, request }) => {
  const title = 'Node browser task ' + randomUUID(), edited = title + ' edited'
  try {
    await page.goto('/'); await page.getByLabel('New task', { exact: true }).fill(title)
    await page.getByRole('button', { name: 'Add task', exact: true }).click()
    let row = page.getByRole('listitem').filter({ has: page.getByText(title, { exact: true }) })
    await expect(row).toBeVisible(); await row.getByRole('button', { name: 'Edit ' + title, exact: true }).click()
    await page.getByLabel('Task title', { exact: true }).fill(edited); await page.getByRole('button', { name: 'Save changes', exact: true }).click()
    row = page.getByRole('listitem').filter({ has: page.getByText(edited, { exact: true }) })
    await row.getByRole('checkbox', { name: edited, exact: true }).check(); await expect(row.getByRole('checkbox', { name: edited, exact: true })).toBeChecked()
    await expect(page.getByLabel('New task', { exact: true })).toBeEnabled(); await page.reload()
    row = page.getByRole('listitem').filter({ has: page.getByText(edited, { exact: true }) })
    await expect(row.getByRole('checkbox', { name: edited, exact: true })).toBeChecked()
    await row.getByRole('button', { name: 'Delete ' + edited, exact: true }).click(); await expect(page.getByText(edited, { exact: true })).toHaveCount(0)
  } finally {
    const response = await request.get('/api/tasks')
    if (response.ok()) for (const task of (await response.json()).tasks) if ([title, edited].includes(task.title)) await request.delete('/api/tasks/' + task.id)
  }
})
