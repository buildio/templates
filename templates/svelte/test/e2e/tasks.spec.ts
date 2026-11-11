import { test, expect } from '@playwright/test'

test('loads assets, health endpoints, and navigation fallback', async ({ page, request }) => {
  const errors: string[] = []
  const failures: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
  page.on('response', response => { if (response.status() >= 400) failures.push(response.url()) })
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Svelte task board', exact: true })).toBeVisible()
  expect(failures).toEqual([])
  expect((await request.get('/healthz')).status()).toBe(200)
  expect((await request.get('/readyz')).status()).toBe(200)
  expect((await request.get('/assets/missing-example.js')).status()).toBe(404)
  await page.goto('/example-route')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  expect(errors).toEqual([])
})

test('creates, edits, completes, filters, deletes, and resets tasks', async ({ page }) => {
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
  await page.getByRole('button', { name: 'Active', exact: true }).click()
  await expect(page.getByText(edited, { exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: 'Completed', exact: true }).click()
  await expect(row.getByRole('checkbox', { name: edited, exact: true })).toBeChecked()
  await row.getByRole('button', { name: `Delete ${edited}`, exact: true }).click()
  await expect(page.getByText(edited, { exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: 'All', exact: true }).click()
  await page.getByLabel('New task', { exact: true }).fill(title)
  await page.getByRole('button', { name: 'Add task', exact: true }).click()
  await page.getByRole('button', { name: 'Reset demo', exact: true }).click()
  await expect(page.getByRole('listitem')).toHaveCount(3)
  await expect(page.getByText(title, { exact: true })).toHaveCount(0)
  await page.getByLabel('New task', { exact: true }).fill(title)
  await page.getByRole('button', { name: 'Add task', exact: true }).click()
  await page.reload()
  await expect(page.getByText(title, { exact: true })).toHaveCount(0)
  await expect(page.getByRole('listitem')).toHaveCount(3)
})

test('mobile controls fit without horizontal overflow', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'Add task', exact: true })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})


test('reset discards an open edit of a fixture', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Edit Try the task filters', exact: true }).click()
  await page.getByLabel('Task title', { exact: true }).fill('Discard this draft')
  await page.getByRole('button', { name: 'Reset demo', exact: true }).click()
  await expect(page.getByLabel('Task title', { exact: true })).toHaveCount(0)
  await expect(page.getByText('Try the task filters', { exact: true })).toBeVisible()
})
