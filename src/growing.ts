import { elevation, intersectsItem, rayHeight, vertices } from './land.ts'
import { bedAt, clamp, delta, pretty, plantingDate, round } from './model.ts'
import type { Plant, Garden, Item, Point } from './model.ts'

export type Forecast = {
  time: string[]
  weather_code?: number[]
  temperature_2m_min: number[]
  temperature_2m_max: number[]
  precipitation_sum: number[]
}
export function stage(p: Plant, date: string, day: string) {
  const progress = delta(day, date) / p.days
  const name =
    progress < 0
      ? 'Planned'
      : progress < 0.09
        ? 'Just planted'
        : progress < 0.28
          ? 'Seedling'
          : progress < 0.65
            ? 'Growing'
            : progress < 1
              ? 'Maturing'
              : p.category === 'Flowers'
                ? 'In bloom'
                : 'Ready to pick'
  return { progress, name }
}
// Sample the solar path every half hour. X runs east, Y south. Obstacles
// follow the measured outlines. Tree crowns are raised ellipsoids.
export function sunlight(g: Garden, point: Point, day: string) {
  const rad = Math.PI / 180,
    lat = (g.site?.lat ?? 40) * rad
  const decl = 23.44 * rad * Math.sin((2 * Math.PI * (delta(day, day.slice(0, 4) + '-01-01') - 80)) / 365.25)
  const bed = bedAt(g.items, point)
  const blocks = g.items
    .filter(
      (i) => i !== bed && i.h > 0.4 && !i.date && !['can', 'daisies', 'trellis', 'arch'].includes(i.type),
    )
    .map((b) => ({ b, base: elevation(g, b.x, b.y), outline: b.shape ? vertices(b) : undefined }))
  const origin = elevation(g, point.x, point.y) + (bed?.h ?? 0)
  let hours = 0
  for (let time = -11.75; time < 12; time += 0.5) {
    const t = time * 15 * rad
    const z = Math.cos(lat) * Math.cos(decl) * Math.cos(t) + Math.sin(lat) * Math.sin(decl)
    if (z <= 0) continue
    const x = (-Math.cos(decl) * Math.sin(t)) / z || 1e-8
    const y = (Math.sin(lat) * Math.cos(decl) * Math.cos(t) - Math.cos(lat) * Math.sin(decl)) / z || 1e-8
    const shaded = blocks.some(({ b, base, outline }) => {
      const top = b.h + base - origin
      if (top <= 0) return false
      if (b.type === 'tree' || b.type === 'canopy') {
        // Ray/ellipsoid intersection. The lower trunk is open below the crown.
        const h = b.h * 0.36
        const dx = (2 * x) / b.w,
          dy = (2 * y) / b.d,
          dz = 1 / h
        const px = (2 * (point.x - b.x)) / b.w,
          py = (2 * (point.y - b.y)) / b.d,
          pz = (origin - base - b.h * 0.64) / h
        const t = Math.max(0, -(px * dx + py * dy + pz * dz) / (dx * dx + dy * dy + dz * dz))
        return (px + t * dx) ** 2 + (py + t * dy) ** 2 + (pz + t * dz) ** 2 < 1
      }
      const a = (b.x - b.w / 2 - point.x) / x,
        c = (b.x + b.w / 2 - point.x) / x
      const d = (b.y - b.d / 2 - point.y) / y,
        e = (b.y + b.d / 2 - point.y) / y
      return (
        Math.max(0, Math.min(a, c), Math.min(d, e)) < Math.min(top, Math.max(a, c), Math.max(d, e)) &&
        (!outline || rayHeight(outline, point, x, y) < top)
      )
    })
    if (!shaded) hours += 0.5
  }
  return hours
}
export function plantingAdvice(g: Garden, p: Plant, f?: Forecast) {
  const target = plantingDate(p, g)
  if (!f || !f.time.length) return 'Aim for ' + pretty(target) + ' outdoors, based on the spring frost date.'
  if (delta(f.time[0], target) > 60)
    return (
      'The spring planting target was ' +
      pretty(target, true) +
      '. Check the remaining season and local fall frost before sowing a late crop.'
    )
  const low = p.afterFrost > 0 ? 50 : 30
  const index = f.time.findIndex(
    (d, i) =>
      d >= target &&
      i + 2 < f.time.length &&
      f.temperature_2m_min.slice(i, i + 3).every((t) => t != null && t >= low) &&
      f.precipitation_sum[i] < 0.6,
  )
  if (index !== -1)
    return (
      'Consider ' +
      pretty(f.time[index]) +
      ' outdoors. The forecast shows three nights at or above ' +
      low +
      '°F and little rain on planting day. Check soil warmth first.'
    )
  if (target > f.time.at(-1)!)
    return 'Aim for ' + pretty(target) + ' outdoors. Check back once that week is in the forecast.'
  return 'Wait for three nights at or above ' + low + '°F and a planting day without heavy rain.'
}
export function placement(g: Garden, i: Item, p: Plant, day: string) {
  const hours = i.shade ?? sunlight(g, i, day)
  const near = g.items.find(
    (b) => b.date && i.id !== b.id && Math.hypot(i.x - b.x, i.y - b.y) + 0.01 < (b.w + p.spacing / 12) / 2,
  )
  const notices: string[] = []
  if (
    g.items.some(
      (b) =>
        ['house', 'fence', 'shed', 'pond'].includes(b.type) && intersectsItem(b, i.x, i.y, p.spacing / 24),
    )
  )
    notices.push('This plant overlaps a structure or water. Move it to clear ground.')
  if (near)
    notices.push(
      'Crowded here. Leave ' +
        p.spacing +
        '″ between ' +
        p.name.toLowerCase() +
        ' plants and allow room for neighboring crops.',
    )
  if (hours < p.sun) notices.push('Try a brighter spot with at least ' + p.sun + ' hours of sun.')
  const bed = bedAt(g.items, i)
  if (bed?.type === 'pot' && bed.w < p.spacing / 12)
    notices.push('A wider container will give the roots more room.')
  return { hours, notices, bed }
}
export function localAnswer(
  q: string,
  g: Garden,
  plants: Plant[],
  selected: Item | undefined,
  day: string,
  f?: Forecast,
) {
  const input = q.toLowerCase()
  const p =
    plants.find((p) =>
      input.includes(
        p.name
          .toLowerCase()
          .replace(/y$/, '')
          .replace(/^bell /, ''),
      ),
    ) ?? plants.find((p) => p.id === selected?.type)
  if (p) {
    const spot = selected?.type === p.id ? selected : g.items.find((i) => i.type === p.id)
    const here = spot ? placement(g, spot, p, day) : null
    const timing = p.indoor
      ? 'Start indoors ' + p.indoor + ' weeks before transplanting. '
      : p.depth
        ? 'Sow directly. '
        : 'Set the crown at soil level. '
    const summary = here
      ? 'This spot gets about ' +
        here.hours +
        ' hours of direct sun on ' +
        pretty(day) +
        '. ' +
        here.notices.join(' ') +
        '\n\n'
      : ''
    return (
      summary +
      p.name +
      ' needs ' +
      p.sun +
      '+ hours of sun and ' +
      p.spacing +
      '″ spacing. ' +
      (p.depth ? 'Sow ' + p.depth + '″ deep. ' : '') +
      p.tip +
      '\n\n' +
      timing +
      plantingAdvice(g, p, f)
    )
  }
  const spots = g.items
    .filter((i) => i.date)
    .flatMap((i) => {
      const p = plants.find((p) => p.id === i.type)
      return p ? placement(g, i, p, day).notices.map((n) => p.name + ' — ' + n) : []
    })
  if (/water|weather|rain/.test(input) && f)
    return (
      'The forecast totals ' +
      round(f.precipitation_sum.reduce((a, b) => a + b, 0)) +
      '″ of rain over ' +
      f.time.length +
      ' days. Check the top inch of soil each morning and water deeply at the base if dry.'
    )
  if (/sun|shade/.test(input))
    return (
      'Use the sun button to see estimated direct light on ' +
      pretty(day) +
      '. Place lettuce and radishes in cooler areas, and reserve the brightest spots for tomatoes and peppers. Put tall crops on the ' +
      ((g.site?.lat ?? 40) > 0 ? 'north' : 'south') +
      ' edge.'
    )
  if (spots.length)
    return 'Here’s where I’d start in this layout.\n\n' + [...new Set(spots)].slice(0, 3).join('\n\n')
  return (
    'Keep taller plants on the ' +
    ((g.site?.lat ?? 40) > 0 ? 'north' : 'south') +
    ' side and leave a comfortable path between beds. Ask about a plant by name for its spacing, sun and planting dates. Connect an AI provider for open-ended questions.'
  )
}
export function changeYear(day: string, year: number) {
  return (
    year + '-' + (day.endsWith('02-29') && new Date(year, 1, 29).getMonth() !== 1 ? '02-28' : day.slice(5))
  )
}
export function textureSize(p: Plant) {
  return (
    [2.7, 0.84, 1.39, 1.42, 1.68, 1.96, 2.1, 2.15, 0.95, 2.15, 1.41, 1.96, 2.3, 1, 1.98, 1.95][p.sprite] ??
    clamp((p.spacing / 12) * 1.2, 0.68, 2.6)
  )
}

