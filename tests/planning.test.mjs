import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  example,
  blank,
  makeItem,
  crops,
  fixtures,
  updateItem,
  cutList,
  addDays,
  plantingDate,
} from '../src/model.ts'
import { stage, sunlight, placement, plantingAdvice, changeYear } from '../src/growing.ts'
import { lastFrost } from '../server/site.mjs'

test('moving and rotating a raised bed carries plants and leaves other crops alone', () => {
  const g = blank('Test'),
    p = crops[0]
  const bed = makeItem(fixtures[0], { x: 8, y: 8 }, g)
  const one = makeItem(p, { x: 7, y: 8 }, g),
    two = makeItem(p, { x: 13, y: 8 }, g)
  g.items = [bed, one, two]
  const after = updateItem(g, { ...bed, x: 10, w: bed.d, d: bed.w }, true)
  assert.deepEqual(after.items[1], { ...one, x: 10, y: 7 })
  assert.deepEqual(after.items[2], two)
  assert.deepEqual(g.items[1], one)
})
test('cut lengths account for two real board thicknesses and courses', () => {
  const i = makeItem(fixtures[0], { x: 5, y: 5 }, blank('Test'))
  const list = cutList(i)
  assert.deepEqual(
    list.parts.map((p) => [p.length, p.qty]),
    [
      [72, 4],
      [33, 4],
      [11, 4],
    ],
  )
  assert.equal(list.screws, 32)
  assert.ok(list.soil > 12 && list.soil < 14)
  assert.deepEqual(list, cutList({ ...i, d: i.w, w: i.d }))
})
test('season dates, weather delays and growth stages use outdoor planting date', () => {
  const p = crops[0],
    g = blank('Test', 24, 18, 2026)
  const start = plantingDate(p, g)
  assert.equal(start, '2026-04-29')
  assert.equal(stage(p, start, '2026-04-10').name, 'Planned')
  assert.equal(stage(p, start, addDays(start, 10)).name, 'Seedling')
  assert.equal(stage(p, start, addDays(start, p.days)).name, 'Ready to pick')
  const forecast = {
    time: [0, 1, 2, 3, 4].map((d) => addDays(start, d)),
    temperature_2m_min: [31, 56, 56, 56, 56],
    precipitation_sum: [0, 1, 0, 0, 0],
  }
  assert.match(plantingAdvice(g, p, forecast), /May 1/)
  assert.equal(changeYear('2024-02-29', 2025), '2025-02-28')
})
test('solid obstacles shade points and manual observations override estimates', () => {
  const g = blank('Test'),
    p = crops[0],
    date = '2026-06-15'
  const point = makeItem(p, { x: 12, y: 10 }, g)
  const hours = sunlight(g, point, date)
  g.items.push(
    makeItem(
      fixtures.find((i) => i.id === 'house'),
      { x: 12, y: 16 },
      g,
    ),
  )
  assert.ok(sunlight(g, point, date) < hours)
  assert.equal(placement(g, { ...point, shade: 3 }, p, date).hours, 3)
  assert.ok(placement(g, { ...point, shade: 3 }, p, date).notices.length > 0)
})
test('frost estimates consider the hemisphere and skip missing records', () => {
  const data = {
    time: ['2024-01-01', '2024-04-17', '2024-08-11', '2024-10-28'],
    temperature_2m_min: [-3, 0, -1, null],
  }
  assert.equal(lastFrost(data, false).date, '04-17')
  assert.equal(lastFrost(data, true).date, '08-11')
})
test('all sample items are inside the garden', () => {
  const g = example()
  for (const i of g.items) {
    assert.ok(i.x >= i.w / 2 - 0.01 && i.x <= g.width - i.w / 2 + 0.01, i.type + ' X')
    assert.ok(i.y >= i.d / 2 - 0.01 && i.y <= g.depth - i.d / 2 + 0.01, i.type + ' Y')
  }
})
test('sample beds have staggered harvests and tomatoes receive light past the raised canopy', () => {
  const g = example(),
    tomatoes = g.items.filter((i) => i.type === 'plant-0')
  const dates = g.items
    .filter((i) => i.date)
    .map((i) => addDays(i.date, crops.find((p) => p.id === i.type).days))
  assert.ok(new Set(dates).size > 5)
  for (const i of tomatoes) assert.ok(sunlight(g, i, g.year + '-07-15') >= 8)
})
test('spot suggestions favor an unoccupied raised bed and check sun and spacing', async () => {
  const { bestSpot } = await import('../src/growing.ts')
  const g = blank('Test')
  const bed = makeItem(fixtures[0], { x: 7, y: 8 }, g)
  const plant = makeItem(crops[0], bed, g)
  g.items = [plant, bed]
  const best = bestSpot(g, crops[0], '2026-06-15')
  assert.ok(best.inBed)
  assert.ok(best.hours >= 8)
  assert.ok(Math.hypot(best.x - plant.x, best.y - plant.y) >= 2)
})
