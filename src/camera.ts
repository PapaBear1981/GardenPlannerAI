import { elevation, type Vertex as XY } from './land.ts'
import type { Garden, Point } from './model.ts'

export type View = {
  w: number
  h: number
  flat: boolean
  zoom: number
  pan: Point
  grid: boolean
  light: boolean
  contours?: boolean
}
export function projection(g: Garden, v: View) {
  const cos = v.flat ? 1 : 0.8660254,
    sin = v.flat ? 0 : 0.5,
    tilt = v.flat ? 1 : 0.52,
    up = v.flat ? 0 : 0.842
  const sizeX = g.width * cos + g.depth * sin,
    sizeY = (g.width * sin + g.depth * cos) * tilt
  const pad = v.flat ? 0.7 : Math.min(4.6, Math.max(3, Math.min(g.width, g.depth) * 0.2))
  const map = g.map,
    terrain = map?.terrain
  // Compress exceptionally steep relief in the drawing so projected ground
  // never folds over itself. Planning computations retain measured heights.
  let relief = 1
  if (map && terrain && !v.flat) {
    const n = terrain.size
    let steepest = 0
    for (let i = 0; i < n * n; i++) {
      const dx = i % n !== n - 1 ? ((terrain.feet[i + 1] - terrain.feet[i]) * (n - 1)) / map.width : 0
      const dy = i < n * (n - 1) ? ((terrain.feet[i + n] - terrain.feet[i]) * (n - 1)) / map.depth : 0
      steepest = Math.max(steepest, dx, dy)
    }
    relief = Math.min(1, 0.34 / steepest)
  }
  const absolute = (x: number, y: number, z: number): XY => [
    (x - g.width / 2) * cos - (y - g.depth / 2) * sin,
    ((x - g.width / 2) * sin + (y - g.depth / 2) * cos) * tilt - up * z,
  ]
  const project = (x: number, y: number, z = 0): XY => absolute(x, y, z + relief * elevation(g, x, y))
  let top = -sizeY / 2 - pad * 0.88,
    bottom = sizeY / 2 + pad * 0.12
  if (g.map && !v.flat) {
    top = Math.min(top, project(0, 0)[1] - 2)
    for (const item of g.items) {
      if (!item.source) continue
      const reach = item.type === 'canopy' ? 0 : 1
      top = Math.min(
        top,
        project(item.x - (reach * item.w) / 2, item.y - (reach * item.d) / 2, item.h)[1] - 1,
      )
    }
    bottom += 1
  }
  const s = Math.max(0.1, Math.min((v.w * 0.93) / (sizeX + 1.2), (v.h * 0.92) / (bottom - top)) * v.zoom)
  const ox = v.w / 2 + v.pan.x,
    oy = v.h / 2 + v.pan.y - (v.flat ? 0 : ((bottom + top) * s) / 2)
  const unproject = (x: number, y: number, z = 0): Point => {
    const a = (x - ox) / s,
      b = ((y - oy) / s + up * z) / tilt
    const X = cos * a + sin * b + g.width / 2,
      Y = cos * b - sin * a + g.depth / 2
    if (!terrain || v.flat) return { x: X, y: Y }
    // Solve for the point on the actual ground beneath the cursor.
    let lo = 0,
      hi = (Math.max(...terrain.feet) * up * relief) / tilt
    for (let iter = 0; iter < 22; iter++) {
      const t = (lo + hi) / 2
      if (elevation(g, X + sin * t, Y + cos * t) * up * relief > t * tilt) lo = t
      else hi = t
    }
    return { x: X + sin * lo, y: Y + cos * lo }
  }
  return { s, ox, oy, project, absolute, unproject, cos, sin, tilt, up, relief }
}