// Prefer existing beds and reserve the poleward edge for tall crops. Sample
// a bounded set of sites even on a large property. This is a planning hint.
export function bestSpot(g: Garden, p: Plant, day: string) {
  const radius = p.spacing / 24
  const beds = g.items.filter((i) => ['bed', 'plot', 'pot'].includes(i.type))
  const obstacles = g.items.filter((i) => !i.date && !beds.includes(i))
  const other = g.items.filter((i) => i.date)
  const step = Math.max(0.5, radius, Math.sqrt((g.width * g.depth) / 500))
  let best: { x: number; y: number; hours: number; inBed: boolean; score: number } | undefined
  const consider = (x: number, y: number) => {
    const site = { x: round(x), y: round(y) }
    if (other.some((i) => Math.hypot(i.x - site.x, i.y - site.y) < radius + i.w / 2 - 0.01)) return
    if (obstacles.some((i) => intersectsItem(i, x, y, radius))) return
    const bed = bedAt(g.items, site)
    if (
      bed &&
      (Math.abs(x - bed.x) + radius > bed.w / 2 + 0.01 || Math.abs(y - bed.y) + radius > bed.d / 2 + 0.01)
    )
      return
    if (
      !bed &&
      beds.some((i) => Math.abs(i.x - x) < i.w / 2 + radius && Math.abs(i.y - y) < i.d / 2 + radius)
    )
      return
    const hours = sunlight(g, site, day)
    if (hours < p.sun) return
    const north = 1 - y / g.depth,
      poleward = (g.site?.lat ?? 40) < 0 ? 1 - north : north
    const score =
      (bed ? 10 : 0) + Math.min(2, hours - p.sun) * 0.25 + (p.height > 2 ? poleward : 1 - poleward)
    if (!best || score > best.score) best = { ...site, hours, inBed: !!bed, score }
  }
  for (const i of beds) consider(i.x, i.y)
  for (let y = radius; y <= g.depth - radius; y += step)
    for (let x = radius; x <= g.width - radius; x += step) consider(x, y)
  return best
}
