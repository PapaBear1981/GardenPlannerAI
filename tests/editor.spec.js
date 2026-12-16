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
  await page.route('**/api/survey', (r) =>
    r.fulfill({ json: { features: [], coverage: { structures: true, land: true }, terrain: null } }),
  )
  await page.getByLabel('Address', { exact: true }).fill('10.1234, 20.1234')
  await title(page, 'Search address').click()
  await btn(page, '10.1234, 20.1234').click()
  await page.getByLabel('Continue without structures').check()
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
    .toEqual(['canopy', 'house'])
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

test('a new address automatically creates an editable, scaled site that survives reload', async ({
  page,
}) => {
  const site = { name: 'Springfield', label: '123 Example Street', lat: 39.72345, lon: -89.634567 }
  const survey = {
    coverage: { land: true, structures: true },
    features: [
      {
        type: 'house',
        source: 'Overture',
        h: 16,
        pts: [
          [0.4, 0.4],
          [0.6, 0.4],
          [0.6, 0.5],
          [0.51, 0.5],
          [0.51, 0.6],
          [0.4, 0.6],
        ],
      },
      {
        type: 'fence',
        source: 'Overture',
        h: 5,
        pts: [
          [0.37, 0.3],
          [0.66, 0.7],
        ],
      },
      { type: 'canopy', source: 'Overture', h: 18, pts: [[0.96, 0.25]] },
    ],
    terrain: { source: 'USGS 3DEP', size: 2, feet: [0, 0, 12, 12] },
  }
  let args, releaseMap
  const waitForMap = new Promise((resolve) => {
    releaseMap = resolve
  })
  await page.route('**/api/geocode', (r) => r.fulfill({ json: { matches: [site] } }))
  await page.route('**/api/survey', async (r) => {
    args = r.request().postDataJSON()
    await waitForMap
    return r.fulfill({ json: survey })
  })
  const png = await page.locator('canvas').screenshot()
  await page.route('**/api/aerial', (r) =>
    r.fulfill({ json: { photo: 'data:image/png;base64,' + png.toString('base64') } }),
  )
  await btn(page, 'My gardens').click()
  await btn(page, 'New garden').click()
  await page.getByLabel('Garden name').fill('Orchard')
  await page.getByLabel('Address', { exact: true }).fill(site.label)
  await btn(page, 'Find address').click()
  const aerial = page.waitForResponse('**/api/aerial')
  await btn(page, site.label).click()
  await aerial
  await expect(page.getByText(/Mapping buildings/)).toBeVisible()
  await expect(page.locator('.site-summary')).toHaveCount(0)
  releaseMap()
  await expect(btn(page, 'Use selected area')).toBeVisible()
  expect(args).toEqual({ lat: site.lat, lon: site.lon, span: 300 })
  await expect(page.locator('.site-summary')).toContainText('6.0 ft relief')
  await btn(page, 'Create garden and add 2 features').click()
  await expect.poll(async () => (await workspace(page))?.gardens?.[1]?.items.length).toBe(2)
  const g = (await workspace(page)).gardens[1]
  expect([g.width, g.depth]).toEqual([110, 150])
  expect(g.map.terrain.feet).toHaveLength(289)
  expect(g.items[0]).toMatchObject({ type: 'house', x: 55, y: 75, w: 60, d: 60, h: 16 })
  expect(g.items[0].shape).toHaveLength(6)
  expect(g.items[1].shape).toEqual([
    [0, 0],
    [1, 1],
  ])
  expect(JSON.stringify(g)).not.toMatch(/Example Street|39\.72345|-89\.634567|data:image/)
  await btn(page, 'Aerial').click()
  await expect(btn(page, 'Aerial')).toHaveAttribute('aria-pressed', 'false')
  await btn(page, '6 ft relief').click()
  await expect(btn(page, '1 ft contours')).toHaveAttribute('aria-pressed', 'true')
  await btn(page, '2D').click()
  const canvas = page.locator('canvas')
  const bounds = await canvas.boundingBox()
  await canvas.click({ position: { x: bounds.width * 0.44, y: bounds.height * 0.43 } })
  await expect(page.getByText(/Overture estimate/)).toBeVisible()
  await page.getByLabel('Height (ft)').fill('24')
  await btn(page, 'Apply changes').click()
  await expect.poll(async () => (await workspace(page)).gardens[1].items[0].h).toBe(24)
  await page.reload()
  await expect(btn(page, 'Orchard')).toBeVisible()
  await expect(btn(page, '6 ft relief')).toBeVisible()
  await expect(btn(page, 'Aerial')).toHaveCount(0)
  await title(page, 'Edit location and garden dimensions').click()
  await expect(page.getByLabel('East–west (ft)')).toBeDisabled()
  await btn(page, 'Trace more site features').click()
  await page.locator('.survey-map').click({ position: { x: 60, y: 40 } })
  await page.locator('.survey-map').click({ position: { x: 106, y: 80 } })
  await btn(page, 'Save garden and add 1 feature').click()
  await expect.poll(async () => (await workspace(page)).gardens[1].items).toHaveLength(3)
  const updated = (await workspace(page)).gardens[1]
  expect(updated.map).toEqual(g.map)
  expect(updated.items[0].h).toBe(24)
  expect(updated.items[2].source).toBe('Traced')
})

