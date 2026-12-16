import { test, expect } from '@playwright/test'

const workspace = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('gardenPlanner.v1')))
const btn = (page, name) => page.getByRole('button', { name, exact: true })
const title = (page, name) => page.getByTitle(name, { exact: true })
async function capture(page, name) {
  if (process.env.CAPTURE_PATH)
    await page.screenshot({ path: process.env.CAPTURE_PATH + '/' + name + '.png' })
}
test.beforeEach(async ({ page }) => {
  await page.route('**/api/forecast', (r) =>
    r.fulfill({
      json: {
        time: ['2026-04-01', '2026-04-02', '2026-04-03'],
        temperature_2m_min: [51, 51, 51],
        temperature_2m_max: [70, 70, 70],
        precipitation_sum: [0, 0, 0],
      },
    }),
  )
  await page.goto('/')
  await expect(btn(page, 'Backyard Garden')).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
})
test('design, plant, undo, redo, simulate, save and switch layouts', async ({ page }) => {
  await btn(page, 'My gardens').click()
  await btn(page, 'New garden').click()
  await page.getByLabel('Garden name').fill('Kitchen plot')
  await btn(page, 'Create garden').click()
  await btn(page, '2D').click()
  await btn(page, 'Build').click()
  await btn(page, 'Raised bed').click()
  const canvas = page.locator('canvas')
  await canvas.click()
  await expect.poll(async () => (await workspace(page))?.gardens[1].items.length).toBe(1)
  await btn(page, 'Plants').click()
  await btn(page, 'Tomato').click()
  await canvas.click()
  await expect.poll(async () => (await workspace(page)).gardens[1].items.length).toBe(2)
  await title(page, 'Undo').click()
  await expect.poll(async () => (await workspace(page)).gardens[1].items.length).toBe(1)
  await title(page, 'Redo').click()
  await canvas.click()
  await expect(page.getByRole('dialog', { name: 'Tomato' })).toBeVisible()
  await capture(page, 'planted')
  await btn(page, 'Edit raised bed').click()
  await page.getByLabel('Width (ft)').fill('8')
  await btn(page, 'Apply changes').click()
  await btn(page, 'Generate cut sheet').click()
  await expect(page.getByText('96″')).toBeVisible()
  await capture(page, 'cuts')
  const download = page.waitForEvent('download')
  await btn(page, 'CSV').click()
  expect((await download).suggestedFilename()).toBe('planter-cuts.csv')
  await title(page, 'Close').click()
  await btn(page, 'Jan').click()
  await title(page, 'Simulate growth').click()
  await expect
    .poll(async () => Number(await page.getByLabel('Growth timeline').inputValue()))
    .toBeGreaterThan(1)
  await title(page, 'Pause growth').click()
  await page.reload()
  await expect(btn(page, 'Kitchen plot')).toBeVisible()
  await btn(page, 'Kitchen plot').click()
  await title(page, 'Duplicate Kitchen plot').click()
  await expect(btn(page, 'Kitchen plot copy')).toBeVisible()
  expect((await workspace(page)).gardens[2].items).toHaveLength(2)
})
test('mobile guides, chat, calendar, custom plants and searching', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.reload()
  await capture(page, 'phone')
  await btn(page, 'Ask AI').click()
  await btn(page, 'Where should I plant tomatoes?').click()
  await expect(page.getByText(/Tomato needs/)).toBeVisible()
  await capture(page, 'chat')
  await title(page, 'Close').click()
  await title(page, 'Calendar').click()
  await expect(page.getByRole('dialog').getByText(/Tomato ×/)).toBeVisible()
  await capture(page, 'calendar')
  await title(page, 'Close').click()
  await btn(page, 'Add').click()
  await btn(page, 'Add custom plant').click()
  await page.getByLabel('Plant name').fill('Thai basil')
  await btn(page, 'Save to plant library').click()
  await expect(page.getByRole('heading', { name: 'Thai basil' })).toBeVisible()
  await btn(page, 'Place in garden').click()
  await page.locator('canvas').click()
  await btn(page, 'Add').click()
  await page.getByPlaceholder('Search plants...').fill('thai')
  await expect(btn(page, 'Thai basil')).toBeVisible()
  expect((await workspace(page)).custom[0].name).toBe('Thai basil')
})
test('user keys stay out of local storage and chat context omits addresses and coordinates', async ({
  page,
}) => {
  let request
  await page.route('**/api/chat', (r) => {
    request = r.request().postDataJSON()
    return r.fulfill({ json: { answer: 'Test garden advice' } })
  })
  await title(page, 'Settings').click()
  await page.getByLabel('Provider').selectOption('Anthropic')
  await page.getByPlaceholder('Paste your key').fill('mock-key')
  await capture(page, 'settings')
  await btn(page, 'Save settings').click()
  await btn(page, 'Ask AI').click()
  await btn(page, 'Which plants tolerate shade?').click()
  await expect(page.getByText('Test garden advice')).toBeVisible()
  expect(request.ai.provider).toBe('Anthropic')
  expect(request.context).not.toMatch(/Portland|45\.52|-122\.68/)
  await title(page, 'Close').click()
  await title(page, 'Edit location and garden dimensions').click()
  await page.getByLabel('Address', { exact: true }).fill('10.1234, 20.1234')
  await title(page, 'Search address').click()
  await btn(page, '10.1234, 20.1234').click()
  await btn(page, 'Save garden').click()
  await expect.poll(async () => !!(await workspace(page))).toBe(true)
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toMatch(/10\.1234|20\.1234|mock-key/)
  await page.reload()
  await btn(page, 'Ask AI').click()
  await expect(page.getByText('Using built-in garden tips')).toBeVisible()
})
test('trace an aerial and review detected obstacles before saving', async ({ page }) => {
  const png = await page.locator('canvas').screenshot()
  await page.route('**/api/aerial', (r) =>
    r.fulfill({ json: { photo: 'data:image/png;base64,' + png.toString('base64') } }),
  )
  await page.route('**/api/layout', (r) =>
    r.fulfill({ json: { items: [{ type: 'tree', x: 0.3, y: 0.5, w: 0.14, d: 0.14 }] } }),
  )
  await title(page, 'Settings').click()
  await page.getByPlaceholder('Paste your key').fill('mock-key')
  await btn(page, 'Save settings').click()
  await title(page, 'Edit location and garden dimensions').click()
  await btn(page, 'Load USGS aerial').click()
  await page.locator('.map').click()
  await btn(page, 'Use selected area').click()
  await btn(page, 'Detect layout with AI').click()
  await expect(page.getByText(/Review these estimates/)).toBeVisible()
  await page.locator('.map').click({ position: { x: 31, y: 38 } })
  await page.locator('.map').click({ position: { x: 90, y: 89 } })
  await btn(page, 'Save garden and add 2 features').click()
  await expect
    .poll(async () => (await workspace(page))?.gardens[0].items.slice(-2).map((i) => i.type))
    .toEqual(['tree', 'house'])
})
test('light overlay, drag and zoom work in the example', async ({ page }) => {
  await title(page, 'Sunlight estimates').click()
  await expect(page.getByText('Est. sun')).toBeVisible()
  await capture(page, 'sun')
  await title(page, 'Close sunlight').click()
  await title(page, 'Zoom in').click()
  await expect(btn(page, '125%')).toBeVisible()
  await title(page, 'Reset zoom').click()
  const canvas = page.locator('canvas')
  await btn(page, 'Carrot').dragTo(canvas)
  await expect(page.getByText('Carrot added')).toBeVisible()
  await title(page, 'Garden items and cut sheets').click()
  await page.getByPlaceholder('Find an item...').fill('tomato')
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /Tomato/ })
    .first()
    .click()
  await capture(page, 'inspector')
  await title(page, 'Remove item').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
})
test('users can accept a location suggestion and start the simulation near sowing', async ({ page }) => {
  await btn(page, 'Tomato').click()
  await btn(page, 'Suggest a spot').click()
  await expect(btn(page, 'Plant here')).toBeVisible()
  await btn(page, 'Plant here').click()
  await expect(page.getByText('Tomato added')).toBeVisible()
  await title(page, 'Simulate growth').click()
  await expect(page.getByRole('status')).toContainText('planned')
  await expect
    .poll(async () => Number(await page.getByLabel('Growth timeline').inputValue()))
    .toBeLessThan(150)
})
test('Supabase client signs in, writes a versioned private workspace and signs out against a test API', async ({
  page,
}) => {
  const user = {
    id: 'b789c0c3-25b8-44b4-8c26-f758dc9aa04d',
    email: 'garden@example.test',
    role: 'authenticated',
    aud: 'authenticated',
    app_metadata: {},
    user_metadata: {},
  }
  let stored
  await page.route('**/api/config', (r) =>
    r.fulfill({ json: { url: 'http://localhost:3120/supabase', key: 'sb_publishable_example' } }),
  )
  await page.route('**/supabase/**', (r) => {
    const req = r.request(),
      url = new URL(req.url())
    if (url.pathname.endsWith('/auth/v1/token'))
      return r.fulfill({
        json: {
          access_token: 'demo-token',
          token_type: 'bearer',
          expires_in: 3600,
          refresh_token: 'test-refresh',
          user,
        },
      })
    if (url.pathname.endsWith('/auth/v1/logout')) return r.fulfill({ status: 204 })
    if (url.pathname.endsWith('/auth/v1/user')) return r.fulfill({ json: user })
    if (url.pathname.endsWith('/garden_workspaces')) {
      if (req.method() === 'GET') return r.fulfill({ json: stored ? [stored] : [] })
      if (req.method() === 'PATCH') expect(url.searchParams.get('revision')).toBe('eq.' + stored.revision)
      stored = req.postDataJSON()
      return r.fulfill({ json: { revision: stored.revision } })
    }
    return r.abort()
  })
  await page.reload()
  await page.getByLabel('Email').fill(user.email)
  await page.getByLabel('Password', { exact: true }).fill('fake-password')
  await btn(page, 'Sign in').click()
  await btn(page, 'Carrot').click()
  await page.locator('canvas').click()
  await expect.poll(() => stored?.owner_id).toEqual(user.id)
  const first = stored.revision
  await page.reload()
  await btn(page, 'Tomato').click()
  await page.locator('canvas').click()
  await expect.poll(() => stored.revision).not.toBe(first)
  expect(await workspace(page)).toBeNull()
  await title(page, 'Settings').click()
  await btn(page, 'Sign out').click()
  await expect(btn(page, 'Sign in')).toBeVisible()
})
