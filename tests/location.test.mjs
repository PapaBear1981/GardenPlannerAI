import { test } from 'node:test'
import assert from 'node:assert/strict'
import { blank, crops, updateItem } from '../src/model.ts'
import {
  centered,
  frame,
  intersectsItem,
  mapFeatures,
  range,
  sample,
  subsetTerrain,
  vertices,
  rayHeight,
  tracedLine,
} from '../src/land.ts'
import { projection } from '../src/camera.ts'
import { bestSpot, sunlight } from '../src/growing.ts'
import { siteRoutes } from '../server/site.mjs'
import { z } from 'zod'
import { PNG } from 'pngjs'
import { loadSurvey } from '../server/survey.mjs'

const full = { x: 0, y: 0, w: 1, d: 1 }
const house = {
  type: 'house',
  source: 'Overture',
  h: 18,
  pts: [
    [0, 0],
    [0.6, 0],
    [0.6, 0.4],
    [0.4, 0.4],
    [0.4, 0.7],
    [0, 0.7],
    [0, 0],
  ],
}
const fence = {
  type: 'fence',
  h: 5,
  source: 'Overture',
  pts: [
    [-1, -1],
    [0.5, 0.5],
    [2, 2],
  ],
}
const terrain = { source: 'Mapzen', size: 2, feet: [0, 10, 20, 30] }
const close = (x, y) => assert.ok(Math.abs(x - y) < 0.0001, x + ' vs ' + y)

test('site windows shift the origin and crop elevations without stretching the scale', () => {
  const selected = frame({ x: 0.85, y: 0.2 }, 50, 50, 100)
  assert.deepEqual(selected, { x: 0.5, y: 0, w: 0.5, d: 0.5 })
  const site = { name: 'Place', lat: 44, lon: -122 }
  const position = centered(site, selected, 100)
  assert.ok(position.lat > site.lat && position.lon > site.lon)
  assert.deepEqual(centered(site, frame({ x: 0.5, y: 0.5 }, 80, 60, 300), 300), site)
  const t = subsetTerrain(terrain, selected)
  assert.equal(range(t), 15)
  assert.equal(sample(t, 0, 0), 0)
  assert.equal(sample(t, 1, 1), 15)
  assert.equal(sample(t, 0.5, 0.5), 7.5)
  assert.equal(subsetTerrain(null, selected), undefined)
})

test('only intersecting buildings, fence sections and trees are imported', () => {
  const survey = {
    features: [
      house,
      fence,
      {
        ...house,
        pts: [
          [0, 0],
          [0.1, 0],
          [0, 0.1],
        ],
      },
      { type: 'canopy', source: 'Overture', h: 20, pts: [[0.5, 0.65]] },
    ],
  }
  const items = mapFeatures(survey, frame({ x: 0.5, y: 0.5 }, 50, 50, 100), 50, 50)
  assert.deepEqual(items.map((i) => i.type).sort(), ['canopy', 'fence', 'fence', 'house'])
  assert.deepEqual(
    vertices(items[0]).map((p) => p.map(Math.round)),
    [
      [0, 0],
      [35, 0],
      [35, 15],
      [15, 15],
      [15, 45],
      [0, 45],
    ],
  )
  assert.equal(intersectsItem(items[0], 29, 32, 0.1), false)
  assert.equal(intersectsItem(items[0], 10, 32, 0.1), true)
  assert.equal(intersectsItem(items[0], 15.3, 32, 1), true)
  const sections = items.filter((i) => i.type === 'fence')
  assert.deepEqual(sections.map(vertices), [
    [
      [0, 0],
      [25, 25],
    ],
    [
      [25, 25],
      [50, 50],
    ],
  ])
  assert.equal(intersectsItem(sections[0], 20, 5, 0.5), false)
  assert.equal(intersectsItem(sections[0], 20, 20, 0.5), true)
  assert.equal(rayHeight(vertices(sections[0]), { x: 15, y: 10 }, 0, 1), 5)
  assert.equal(rayHeight(vertices(sections[0]), { x: 15, y: 10 }, 0, -1), Infinity)
  const garden = { ...blank('Plot', 50, 50), items }
  const next = updateItem(garden, sections[0], true)
  assert.deepEqual(vertices(next.items.find((i) => i.id === sections[0].id)), [
    [25, 0],
    [0, 25],
  ])
})