test('a failed lookup warns before saving and lets the gardener trace a missing diagonal fence', async ({
  page,
}) => {
  await page.route('**/api/survey', (r) => r.fulfill({ status: 502, json: { error: 'Offline' } }))
  await btn(page, 'My gardens').click()
  await btn(page, 'New garden').click()
  await page.getByLabel('Address', { exact: true }).fill('51.5021, -0.1421')
  await title(page, 'Search address').click()
  await btn(page, '51.5021, -0.1421').click()
  await expect(page.getByText(/The map lookup failed/)).toBeVisible()
  await expect(page.getByText(/Offline/)).toBeVisible()
  await expect(btn(page, 'Create garden')).toBeDisabled()
  await btn(page, 'Trace a fence on this area').click()
  const map = page.locator('.map')
  await map.click({ position: { x: 35, y: 65 } })
  await map.click({ position: { x: 289, y: 338 } })
  await page.getByRole('button', { name: /Create garden and add 1 feature/ }).click()
  await expect.poll(async () => (await workspace(page))?.gardens[1]?.items[0]?.type).toBe('fence')
  const line = (await workspace(page)).gardens[1].items[0]
  expect(line.source).toBe('Traced')
  expect(line.shape).toHaveLength(2)
  expect(line.w).toBeGreaterThan(10)
  expect(line.d).toBeGreaterThan(10)
})

test('address search explains no results and labels road estimates before site selection', async ({
  page,
}) => {
  const queries = []
  const surveyRequests = []
  await page.route('**/api/geocode', (r) => {
    const { address } = r.request().postDataJSON()
    queries.push(address)
    return r.fulfill({
      json: {
        matches:
          queries.length === 1
            ? []
            : [
                {
                  name: 'Example, TX',
                  label: '100 Main St, Example, TX',
                  lat: 30,
                  lon: -95,
                  source: 'U.S. Census',
                  approximate: true,
                },
              ],
      },
    })
  })
  await page.route('**/api/survey', (r) => {
    surveyRequests.push(r.request().postDataJSON())
    return r.fulfill({ json: { features: [], terrain: null, coverage: { structures: true, land: true } } })
  })
  await page.route('**/api/aerial', (r) => r.fulfill({ status: 502, json: { error: 'Unavailable' } }))
  await btn(page, 'My gardens').click()
  await btn(page, 'New garden').click()
  const input = page.getByLabel('Address', { exact: true })
  await input.fill('999 No Road, Example, TX')
  await input.press('Enter')
  await expect(page.getByRole('alert')).toContainText('No matching address')
  await expect(page.locator('.search-results button')).toHaveCount(0)
  await input.fill('100 Main St, Example, TX')
  await btn(page, 'Find address').click()
  await expect(page.getByText(/Estimated along the street/)).toBeVisible()
  expect(surveyRequests).toHaveLength(0)
  await btn(page, '100 Main St, Example, TX').click()
  await expect(page.getByText(/Census estimate may be along/)).toBeVisible()
  expect(surveyRequests).toEqual([{ lat: 30, lon: -95, span: 600 }])
  const map = page.locator('.survey-map')
  await map.click({ position: { x: 100, y: 100 } })
  await btn(page, 'Zoom in on selection').click()
  await expect.poll(() => surveyRequests.length).toBe(2)
  expect(surveyRequests[1].span).toBe(300)
  expect(surveyRequests[1].lat).toBeGreaterThan(30)
  expect(surveyRequests[1].lon).toBeLessThan(-95)
})

