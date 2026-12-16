import { fixtures, isBed, bedAt, clamp, cutList } from './model.ts'
import type { Garden, Item, Plant, Point } from './model.ts'
import { stage, sunlight, textureSize } from './growing.ts'

type XY = [number, number]
type Ctx = CanvasRenderingContext2D
type Paint = string | CanvasGradient | CanvasPattern
export type View = {
  w: number
  h: number
  flat: boolean
  zoom: number
  pan: Point
  grid: boolean
  light: boolean
}
export type Hit = { item: Item; has: (x: number, y: number) => boolean }
const planes = ['plot', 'path', 'gravel', 'pond']
const sprites = ['plants', 'objects'].map((name) => {
  const img = new Image()
  img.src = '/' + name + '.webp'
  return img
})
export const loaded = Promise.all(sprites.map((i) => i.decode()))
function rand(seed: number) {
  let n = seed
  return () => {
    n = (Math.imul(n, 1664525) + 1013904223) >>> 0
    return n / 4294967296
  }
}
export function projection(g: Garden, v: View) {
  const cos = v.flat ? 1 : 0.8660254,
    sin = v.flat ? 0 : 0.5,
    tilt = v.flat ? 1 : 0.52,
    up = v.flat ? 0 : 0.842
  const sizeX = g.width * cos + g.depth * sin,
    sizeY = (g.width * sin + g.depth * cos) * tilt
  const pad = v.flat ? 0.7 : Math.min(4.6, Math.max(3, Math.min(g.width, g.depth) * 0.2))
  const s = Math.max(0.1, Math.min((v.w * 0.93) / (sizeX + 1.2), (v.h * 0.92) / (sizeY + pad)) * v.zoom)
  const ox = v.w / 2 + v.pan.x,
    oy = v.h / 2 + v.pan.y + (v.flat ? 0 : pad * s * 0.38)
  const project = (x: number, y: number, z = 0): XY => [
    (x - g.width / 2) * cos - (y - g.depth / 2) * sin,
    ((x - g.width / 2) * sin + (y - g.depth / 2) * cos) * tilt - up * z,
  ]
  const unproject = (x: number, y: number, z = 0): Point => {
    const a = (x - ox) / s,
      b = ((y - oy) / s + up * z) / tilt
    return { x: cos * a + sin * b + g.width / 2, y: cos * b - sin * a + g.depth / 2 }
  }
  return { s, ox, oy, project, unproject, cos, sin, tilt, up }
}
function path(c: Ctx, pts: XY[], closed = true) {
  c.beginPath()
  for (const [x, y] of pts) c.lineTo(x, y)
  if (closed) c.closePath()
}
function poly(c: Ctx, pts: XY[], fill: Paint, edge?: string, line = 0.025) {
  path(c, pts)
  c.fillStyle = fill
  c.fill()
  if (edge) {
    c.lineWidth = line
    c.strokeStyle = edge
    c.stroke()
  }
}
function stroke(c: Ctx, pts: XY[], color: string, w: number) {
  path(c, pts, false)
  c.strokeStyle = color
  c.lineWidth = w
  c.stroke()
}
function dot(c: Ctx, x: number, y: number, r: number, d: number, style: Paint) {
  c.fillStyle = style
  c.beginPath()
  c.ellipse(x, y, r, d, 0, 0, Math.PI * 2)
  c.fill()
}
function gradient(c: Ctx, x: number, y: number, endX: number, endY: number, colors: string[]) {
  const grad = c.createLinearGradient(x, y, endX, endY)
  colors.forEach((clr, i) => grad.addColorStop(i / (colors.length - 1), clr))
  return grad
}
function shadow(c: Ctx, x: number, y: number, r: number, d: number, strength = 0.45) {
  c.save()
  c.translate(x, y)
  c.scale(r, d)
  const fade = c.createRadialGradient(0, 0, 0, 0, 0, 1)
  fade.addColorStop(0, 'rgba(36,29,12,' + strength + ')')
  fade.addColorStop(0.5, 'rgba(42,32,16,' + strength * 0.64 + ')')
  fade.addColorStop(1, 'rgba(34,32,16,0)')
  dot(c, 0, 0, 1, 1, fade)
  c.restore()
}
const textures = new Map<string, HTMLCanvasElement>()
function texture(c: Ctx, mode: string) {
  let canvas = textures.get(mode)
  const grass = mode === 'grass'
  if (!canvas) {
    canvas = document.createElement('canvas')
    canvas.width = 768
    canvas.height = 768
    const cc = canvas.getContext('2d')!,
      r = rand(257)
    cc.fillStyle = grass ? '#a5c661' : mode === 'soil' ? '#60402a' : '#d3b48a'
    cc.fillRect(0, 0, 768, 768)
    for (let i = 0; i < 2600; i++) {
      const size = r() * 31 + 4
      const color = grass ? (r() > 0.5 ? '#45792612' : '#edfa6d24') : r() > 0.5 ? '#35211417' : '#ffd78d0d'
      dot(cc, r() * 768, r() * 768, size * 1.7, size, color)
    }
    const colors = grass
      ? ['#e2ef8a66', '#ffffb844', '#ecff9270', '#4e82244a', '#43731433', '#337f221c']
      : ['#ffdda66e', '#eac39255', '#2c140ed1', '#381f136e', '#281e19a1']
    for (let i = 0; i < 46000; i++) {
      const x = r() * 768,
        y = r() * 768,
        s = 0.5 + Math.pow(r(), 2) * 2.4
      const color = colors[Math.floor(r() * colors.length)]
      if (grass)
        stroke(
          cc,
          [
            [x, y],
            [x + s * (2 * r() - 1), y - s * 1.6],
          ],
          color,
          s * 0.55,
        )
      else dot(cc, x, y, s, s * 0.7, color)
    }
    textures.set(mode, canvas)
  }
  const p = c.createPattern(canvas, 'repeat')!
  p.setTransform(new DOMMatrix().scale(0.016))
  return p
}
// Pixel bounds in the two texture atlases, with each stem anchored independently.
const rows = [
  [0, 306, 625, 920, 1254],
  [0, 403, 843, 1254],
]
function spriteRect(sheet: number, n: number): [number, number, number, number] {
  const count = sheet ? 3 : 4,
    size = 1254 / count,
    row = Math.floor(n / count)
  const x = (n % count) * size,
    y = rows[sheet][row]
  return [Math.ceil(x) + 2, y + 2, Math.floor(size) - 4, rows[sheet][row + 1] - y - 4]
}
const masks = new Map<number, ImageData>()
function mask(sheet: number, n: number) {
  const key = sheet * 20 + n
  if (!masks.has(key)) {
    const tile = document.createElement('canvas')
    tile.width = tile.height = 64
    const c = tile.getContext('2d')!
    c.drawImage(sprites[sheet], ...spriteRect(sheet, n), 0, 0, 64, 64)
    masks.set(key, c.getImageData(0, 0, 64, 64))
  }
  return masks.get(key)!
}
function sprite(c: Ctx, sheet: number, n: number, x: number, y: number, w: number, h: number, flip = false) {
  if (!sprites[sheet].naturalWidth) return
  c.save()
  c.translate(x, y)
  if (flip) c.scale(-1, 1)
  c.drawImage(sprites[sheet], ...spriteRect(sheet, n), -w / 2, -h, w, h)
  c.restore()
}
function inPoly(pts: XY[], x: number, y: number) {
  let inside = false
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [a, b] = pts[i],
      [d, e] = pts[j]
    if (b > y !== e > y && x < ((d - a) * (y - b)) / (e - b) + a) inside = !inside
  }
  return inside
}
export function render(
  c: Ctx,
  g: Garden,
  v: View,
  plants: Plant[],
  day: string,
  selected?: string,
  ghost?: Item,
) {
  const { s, ox, oy, project: P, cos, sin, tilt } = projection(g, v)
  const hits: Hit[] = []
  const rect = (x: number, y: number, w: number, d: number, z = 0): XY[] => [
    P(x - w / 2, y - d / 2, z),
    P(x + w / 2, y - d / 2, z),
    P(x + w / 2, y + d / 2, z),
    P(x - w / 2, y + d / 2, z),
  ]
  const outline = (i: Item, z = 0, pad = 0) => rect(i.x, i.y, i.w + pad, i.d + pad, z)
  const W = g.width,
    D = g.depth
  const turf = rect(W / 2, D / 2, W, D)
  const r = rand(52)
  c.save()
  c.clearRect(0, 0, v.w, v.h)
  c.translate(ox, oy)
  c.scale(s, s)
  c.lineCap = 'round'
  c.lineJoin = 'round'
  const prism = (a: XY[], b: XY[], sides: Paint[], top: Paint, edge?: string, thickness = 0.02) => {
    if (!v.flat) {
      for (const j of [1, 2]) {
        poly(c, [a[j], a[j + 1], b[j + 1], b[j]], sides[j - 1], edge, thickness)
      }
    }
    poly(c, b, top, edge, thickness)
  }
  function box(
    x: number,
    y: number,
    w: number,
    d: number,
    z: number,
    h: number,
    colors: string[],
    border = '#54311966',
    line = 0.019,
  ) {
    prism(rect(x, y, w, d, z), rect(x, y, w, d, z + h), colors, colors[2], border, line)
  }
  const base = rect(W / 2, D / 2, W, D, -0.48)
  c.save()
  c.shadowColor = '#26341e35'
  c.shadowOffsetY = s * 0.55
  c.shadowOffsetX = s * 0.1
  c.shadowBlur = s * 0.86
  poly(c, base, '#625039')
  c.restore()
  prism(base, turf, ['#84613c', '#ac8050'], '#98b745')
  if (!v.flat) {
    for (let a = 1; a <= 2; a++) {
      const [x, y] = turf[a],
        [tx, ty] = turf[a + 1]
      for (let k = 0; k < Math.min(1400, (W + D) * 20); k++) {
        const t = r(),
          u = x + (tx - x) * t,
          b = y + (ty - y) * t
        dot(
          c,
          u,
          b + 0.09 + r() * 0.28,
          0.012 + r() * 0.045,
          0.01 + r() * 0.022,
          r() < 0.45 ? '#39271742' : '#ffe5aa48',
        )
        stroke(
          c,
          [
            [u, b - 0.012],
            [u, b + 0.035 + r() * 0.13],
          ],
          r() > 0.5 ? '#709233' : '#809c39',
          0.055,
        )
      }
    }
  }
  poly(c, turf, texture(c, 'grass'), '#70933b', 0.035)
  c.save()
  path(c, turf)
  c.clip()
  const light = gradient(c, turf[3][0], turf[0][1], turf[1][0], turf[2][1], [
    '#fef58b4d',
    '#e6f97600',
    '#51822c38',
  ])
  poly(c, turf, light)
  for (let n = 0; n < Math.min(W * D * 1.5, 1200); n++) {
    const a = r() * W,
      b = r() * D
    if (Math.min(a, b, W - a, D - b) > 1.6 && r() < 0.74) continue
    const [x, y] = P(a, b)
    if (r() < 0.19) {
      dot(c, x, y, 0.09, 0.05, '#47632255')
      dot(c, x, y - 0.034, 0.065, 0.05, r() > 0.45 ? '#fff9e1' : '#ffe868')
      dot(c, x, y - 0.034, 0.025, 0.023, '#ecb51f')
    } else {
      const color = r() < 0.45 ? '#5f9a32a1' : '#d7e979dc'
      for (let k = -1; k <= 1; k++)
        stroke(
          c,
          [
            [x, y],
            [x + k * 0.07, y - 0.06 - r() * 0.12],
          ],
          color,
          0.03,
        )
    }
  }
  c.restore()
  function route(i: Item) {
    if (i.type === 'pond') {
      const [x, y] = P(i.x, i.y)
      dot(c, x, y, i.w / 2, (i.d * tilt) / 2, '#978b6a')
      dot(
        c,
        x,
        y,
        i.w * 0.46,
        i.d * tilt * 0.435,
        gradient(c, x, y - 0.6, x, y + 0.6, ['#266764', '#6baf98', '#add8be']),
      )
      for (let a = 0; a < Math.PI * 2; a += 0.4)
        dot(c, x + Math.cos(a) * i.w * 0.49, y + Math.sin(a) * i.d * tilt * 0.49, 0.23, 0.16, '#b8b09a')
    } else if (i.type === 'path') {
      const count = Math.min(120, Math.max(1, Math.round(Math.max(i.w, i.d) / 1.6)))
      const along = i.w > i.d
      const w = (along ? i.w / count : i.w) * 0.89,
        d = (along ? i.d : i.d / count) * 0.89
      for (let j = 0; j < count; j++) {
        const x = i.x + (along ? i.w * ((j + 0.5) / count - 0.5) : 0),
          y = i.y + (along ? 0 : i.d * ((j + 0.5) / count - 0.5))
        const pts: XY[] = [
          [-0.43, -0.5],
          [0.34, -0.5],
          [0.5, -0.35],
          [0.5, 0.32],
          [0.34, 0.5],
          [-0.3, 0.5],
          [-0.5, 0.36],
          [-0.5, -0.36],
        ]
        const p = pts.map(([a, b]) => P(x + w * (a + r() * 0.085), y + d * (b + r() * 0.085), 0.045))
        poly(
          c,
          p.map(([a, b]) => [a + 0.035, b + 0.084]),
          '#756948a6',
          '#515d2445',
          0.06,
        )
        poly(c, p, ['#e1d4b8', '#cbc5ae', '#d8cdb4', '#e3d7bd'][Math.floor(r() * 4)], '#fff5d6', 0.023)
        for (let t = 0; t < 32; t++) {
          const [a, b] = P(x + (r() - 0.5) * w * 0.84, y + (r() - 0.5) * d * 0.84, 0.04)
          dot(c, a, b, r() * 0.045, 0.014, '#73543341')
        }
      }
    } else poly(c, outline(i), texture(c, i.type === 'gravel' ? 'gravel' : 'soil'), '#71543466')
    const border = outline(i)
    hits.push({ item: i, has: (x, y) => inPoly(border, x, y) })
  }
  g.items.filter((i) => planes.includes(i.type)).forEach(route)
  for (const i of g.items) {
    if (i.date || i.h === 0) continue
    const [x, y] = P(i.x, i.y)
    if (i.type === 'tree') shadow(c, x + 1.2, y + 0.4, i.w * 0.72, i.w * 0.36, 0.5)
    if (['bed', 'house', 'fence', 'trellis', 'shed'].includes(i.type)) {
      c.save()
      c.translate(i.h * 0.19, i.h * 0.17)
      poly(c, outline(i, 0, 0.09), '#2e300e38', '#383b1b17', 0.13)
      c.restore()
    } else shadow(c, x + 0.14, y + 0.035, Math.max(i.w, i.d) * 0.69, Math.max(i.w, i.d) * 0.32)
  }
  function fence(i: Item) {
    const along = i.w > i.d,
      length = along ? i.w : i.d,
      trellis = i.type === 'trellis'
    const post = (t: number, w: number, h: number, z: number, wood: string[], offset = 0) => {
      const x = i.x + (along ? t : offset),
        y = i.y + (along ? offset : t)
      box(x, y, along ? w : 0.116, along ? 0.116 : w, z, h, wood)
      return [x, y]
    }
    const wood = ['#a2693d', '#d6a868', '#ffe5a2']
    for (const z of trellis ? [0.2, 0.4, 0.6, 0.8, 0.97] : [0.25, 0.69]) {
      post(0, length, 0.14, i.h * z, ['#744625', '#bb874d', '#edc284'], -0.08)
    }
    const n = Math.ceil(length / (trellis ? 0.9 : 0.56))
    for (let j = 0; j < n; j++) {
      const t = length * ((j + 0.5) / n - 0.5),
        w = trellis ? 0.11 : (length / n) * 0.72
      const h = i.h * (0.88 + 0.025 * r())
      const [x, y] = post(t, w, h, 0, wood)
      if (!trellis && !v.flat) {
        const [a, b] = P(x, y, h)
        const dx = ((along ? cos : -sin) * w) / 2,
          dy = ((along ? sin : cos) * tilt * w) / 2
        poly(
          c,
          [
            [a - dx, b - dy + 0.015],
            [a, b - 0.16],
            [a + dx, b + dy + 0.015],
          ],
          '#e8bd7b',
          '#af7943',
        )
        stroke(c, [P(x, y, 0.08), P(x, y, h * 0.96)], '#683e2538', 0.028)
        for (const z of [0.28, 0.72]) {
          const [k, l] = P(x, y, i.h * z)
          dot(c, k, l, 0.03, 0.032, '#674124')
        }
      }
    }
    const count = Math.ceil(length / 4.5)
    for (let j = 0; j <= count; j++) {
      const [x, y] = post((j / count - 0.5) * length, 0.28, i.h, 0, wood)
      box(x, y, 0.3, 0.3, 0, i.h, ['#996337', '#cb9355', '#f1c98a'])
      box(x, y, 0.38, 0.38, i.h, 0.1, ['#875330', '#ca9155', '#ffdda0'])
    }
  }
  function bed(i: Item) {
    const dark = i.material === 'Redwood',
      h = i.h
    const courses = cutList(i).height / 5.5
    const t = 0.14
    const wood = dark ? ['#824327', '#a75435', '#df9863'] : ['#96552b', '#c58247', '#ffca81']
    const plank = (x: number, y: number, w: number, d: number, along: boolean) => {
      for (let j = 0; j < courses; j++) {
        const z = (j * h) / courses
        box(x, y, w, d, z, h / courses, wood, '#542b15b5', 0.024)
        if (!v.flat) {
          for (let k = 0; k < Math.min(65, Math.ceil((w + d) * 4)); k++) {
            const pos = r() - 0.5,
              end = Math.min(0.49, pos + r() * 0.25)
            const depth = z + ((r() * 0.85 + 0.1) * h) / courses
            const grain = (f: number) => P(x + w * (along ? f : 0.5), y + d * (along ? 0.5 : f), depth)
            stroke(c, [grain(pos), grain(end)], r() < 0.5 ? '#57280854' : '#ffdb8a6b', r() * 0.027 + 0.014)
          }
          for (const sign of [-1, 1]) {
            const [a, b] = P(
              x + (along ? sign * (w / 2 - 0.21) : w / 2),
              y + (along ? d / 2 : sign * (d / 2 - 0.21)),
              z + h / courses / 2,
            )
            dot(c, a, b, 0.047, 0.049, '#4f3629')
            dot(c, a - 0.01, b - 0.013, 0.023, 0.021, '#dfc194')
          }
        }
      }
    }
    box(i.x, i.y, i.w, i.d, 0, h - 0.08, wood)
    poly(c, outline(i, h - 0.075, -t), texture(c, 'soil'), '#4d281b', 0.1)
    for (const sign of [-1, 1]) {
      plank(i.x, i.y + (sign * (i.d - t)) / 2, i.w, t, true)
      plank(i.x + (sign * (i.w - t)) / 2, i.y, t, i.d - 2 * t, false)
    }
    for (const a of [-1, 1])
      for (const b of [-1, 1]) {
        box(i.x + a * (i.w / 2 - 0.195), i.y + b * (i.d / 2 - 0.195), 0.29, 0.29, h - 0.12, 0.19, wood)
      }
  }
  function pot(i: Item, x: number, y: number) {
    const w = i.w / 2,
      b = i.type === 'barrel',
      Y = P(i.x, i.y, i.h)[1]
    const fill = gradient(
      c,
      x - w,
      Y,
      x + w,
      Y,
      b ? ['#553a23', '#c58b4a', '#7b4827'] : ['#994727', '#ef9d58', '#d66a37', '#8d391e'],
    )
    if (!v.flat) {
      dot(c, x, y, w * 0.74, w * 0.35, fill)
      poly(
        c,
        [
          [x - w * 0.96, Y],
          [x + w * 0.96, Y],
          [x + w * 0.74, y],
          [x - w * 0.74, y],
        ],
        fill,
      )
      dot(c, x, Y + 0.16, w, w * 0.5, b ? '#564c43' : '#883c1e')
      poly(
        c,
        [
          [x - w, Y],
          [x + w, Y],
          [x + w, Y + 0.13],
          [x - w, Y + 0.13],
        ],
        fill,
      )
    }
    dot(c, x, Y, w, w * tilt, b ? '#988366' : '#ffa56b')
    dot(c, x, Y, w * 0.87, w * 0.87 * tilt, b ? '#456f77' : texture(c, 'soil'))
  }
  if (v.light) {
    const step = Math.max(0.75, Math.sqrt((W * D) / 1800))
    for (let x = 0; x < W; x += step)
      for (let y = 0; y < D; y += step) {
        const w = Math.min(step, W - x),
          d = Math.min(step, D - y)
        const hours = sunlight(g, { x: x + w / 2, y: y + d / 2 }, day)
        poly(
          c,
          rect(x + w / 2, y + d / 2, w + 0.02, d + 0.02),
          hours >= 6 ? '#ffcf3c96' : hours >= 4 ? '#ff863990' : '#5c6aba96',
        )
      }
  }
  function gridLines(x: number, y: number, w: number, d: number, z: number) {
    const step = Math.max(1, Math.ceil(7 / s))
    for (let i = 0; i <= w; i += step) stroke(c, [P(x + i, y, z), P(x + i, y + d, z)], '#284a345e', 0.9 / s)
    for (let i = 0; i <= d; i += step) stroke(c, [P(x, y + i, z), P(x + w, y + i, z)], '#284a345e', 0.9 / s)
  }
  if (v.grid) gridLines(0, 0, W, D, 0.01)
  const defs = new Map(plants.map((p) => [p.id, p]))
  const depth = (i: Item) =>
    i.type === 'fence' && (i.x < 0.5 || i.y < 0.5)
      ? -1
      : i.x * sin + i.y * cos - (isBed(i) ? (i.w * sin) / 2 + (i.d * cos) / 2 + 0.1 : 0)
  function drawItem(i: Item) {
    if (planes.includes(i.type)) {
      if (i === ghost) route(i)
      return
    }
    const [x, y] = P(i.x, i.y)
    const bounds = outline(i, i.h)
    const shape: XY[] = v.flat ? bounds : [bounds[0], bounds[1], ...outline(i).slice(1), bounds[3]]
    function drawArt(sheet: number, n: number, x: number, y: number, w: number, h: number, flip = false) {
      sprite(c, sheet, n, x, y, w, h, flip)
      hits.push({
        item: i,
        has: (a, b) => {
          const dx = ((a - x) / w) * (flip ? -1 : 1) + 0.5,
            dy = (b - y) / h + 1
          if (dx < 0 || dy < 0 || dx >= 1 || dy >= 1) return false
          return mask(sheet, n).data[4 * (Math.floor(64 * dy) * 64 + Math.floor(64 * dx)) + 3] > 55
        },
      })
    }
    const p = defs.get(i.type)
    if (p) {
      const bed = bedAt(g.items, i)
      const Y = P(i.x, i.y, bed?.h ?? 0)[1]
      const { progress } = stage(p, i.date!, day)
      const volume = clamp(progress, 0, 1)
      const size = textureSize(p)
      const width = v.flat ? Math.max(0.38, (p.spacing / 12) * 0.98) : size
      const height = v.flat ? width : Math.max(size * 0.97, Math.min(size * 1.24, p.height * 0.85))
      const sprout = progress < 0.28,
        young = progress < 0.65
      const growth = progress < 0 ? 0.22 : clamp(0.24 + volume * 0.94, 0.24, 1)
      const w = width * growth,
        h = (young ? Math.min(height, width) : height) * growth
      if (progress < 0) {
        dot(c, x, Y, 0.13, 0.13 * tilt, '#f6e8bb')
        dot(c, x, Y, 0.073, 0.073 * tilt, '#976536')
        hits.push({ item: i, has: (a, b) => Math.hypot(a - x, b - Y) < 0.18 })
      } else {
        shadow(c, x + w * 0.055, Y, w * 0.66, w * 0.32, 0.84)
        const jitter = Math.sin(i.x * 20 + i.y * 19) * 0.05 + 1
        drawArt(
          young ? 1 : 0,
          young ? (sprout ? 7 : 8) : p.sprite,
          x,
          Y + (v.flat ? h * 0.5 : h * 0.13),
          w * jitter,
          h * jitter,
          i.x % 1 > 0.51,
        )
      }
      if (v.light) {
        const hours = i.shade ?? sunlight(g, i, day)
        dot(c, x, Y - h * 0.34, 0.16, 0.16, 'white')
        dot(c, x, Y - h * 0.34, 0.124, 0.124, hours >= 6 ? '#f9c123' : hours >= 4 ? '#f87922' : '#6462ae')
      }
      return
    }
    if (i.type === 'fence' || i.type === 'trellis') fence(i)
    else if (i.type === 'bed') {
      bed(i)
      if (v.grid) gridLines(i.x - i.w / 2, i.y - i.d / 2, i.w, i.d, i.h)
    } else if (i.type === 'pot' || i.type === 'barrel') pot(i, x, y)
    else if (i.type === 'house') {
      box(i.x, i.y, i.w, i.d, 0, i.h, ['#aa9885', '#e2cfb7', '#69777a'])
      stroke(c, [P(i.x - i.w / 2, i.y, i.h), P(i.x + i.w / 2, i.y, i.h)], '#4d5355', 0.14)
    } else if (i.type === 'rock') {
      dot(
        c,
        x,
        y - i.h * 0.28,
        i.w / 2,
        v.flat ? i.d / 2 : i.h * 0.55,
        gradient(c, x, y - i.h, x, y, ['#d6d5c6', '#777362']),
      )
    } else {
      const art = fixtures.find((f) => f.id === i.type)?.art
      if (art === undefined) return
      const w = v.flat
        ? i.w
        : i.type === 'shed'
          ? i.w * cos + i.d * sin
          : i.type === 'tree'
            ? i.w * 1.28
            : Math.max(i.w, i.d)
      const h = v.flat ? i.d : i.h * 0.88 + i.d * 0.24
      const flip = i.type === 'shed' || ((i.type === 'bench' || i.type === 'arch') && i.d > i.w)
      drawArt(1, art, x, y + (v.flat ? h * 0.5 : i.type === 'tree' ? 0.15 : i.d * 0.26), w, h, flip)
      return
    }
    hits.push({ item: i, has: (a, b) => inPoly(shape, a, b) })
  }
  const drawList = g.items.slice().sort((a, b) => depth(a) - depth(b))
  for (const i of drawList) drawItem(i)
  if (ghost) {
    c.save()
    c.globalAlpha = 0.78
    drawItem(ghost)
    c.restore()
  }
  const active = ghost ?? g.items.find((i) => i.id === selected)
  if (active) {
    const z = active.date ? bedAt(g.items, active)?.h : 0
    const corners = outline(active, z, 0.18)
    path(c, corners)
    c.setLineDash([6 / s, 3 / s])
    c.strokeStyle = '#fff'
    c.lineWidth = 4 / s
    c.stroke()
    c.strokeStyle = '#175d3a'
    c.lineWidth = 2 / s
    c.stroke()
    c.setLineDash([])
    for (const [a, b] of corners) {
      dot(c, a, b, 4.5 / s, 4.5 / s, '#17603d')
      dot(c, a, b, 3 / s, 3 / s, '#fff')
    }
  }
  c.restore()
  return hits.reverse()
}