test('sunlight follows actual fences and terrain height, and suggestions avoid buildings', () => {
  const g = blank('Test', 40, 40)
  const day = '2026-05-01'
  const point = { x: 20, y: 18 }
  const open = sunlight(g, point, day)
  g.items = [tracedLine([0, 0.5], [1, 0.5], 40, 40)]
  assert.ok(sunlight(g, point, day) < open)
  g.map = { width: 40, depth: 40, terrain: { ...terrain, feet: [120, 120, 0, 0] } }
  assert.equal(sunlight(g, point, day), open)
  g.items = mapFeatures(
    {
      features: [
        {
          ...house,
          pts: [
            [0, 0],
            [1, 0],
            [1, 1],
            [0, 1],
          ],
        },
      ],
    },
    full,
    40,
    40,
  )
  assert.equal(bestSpot(g, crops[0], day), undefined)
})

test('sloping surfaces project and unproject to the same ground position in both views', () => {
  const g = blank('Test', 85, 120)
  for (const feet of [
    [0, 5, 7, 25],
    [0, 180, 200, 360],
    [20, 0, 100, 25],
  ]) {
    g.map = { width: 85, depth: 120, terrain: { ...terrain, feet } }
    for (const flat of [false, true]) {
      const cam = projection(g, { w: 900, h: 650, zoom: 2.7, pan: { x: 20, y: -50 }, flat })
      for (const [x, y, z] of [
        [0, 0, 0],
        [80, 18, 0],
        [35, 45, 1],
        [85, 120, 0],
        [5, 115, 2],
      ]) {
        const [u, v] = cam.project(x, y, z)
        const p = cam.unproject(cam.ox + u * cam.s, cam.oy + v * cam.s, z)
        close(p.x, x)
        close(p.y, y)
      }
    }
  }
})

test('survey validates its extent, and geocoding distinguishes street results from individual houses', async () => {
  const routes = {}
  siteRoutes(
    (name, schema, handle) => (routes[name] = { schema, handle }),
    async () => ({
      features: ['street', 'house'].map((type) => ({
        geometry: { coordinates: [3, 5] },
        properties: { type, street: 'Test' },
      })),
    }),
    z.object({ lat: z.number(), lon: z.number() }),
  )
  assert.equal(routes.survey.schema.safeParse({ lat: 40, lon: 2, span: 50000 }).success, false)
  assert.equal(routes.survey.schema.safeParse({ lat: 40, lon: 2, span: 300 }).success, true)
  const { matches } = await routes.geocode.handle({ address: 'Test' })
  assert.deepEqual(
    matches.map((r) => r.approximate),
    [true, false],
  )
})

test('an unavailable map archive still permits a terrain-only result without invented structures', async (t) => {
  const image = new PNG({ width: 256, height: 256 })
  for (let y = 0; y < 256; y++)
    for (let x = 0; x < 256; x++) {
      const i = 4 * (x + 256 * y)
      image.data[i] = 128
      image.data[i + 1] = y
      image.data[i + 3] = 255
    }
  const data = PNG.sync.write(image)
  t.mock.method(globalThis, 'fetch', async (url) =>
    url.includes('/terrarium/') ? new Response(data) : new Response('', { status: 503 }),
  )
  const result = await loadSurvey({ lat: 51.5021, lon: -0.1421, span: 100 })
  assert.deepEqual(result.features, [])
  assert.deepEqual(result.coverage, { structures: false, land: false })
  assert.equal(result.terrain.source, 'Mapzen')
  assert.ok(range(result.terrain) > 0)
})
