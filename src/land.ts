import type { Item, Point, Garden, Site, Terrain } from './model.ts'
import { round, clamp, uid } from './model.ts'

export type Vertex = [number, number]
export type Boundary = { x: number; y: number; w: number; d: number }
export type Mapped = {
  type: string
  pts: Vertex[]
  h: number
  source: 'Overture' | 'Microsoft'
  wall?: boolean
}
export type Survey = {
  features: Mapped[]
  terrain: Terrain | null
  coverage: { structures: boolean; land: boolean }
}

export function centered(site: Site, area: Boundary, span: number) {
  const feetPerDegree = (6378137 * Math.PI) / 180 / 0.3048
  return {
    ...site,
    lat: site.lat - ((area.y + area.d / 2 - 0.5) * span) / feetPerDegree,
    lon:
      site.lon +
      ((area.x + area.w / 2 - 0.5) * span) / (feetPerDegree * Math.cos((site.lat * Math.PI) / 180)),
  }
}
export function frame(center: Point, w: number, d: number, span: number): Boundary {
  const width = clamp(w / span, 0.001, 1),
    depth = clamp(d / span, 0.001, 1)
  return {
    x: clamp(center.x - width / 2, 0, 1 - width),
    y: clamp(center.y - depth / 2, 0, 1 - depth),
    w: width,
    d: depth,
  }
}
export function sample(t: Terrain, x: number, y: number) {
  const n = t.size
  const u = clamp(x, 0, 1) * (n - 1),
    v = clamp(y, 0, 1) * (n - 1)
  const a = Math.min(Math.floor(u), n - 2),
    b = Math.min(Math.floor(v), n - 2)
  const row = (i: number) => t.feet[i * n + a] * (1 - u + a) + t.feet[i * n + a + 1] * (u - a)
  return row(b) * (1 - v + b) + row(b + 1) * (v - b)
}
export function subsetTerrain(terrain: Terrain | null | undefined, area: Boundary): Terrain | undefined {
  if (!terrain) return
  const size = 17
  const samples = Array.from({ length: size * size }, (_, i) =>
    round(
      sample(
        terrain,
        area.x + ((i % size) * area.w) / (size - 1),
        area.y + (Math.floor(i / size) * area.d) / (size - 1),
      ),
    ),
  )
  const low = Math.min(...samples)
  return { size, source: terrain.source, feet: samples.map((v) => round(v - low)) }
}
export function elevation(g: Garden, x: number, y: number) {
  const map = g.map
  return map?.terrain ? sample(map.terrain, x / map.width, y / map.depth) : 0
}
export const contourInterval = (maximum: number) =>
  maximum > 16 ? 5 : maximum > 8 ? 2 : maximum < 1 ? 0.25 : 1
export function range(t: Terrain) {
  return round(Math.max(...t.feet) - Math.min(...t.feet))
}
export function vertices(i: Item): Vertex[] {
  return (
    i.shape ?? [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ]
  ).map(([x, y]) => [i.x + (x - 0.5) * i.w, i.y + (y - 0.5) * i.d])
}
export function inPolygon(pts: Vertex[], x: number, y: number) {
  let inside = false
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [a, b] = pts[i],
      [d, e] = pts[j]
    if (b > y !== e > y && x < ((d - a) * (y - b)) / (e - b) + a) inside = !inside
  }
  return inside
}
export function distanceToEdge(pts: Vertex[], x: number, y: number) {
  let distance = Infinity
  for (let i = 0; i < pts.length; i++) {
    const [a, b] = pts[i],
      [u, v] = pts[(i + 1) % pts.length]
    const dx = u - a,
      dy = v - b
    const t = clamp(((x - a) * dx + (y - b) * dy) / (dx * dx + dy * dy || 1), 0, 1)
    distance = Math.min(distance, Math.hypot(x - a - t * dx, y - b - t * dy))
  }
  return distance
}
export function intersectsItem(i: Item, x: number, y: number, radius: number) {
  if (Math.abs(i.x - x) > i.w / 2 + radius || Math.abs(i.y - y) > i.d / 2 + radius) return false
  if (!i.shape) return true
  const pts = vertices(i)
  return inPolygon(pts, x, y) || distanceToEdge(pts, x, y) < radius + 0.15
}
// Parametric ray height at the first intersection with a wall, in feet.
export function rayHeight(pts: Vertex[], p: Point, x: number, y: number) {
  if (inPolygon(pts, p.x, p.y)) return 0
  let first = Infinity
  for (let i = 0; i < pts.length; i++) {
    const [a, b] = pts[i],
      [u, v] = pts[(i + 1) % pts.length]
    const dx = u - a,
      dy = v - b
    const det = x * dy - y * dx
    if (!det) continue
    const t = ((a - p.x) * dy - (b - p.y) * dx) / det
    const along = ((a - p.x) * y - (b - p.y) * x) / det
    if (along >= 0 && along <= 1 && t >= 0) first = Math.min(first, t)
  }
  return first
}

