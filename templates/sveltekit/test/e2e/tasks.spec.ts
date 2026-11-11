import { test, expect } from '@playwright/test'

test('pre-rendered pages, navigation, health and missing routes work', async ({ page, request }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => { if (message.type() === 'error' || /hydration/i.test(message.text())) errors.push(message.text()) })
  page.on('response', response => { if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`) })
  const response = await request.get('/')
  expect(await response.text()).toContain('SvelteKit task board')
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'SvelteKit task board', exact: true })).toBeVisible()
  await page.getByRole('link', { name: 'About this example', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'About this example' })).toBeVisible()
  await page.goto('/about')
  await expect(page.getByRole('heading', { name: 'About this example' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { name: 'About this example' })).toBeVisible()
  await page.getByRole('link', { name: 'Back to task board' }).click()
  await expect(page.getByRole('heading', { name: 'SvelteKit task board', exact: true })).toBeVisible()
  expect(errors).toEqual([])
  for (const path of ['/healthz', '/readyz']) expect((await request.get(path)).status()).toBe(200)
  for (const path of ['/assets/missing-example.js', '/unknown-route']) expect((await request.get(path)).status()).toBe(404)
})

test('create, edit, complete, filter, delete, reset and reload', async ({ page }) => {
  const title = `Browser task ${Date.now()}`
  const edited = `${title} edited`
  await page.goto('/')
  await page.getByLabel('New task', { exact: true }).fill(title)
  await page.getByRole('button', { name: 'Add task', exact: true }).click()
  let row = page.getByRole('listitem').filter({ has: page.getByText(title, { exact: true }) })
  await row.getByRole('button', { name: `Edit ${title}`, exact: true }).click()
  await page.getByLabel('Task title', { exact: true }).fill(edited)
  await page.getByRole('button', { name: 'Save changes', exact: true }).click()
  row = page.getByRole('listitem').filter({ has: page.getByText(edited, { exact: true }) })
  await row.getByRole('checkbox', { name: edited, exact: true }).check()
  await expect(row.getByRole('checkbox', { name: edited, exact: true })).toBeChecked()
  await page.getByRole('button', { name: 'Active', exact: true }).click()
  await expect(row).toHaveCount(0)
  await page.getByRole('button', { name: 'Completed', exact: true }).click()
  await expect(row).toBeVisible()
  await row.getByRole('button', { name: `Delete ${edited}`, exact: true }).click()
  await expect(row).toHaveCount(0)
  await page.getByRole('button', { name: 'All', exact: true }).click()
  await page.getByLabel('New task', { exact: true }).fill(title)
  await page.getByRole('button', { name: 'Add task', exact: true }).click()
  await page.getByRole('button', { name: 'Reset demo', exact: true }).click()
  await expect(page.getByText(title, { exact: true })).toHaveCount(0)
  await page.getByLabel('New task', { exact: true }).fill(title)
  await page.getByRole('button', { name: 'Add task', exact: true }).click()
  await page.reload()
  await expect(page.getByText(title, { exact: true })).toHaveCount(0)
  await expect(page.getByRole('listitem')).toHaveCount(3)
})

test('mobile controls remain readable without horizontal overflow', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'Add task', exact: true })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})


test('reset discards an open fixture edit', async ({ page }) => {
  await page.goto('/')
  const original = 'Create your first Build example'
  await page.getByRole('button', { name: `Edit ${original}`, exact: true }).click()
  await page.getByLabel('Task title', { exact: true }).fill('Unsaved fixture edit')
  await page.getByRole('button', { name: 'Reset demo', exact: true }).click()
  await expect(page.getByLabel('Task title', { exact: true })).toHaveCount(0)
  await expect(page.getByRole('checkbox', { name: original, exact: true })).toBeChecked()
})


test('pre-rendered controls wait for hydration before accepting a task', async ({ page }) => {
  let releaseScripts!: () => void
  const scripts = new Promise<void>(resolve => { releaseScripts = resolve })
  await page.route('**/*.js', async route => {
    await scripts
    await route.continue()
  })
  await page.goto('/', { waitUntil: 'commit' })
  const input = page.getByLabel('New task', { exact: true })
  const add = page.getByRole('button', { name: 'Add task', exact: true })
  try {
    await expect(page.getByRole('heading', { name: 'SvelteKit task board', exact: true })).toBeVisible()
    await expect(input).toBeDisabled()
    await expect(add).toBeDisabled()
    await expect(page.getByRole('button', { name: 'Reset demo', exact: true })).toBeDisabled()
  } finally {
    releaseScripts()
  }
  await expect(input).toBeEnabled()
  await expect(add).toBeEnabled()
  const title = `Hydrated task ${Date.now()}`
  await input.fill(title)
  await add.click()
  await expect(page.getByRole('checkbox', { name: title, exact: true })).toBeVisible()
  expect(new URL(page.url()).search).toBe('')
})
