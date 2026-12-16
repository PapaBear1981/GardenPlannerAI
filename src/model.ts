export type Category = 'Vegetables' | 'Herbs' | 'Fruit' | 'Flowers'
export type Plant = {
  id: string
  name: string
  category: Category
  sprite: number
  spacing: number
  depth: number
  sun: number
  days: number
  height: number
  indoor: number
  afterFrost: number
  tip: string
}
export const categories: Category[] = ['Vegetables', 'Herbs', 'Fruit', 'Flowers']
// Spacing, depth in inches. Height in feet. Indoor lead and transplant/sow
// offset in weeks relative to the local last spring frost.
function plant(
  sprite: number,
  name: string,
  category: Category,
  spacing: number,
  depth: number,
  sun: number,
  days: number,
  height: number,
  indoor: number,
  afterFrost: number,
  tip: string,
): Plant {
  return {
    id: 'plant-' + sprite,
    sprite,
    name,
    category,
    spacing,
    depth,
    sun,
    days,
    height,
    indoor,
    afterFrost,
    tip,
  }
}
export const crops = [
  plant(
    0,
    'Tomato',
    'Vegetables',
    24,
    0.25,
    8,
    75,
    5,
    7,
    2,
    'Stake tall vines on the poleward side of a raised or in-ground bed. Transplant into warm soil and water at the roots.',
  ),
  plant(
    1,
    'Carrot',
    'Vegetables',
    3,
    0.25,
    6,
    70,
    1,
    0,
    -3,
    'Choose loose, stone-free soil in the ground or a raised bed at least 12 inches deep. Keep the seed row moist.',
  ),
  plant(
    2,
    'Lettuce',
    'Vegetables',
    10,
    0.125,
    4,
    50,
    0.8,
    0,
    -3,
    'A shallow raised bed or container works well. Give afternoon shade in summer to slow bolting.',
  ),
  plant(
    3,
    'Basil',
    'Herbs',
    12,
    0.25,
    6,
    55,
    1.6,
    5,
    2,
    'Use a warm raised bed or pot with good drainage. Pinch tips regularly to keep the plant leafy.',
  ),
  plant(
    4,
    'Strawberry',
    'Fruit',
    14,
    0,
    6,
    70,
    1,
    0,
    -2,
    'Set a nursery plant in a raised bed, crown level with the soil. Mulch under fruit. First-year crops vary.',
  ),
  plant(
    5,
    'Bell pepper',
    'Vegetables',
    18,
    0.25,
    8,
    80,
    2.5,
    8,
    3,
    'Use a sunny raised bed or a warm five-gallon pot. Let fruit color fully for a sweeter flavor.',
  ),
  plant(
    6,
    'Cucumber',
    'Vegetables',
    18,
    0.75,
    8,
    60,
    4,
    0,
    2,
    'Direct sow in warm in-ground soil or a raised bed. Train vines up a trellis and harvest often.',
  ),
  plant(
    7,
    'Sunflower',
    'Flowers',
    18,
    1,
    8,
    85,
    6,
    0,
    1,
    'Sow along a fence, away from short sun-loving crops. In-ground soil anchors tall stems.',
  ),
  plant(
    8,
    'Radish',
    'Vegetables',
    2,
    0.5,
    5,
    28,
    0.7,
    0,
    -4,
    'Sow small batches in a cool raised bed every two weeks. Thin early for round roots.',
  ),
  plant(
    9,
    'Lavender',
    'Flowers',
    24,
    0.125,
    8,
    120,
    2,
    10,
    1,
    'Use a gritty, well-drained raised bed or pot. Start with a transplant for faster blooms.',
  ),
  plant(
    10,
    'Marigold',
    'Flowers',
    10,
    0.25,
    6,
    55,
    1.1,
    5,
    1,
    'Edge a raised or in-ground bed with flowers. Remove spent blooms to prolong flowering.',
  ),
  plant(
    11,
    'Broccoli',
    'Vegetables',
    18,
    0.5,
    6,
    70,
    2,
    5,
    -2,
    'Plant in rich in-ground soil or deep beds. Mulch to protect shallow roots in warm weather.',
  ),
  plant(
    12,
    'Eggplant',
    'Vegetables',
    24,
    0.25,
    8,
    80,
    3,
    8,
    3,
    'A warm raised bed or large dark container helps roots warm up. Support heavy fruit with a stake.',
  ),
  plant(
    13,
    'Peas',
    'Vegetables',
    3,
    1,
    6,
    60,
    4,
    0,
    -5,
    'Sow in cool ground along a trellis and keep evenly moist. Pick regularly before summer heat.',
  ),
  plant(
    14,
    'Coneflower',
    'Flowers',
    18,
    0.125,
    6,
    120,
    3,
    9,
    1,
    'Grow in well-drained ground. Leave a few seed heads for birds. Seed-grown plants may bloom in year two.',
  ),
  plant(
    15,
    'Rosemary',
    'Herbs',
    24,
    0.125,
    6,
    100,
    3,
    10,
    2,
    'Choose a pot or freely draining raised bed. Bring tender varieties under cover before frost.',
  ),
]
export type Fixture = {
  id: string
  name: string
  group: 'Build' | 'Decor'
  w: number
  d: number
  h: number
  art?: number
}
function fixture(
  id: string,
  name: string,
  w: number,
  d: number,
  h: number,
  group: Fixture['group'] = 'Build',
  art?: number,
): Fixture {
  return { id, name, w, d, h, group, art }
}
export const fixtures = [
  fixture('bed', 'Raised bed', 6, 3, 11 / 12),
  fixture('plot', 'In-ground bed', 6, 3, 0),
  fixture('pot', 'Planter pot', 1.7, 1.7, 1.5),
  fixture('fence', 'Fence', 6, 0.25, 3),
  fixture('path', 'Stone path', 2, 6, 0),
  fixture('gravel', 'Gravel path', 3, 6, 0),
  fixture('arch', 'Garden arch', 4, 1.8, 6, 'Build', 5),
  fixture('trellis', 'Trellis', 5, 0.25, 5),
  fixture('shed', 'Garden shed', 6, 5, 7, 'Build', 3),
  fixture('house', 'House / building', 30, 22, 14),
  fixture('canopy', 'Tree', 10, 10, 18, 'Decor', 0),
  fixture('tree', 'Apple tree', 5, 5, 7, 'Decor', 0),
  fixture('rose', 'Rose bush', 2, 2, 2, 'Decor', 1),
  fixture('bench', 'Bench', 4, 1.6, 2.5, 'Decor', 4),
  fixture('can', 'Watering can', 1.5, 0.9, 1.2, 'Decor', 2),
  fixture('daisies', 'Daisies', 1, 1, 0.8, 'Decor', 6),
  fixture('pond', 'Pond', 5, 3, 0, 'Decor'),
  fixture('barrel', 'Rain barrel', 2, 2, 3, 'Decor'),
  fixture('rock', 'Boulder', 1.5, 1.4, 0.9, 'Decor'),
]
export type CatalogItem = Plant | Fixture
export function isPlant(p: CatalogItem): p is Plant {
  return 'sprite' in p
}
export type Item = {
  id: string
  type: string
  x: number
  y: number
  w: number
  d: number
  h: number
  date?: string
  shade?: number
  material?: string
  // Vertices are fractions of this item's bounding box so moving, rotating
  // and resizing a mapped feature preserve its outline.
  shape?: [number, number][]
  source?: 'Overture' | 'Microsoft' | 'AI' | 'Traced'
}
export type Site = { name: string; lat: number; lon: number }
export type Terrain = { size: number; feet: number[]; source: 'USGS 3DEP' | 'Mapzen' }
export type SiteMap = { id: string; width: number; depth: number; terrain?: Terrain; aerial: boolean }
export type Garden = {
  id: string
  name: string
  width: number
  depth: number
  items: Item[]
  site?: Site
  map?: SiteMap
  frost: string
  year: number
}
export type Workspace = { gardens: Garden[]; active: string; custom: Plant[] }
export type Point = { x: number; y: number }
export const uid = () => crypto.randomUUID()
export const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n))
export const round = (n: number) => Math.round(n * 100) / 100
export const year = new Date().getFullYear()
export const iso = (d: Date) => d.toISOString().slice(0, 10)
export const delta = (a: string, b: string) => Math.round((Date.parse(a) - Date.parse(b)) / 86400000)
export const addDays = (d: string, days: number) => iso(new Date(Date.parse(d) + days * 86400000))
export const pretty = (date: string, full = false) =>
  new Date(date).toLocaleDateString('en-US', {
    timeZone: 'UTC',
    month: 'short',
    day: 'numeric',
    year: full ? 'numeric' : undefined,
  })