// Clip polygons and individual line segments without pulling features from
// neighboring lots onto the edges of the plan.
function clip(points: Vertex[], line: boolean): Vertex[] {
  for (const axis of [0, 1]) {
    for (const side of [0, 1]) {
      const output: Vertex[] = []
      for (let i = 0; i < points.length; i++) {
        const b = points[i],
          a = points[(i + points.length - 1) % points.length]
        const inside = (v: Vertex) => (side === 0 ? v[axis] >= 0 : v[axis] <= 1)
        if ((!line || i > 0) && inside(a) !== inside(b)) {
          const t = (side - a[axis]) / (b[axis] - a[axis])
          output.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])])
        }
        if (inside(b)) output.push(b)
      }
      points = output
    }
  }
  return points
}
export function tracedLine(
  a: Vertex,
  b: Vertex,
  width: number,
  depth: number,
  source: Item['source'] = 'Traced',
  h = 5,
): Item {
  const x0 = a[0] * width,
    y0 = a[1] * depth,
    x1 = b[0] * width,
    y1 = b[1] * depth
  const w = Math.max(0.25, Math.abs(x1 - x0)),
    d = Math.max(0.25, Math.abs(y1 - y0))
  const x = clamp((x0 + x1) / 2, w / 2, width - w / 2),
    y = clamp((y0 + y1) / 2, d / 2, depth - d / 2)
  const endpoint = (a: number, b: number): Vertex => [
    +(0.5 + (a - x) / w).toFixed(5),
    +(0.5 + (b - y) / d).toFixed(5),
  ]
  return {
    id: uid(),
    type: 'fence',
    x: round(x),
    y: round(y),
    w: round(w),
    d: round(d),
    h,
    source,
    shape: [endpoint(x0, y0), endpoint(x1, y1)],
  }
}
export function mapFeatures(survey: Survey | undefined, area: Boundary, w: number, d: number) {
  const items: Item[] = []
  if (!survey || w < 4 || d < 4) return items
  for (const f of survey.features) {
    const points = f.pts.map(([x, y]): Vertex => [(x - area.x) / area.w, (y - area.y) / area.d])
    if (f.type === 'canopy') {
      const [a, b] = points[0]
      if (a < 0 || a > 1 || b < 0 || b > 1) continue
      const diameter = Math.min(f.h * 0.6, w, d)
      items.push({
        type: f.type,
        id: uid(),
        x: round(a * w),
        y: round(b * d),
        w: round(diameter),
        d: round(diameter),
        h: f.h,
        source: f.source,
      })
    } else if (f.type === 'fence') {
      points.slice(1).forEach((p, k) => {
        const [a, b] = clip([points[k], p], true)
        if (!b || Math.hypot((b[0] - a[0]) * w, (b[1] - a[1]) * d) < 1) return
        const line = tracedLine(a, b, w, d, f.source, f.h)
        if (f.wall) line.material = 'Wall'
        items.push(line)
      })
    } else {
      const clipped = clip(points, false)
      if (clipped.length < 3) continue
      const xs = clipped.map(([x]) => x * w),
        ys = clipped.map(([, y]) => y * d)
      const left = Math.min(...xs),
        top = Math.min(...ys)
      const width = Math.max(...xs) - left,
        depth = Math.max(...ys) - top
      const polygonArea =
        Math.abs(
          xs.reduce((a, x, i) => a + x * ys[(i + 1) % ys.length] - ys[i] * xs[(i + 1) % xs.length], 0),
        ) / 2
      if (width < 1 || depth < 1 || polygonArea < 8) continue
      const shape = clipped
        .map((_, k): Vertex => [+((xs[k] - left) / width).toFixed(5), +((ys[k] - top) / depth).toFixed(5)])
        .filter(
          ([x, y], i, list) => x !== list[(i + 1) % list.length][0] || y !== list[(i + 1) % list.length][1],
        )
      if (shape.length >= 3)
        items.push({
          id: uid(),
          type: f.type,
          x: round(left + width / 2),
          y: round(top + depth / 2),
          w: round(width),
          d: round(depth),
          h: f.h,
          shape,
          source: f.source,
        })
    }
  }
  return items
    .sort(
      (a, b) =>
        Number(b.type === 'house') - Number(a.type === 'house') ||
        Math.hypot(a.x - w / 2, a.y - d / 2) - Math.hypot(b.x - w / 2, b.y - d / 2),
    )
    .slice(0, 120)
}
