import { test, expect } from '@playwright/test'

test('the production UI loads and invalid asset requests remain 404', async ({ page, request }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  const missing = await request.get('/assets/this-file-does-not-exist.js')
  expect(missing.status()).toBe(404)
})

test('task edits work and reload follows the selected persistence model', async ({ page }) => {
  const title = `Browser task ${Date.now()}`
  const edited = `${title} edited`
  await page.goto('/')
  await page.getByLabel('New task', { exact: true }).fill(title)
  await page.getByRole('button', { name: 'Add task', exact: true }).click()
  let row = page.getByRole('listitem').filter({ has: page.getByText(title, { exact: true }) })
  await expect(row).toBeVisible()
  await row.getByRole('button', { name: `Edit ${title}`, exact: true }).click()
  await page.getByLabel('Task title', { exact: true }).fill(edited)
  await page.getByRole('button', { name: 'Save changes', exact: true }).click()
  row = page.getByRole('listitem').filter({ has: page.getByText(edited, { exact: true }) })
  await row.getByRole('checkbox', { name: edited, exact: true }).check()
  await expect(row.getByRole('checkbox', { name: edited, exact: true })).toBeChecked()
  await page.reload()
  await expect(page.getByText(edited, { exact: true })).toHaveCount(0)
})