export const plantingDate = (p: Plant, g: Garden) => addDays(g.frost, p.afterFrost * 7)
export const daysToPick = (p: Plant, date: string) => addDays(date, p.days)
export const method = (p: Plant) =>
  p.indoor ? 'Start indoors' : p.depth === 0 ? 'Plant crown' : 'Direct sow'
export const isBed = (i: Item) => ['bed', 'plot', 'pot'].includes(i.type)
export const contains = (i: Item, p: Point) =>
  Math.abs(i.x - p.x) <= i.w / 2 && Math.abs(i.y - p.y) <= i.d / 2
export const bedAt = (items: Item[], p: Point) => items.findLast((i) => isBed(i) && contains(i, p))
export function locate(i: Item, p: Point, g: Garden): Item {
  const w = Math.min(g.width, i.w),
    d = Math.min(g.depth, i.d)
  return {
    ...i,
    w,
    d,
    x: round(clamp(p.x, w / 2, g.width - w / 2)),
    y: round(clamp(p.y, d / 2, g.depth - d / 2)),
  }
}
export function makeItem(t: CatalogItem, p: Point, g: Garden): Item {
  const size = isPlant(t)
    ? { w: t.spacing / 12, d: t.spacing / 12, h: t.height, date: plantingDate(t, g) }
    : { w: t.w, d: t.d, h: t.h }
  return locate({ id: uid(), type: t.id, ...p, ...size }, p, g)
}
export function updateItem(g: Garden, item: Item, rotate = false): Garden {
  const old = g.items.find((i) => i.id === item.id)!
  const next = locate(item, item, g)
  if (rotate && item.shape) next.shape = item.shape.map(([x, y]) => [1 - y, x])
  const carrying = isBed(old) && (old.x !== next.x || old.y !== next.y || rotate)
  const items = g.items.map((i) => {
    if (i.id === next.id) return next
    if (!carrying || !i.date || bedAt(g.items, i)?.id !== next.id) return i
    const x = i.x - old.x,
      y = i.y - old.y
    return locate(i, { x: next.x + (rotate ? -y : x), y: next.y + (rotate ? x : y) }, g)
  })
  return { ...g, items }
}
export function blank(name: string, width = 24, depth = 18, season = year): Garden {
  return { id: uid(), name, width, depth, items: [], year: season, frost: season + '-04-15' }
}
export function example(): Garden {
  const g = blank('Backyard Garden')
  g.site = { name: 'Portland, OR', lat: 45.52, lon: -122.68 }
  g.frost = year + '-04-05'
  const put = (type: string, x: number, y: number, w?: number, d?: number, h?: number) => {
    const f = fixtures.find((f) => f.id === type)!
    const item = { ...makeItem(f, { x, y }, g), w: w ?? f.w, d: d ?? f.d, h: h ?? f.h, x, y }
    g.items.push(item)
  }
  const dates = [
    '05-10',
    '05-16',
    '06-01',
    '05-20',
    '05-01',
    '05-05',
    '05-17',
    '04-28',
    '06-20',
    '04-10',
    '05-05',
    '05-10',
    '05-15',
    '03-15',
    '04-14',
    '04-15',
  ]
  const row = (sprite: number, x: number, y: number, count: number, gap: number) => {
    const plant = crops[sprite]
    for (let i = 0; i < count; i++) {
      g.items.push({ ...makeItem(plant, { x: x + i * gap, y }, g), date: year + '-' + dates[sprite] })
    }
  }
  put('fence', 5.1, 0.25, 10, 0.24, 2.65)
  put('fence', 18.8, 0.25, 10.2, 0.24, 2.65)
  put('fence', 0.22, 8.2, 0.24, 16.1, 2.65)
  put('path', 12, 9, 2.2, 17.7)
  put('path', 11.9, 9.5, 20.8, 1.8)
  put('arch', 12, 1.25, 4.2, 2, 5.6)
  put('tree', 2.4, 4.3, 4.7, 4.7, 5.4)
  put('rose', 1.65, 6.55)
  put('rose', 1.55, 7.7)
  for (const x of [6.7, 17.3]) for (const y of [6.2, 12.85]) put('bed', x, y, 7.3, 3.8)
  row(0, 4.25, 5.48, 3, 2.4)
  row(3, 3.85, 7.25, 6, 1.13)
  row(5, 14.85, 5.48, 4, 1.66)
  row(1, 14.42, 7, 9, 0.72)
  row(1, 14.42, 7.65, 9, 0.72)
  row(2, 3.95, 11.74, 5, 1.35)
  row(2, 3.95, 12.9, 5, 1.35)
  row(8, 3.88, 14.05, 8, 0.8)
  row(11, 14.8, 12.05, 4, 1.68)
  row(4, 14.5, 13.85, 5, 1.4)
  row(7, 4.65, 1.35, 4, 1.64)
  row(9, 15.1, 1.35, 2, 1.8)
  put('bench', 20.3, 1.95, 4.35, 1.6, 2.5)
  put('rose', 23, 2)
  row(9, 22.65, 4.25, 1, 1)
  row(9, 22.65, 6.1, 1, 1)
  row(14, 22.7, 7.95, 1, 1)
  row(14, 1.55, 11.5, 1, 1)
  row(9, 1.4, 13.35, 1, 1)
  row(9, 1.4, 15.2, 1, 1)
  row(10, 2.65, 16.35, 5, 1.16)
  row(15, 16.2, 16.25, 1, 0)
  row(10, 17.95, 16.25, 2, 1.15)
  put('can', 9.4, 15.95, 1.95, 1.15, 1.55)
  for (const [x, y, s, n] of [
    [22.57, 12.55, 1.85, 15],
    [22.72, 14.6, 1.6, 10],
    [21.25, 15.8, 1.75, 9],
  ]) {
    put('pot', x, y, s, s, 1.25)
    row(n, x, y, 1, 0)
  }
  return g
}
export function initial(): Workspace {
  const g = example()
  return { gardens: [g], custom: [], active: g.id }
}
export function cutList(i: Item) {
  // Butt joints, nominal 2 × 6 boards (actual 1.5 × 5.5 inches).
  const length = round(Math.max(i.w, i.d) * 12),
    width = round(Math.min(i.w, i.d) * 12)
  const courses = Math.max(1, Math.round((i.h * 12) / 5.5)),
    height = courses * 5.5
  const parts = [
    { label: 'Long sides', stock: '2 × 6', qty: courses * 2, length },
    { label: 'Short sides', stock: '2 × 6', qty: courses * 2, length: round(width - 3) },
    { label: 'Inside corners', stock: '4 × 4', qty: 4, length: height },
  ]
  return {
    parts,
    soil: round((((length - 3) * (width - 3) - 4 * 3.5 * 3.5) * (height - 1)) / 1728),
    screws: 16 * courses,
    height,
  }
}