test('device location and pasted map pins need explicit selection and bypass address search', async ({
  page,
  context,
}) => {
  let geocodes = 0,
    lookups = 0
  await page.route('**/api/geocode', (r) => {
    geocodes++
    return r.abort()
  })
  await page.route('**/api/survey', (r) => {
    lookups++
    return r.fulfill({ json: { features: [], terrain: null, coverage: { structures: true, land: true } } })
  })
  await context.grantPermissions(['geolocation'])
  await context.setGeolocation({ latitude: 51.5021, longitude: -0.1421, accuracy: 10 })
  await btn(page, 'My gardens').click()
  await btn(page, 'New garden').click()
  await btn(page, 'Use my location').click()
  await expect(page.getByText(/Current location \(within/)).toBeVisible()
  expect(lookups).toBe(0)
  const input = page.getByLabel('Address', { exact: true })
  await input.fill('https://maps.google.com/?q=51.5021%2C-0.1421')
  await input.press('Enter')
  await btn(page, '51.5021, -0.1421').click()
  await expect(page.locator('.site-summary')).toBeVisible()
  expect(geocodes).toBe(0)
  expect(lookups).toBe(1)
})

async function startAddressSearch(page, query) {
  await btn(page, 'My gardens').click()
  await btn(page, 'New garden').click()
  const address = page.getByLabel('Address', { exact: true })
  await address.fill(query)
  await title(page, 'Search address').click()
  return address
}

test('address search reconnects after a gateway outage and shows results without retyping', async ({
  page,
}) => {
  const query = '100 Main St, Example, TX'
  const requests = []
  let healthChecks = 0
  await page.route('**/healthz', (r) => {
    healthChecks++
    expect(r.request().method()).toBe('GET')
    expect(r.request().postData()).toBeNull()
    return r.fulfill({ json: { ok: true } })
  })
  await page.route('**/api/geocode', (r) => {
    requests.push(r.request().postDataJSON())
    if (requests.length === 1)
      return r.fulfill({ status: 503, contentType: 'text/html', body: '<h1>Server is starting</h1>' })
    return r.fulfill({ json: { matches: [{ lat: 30, lon: -95, name: 'Example, TX', label: query }] } })
  })
  const input = await startAddressSearch(page, query)
  await expect(btn(page, query)).toBeVisible()
  expect(requests).toEqual([{ address: query }, { address: query }])
  expect(healthChecks).toBe(1)
  await expect(input).toHaveValue(query)
  await expect(page.getByRole('alert')).toHaveCount(0)
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain(query)
})

test('expired preview access offers sign-in and a retry while preserving the address', async ({ page }) => {
  const query = '100 Main St, Example, TX'
  let attempts = 0
  await page.route('**/api/geocode', (r) => {
    if (!attempts++)
      return r.fulfill({ status: 401, contentType: 'text/html', body: '<h1>private gateway page</h1>' })
    return r.fulfill({ json: { matches: [{ lat: 30, lon: -95, name: 'Example, TX', label: query }] } })
  })
  const input = await startAddressSearch(page, query)
  await expect(page.getByRole('alert')).toContainText('HTTP 401')
  await expect(page.getByRole('alert')).not.toContainText('private gateway page')
  await expect(page.getByRole('link', { name: 'Reopen GardenPlanner' })).toHaveAttribute('target', '_blank')
  await expect(input).toHaveValue(query)
  expect(attempts).toBe(1)
  await btn(page, 'Retry search').click()
  await expect(btn(page, query)).toBeVisible()
  expect(attempts).toBe(2)
})

test('request limits give a wait time and paid AI requests are never automatically repeated', async ({
  page,
}) => {
  let searches = 0,
    chats = 0
  await page.route('**/api/geocode', (r) => {
    searches++
    return r.fulfill({
      status: 429,
      headers: { 'retry-after': '17' },
      contentType: 'text/plain',
      body: 'slow down',
    })
  })
  await startAddressSearch(page, '100 Main St, Example, TX')
  await expect(page.getByRole('alert')).toContainText('17 seconds')
  await expect(btn(page, 'Retry search')).toHaveCount(0)
  await title(page, 'Close').click()
  await page.route('**/api/chat', (r) => {
    chats++
    return r.fulfill({ status: 504, contentType: 'text/html', body: 'timeout' })
  })
  await title(page, 'Settings').click()
  await page.getByPlaceholder('Paste your key').fill('mock-key')
  await btn(page, 'Save settings').click()
  await btn(page, 'Ask AI').click()
  await btn(page, 'Which plants tolerate shade?').click()
  await expect(page.getByRole('alert')).toContainText('AI chat timed out')
  expect(searches).toBe(1)
  expect(chats).toBe(1)
})
