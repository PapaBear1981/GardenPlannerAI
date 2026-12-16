// Read just the map tiles intersecting the requested garden. Strip addresses,
// names and source identifiers before returning site-relative geometry.
import { PMTiles, FetchSource } from 'pmtiles'
import { VectorTile } from '@mapbox/vector-tile'
import { PbfReader } from 'pbf'
import { gunzipSync } from 'node:zlib'
import * as Lerc from 'lerc'
import { PNG } from 'pngjs'

const archiveRoot = 'https://overturemaps-extras-us-west-2.s3.us-west-2.amazonaws.com/'
const rad = Math.PI / 180
const circumference = 2 * Math.PI * 6378137
const ft = 1 / 0.3048
const precision = (v) => Math.round(v * 1e5) / 1e5
const timeout = (ms) => AbortSignal.timeout(ms)

// Overture rotates its public archives monthly. Cache their index in memory,
// never a user's address or their site report.
let bundle
let renewed = 0
class TileSource extends FetchSource {
  getBytes(offset, length, signal, etag) {
    if (length > 12000000) throw Error('Oversized tile')
    return super.getBytes(
      offset,
      length,
      signal ? AbortSignal.any([signal, timeout(4800)]) : timeout(4800),
      etag,
    )
  }
}
async function archives() {
  if (!bundle || Date.now() - renewed > 6 * 3600000) {
    renewed = Date.now()
    bundle = (async () => {
      const res = await fetch(archiveRoot + '?list-type=2&delimiter=%2F&prefix=tiles%2F', {
        signal: timeout(3000),
      })
      const releases = [...(await res.text()).matchAll(/<Prefix>tiles\/(\d{4}-\d\d-\d\d\.\d+)\//g)]
        .map((m) => m[1])
        .sort()
        .reverse()
      if (!releases.length) throw Error('No archive')
      return releases.slice(0, 2).map((version) => {
        const source = (theme) =>
          new PMTiles(new TileSource(archiveRoot + 'tiles/' + version + '/' + theme + '.pmtiles'))
        return { buildings: source('buildings'), base: source('base'), addresses: source('addresses') }
      })
    })().catch((error) => {
      bundle = undefined
      throw error
    })
  }
  return bundle
}
function tileSpace({ lat, lon, span }, z) {
  if (Math.abs(lat) > 85) throw Error('Beyond map coverage')
  const n = 2 ** z
  const x = ((lon + 180) / 360) * n
  const y = ((1 - Math.asinh(Math.tan(lat * rad)) / Math.PI) * n) / 2
  const scale = span / ((ft * circumference * Math.cos(lat * rad)) / n)
  return { x, y, scale, n }
}
function intersecting(space, buffer = 0) {
  const { x, y, scale, n } = space
  const half = scale / 2 + buffer
  const tiles = []
  for (let i = Math.floor(x - half); i <= Math.floor(x + half); i++)
    for (let j = Math.floor(y - half); j <= Math.floor(y + half); j++)
      if (j >= 0 && j < n) tiles.push({ i, j, tx: (i + n) % n })
  if (tiles.length > 9) throw Error('Excessive map extent')
  return tiles
}
const overlaps = ([x0, y0, x1, y1]) => x1 >= 0 && y1 >= 0 && x0 <= 1 && y0 <= 1
const limit = (n, low, high) => Math.max(low, Math.min(high, n))

function vectorTile(data) {
  const bytes = new Uint8Array(data)
  return new VectorTile(
    new PbfReader(bytes[0] === 31 ? gunzipSync(bytes, { maxOutputLength: 32000000 }) : bytes),
  )
}

// Query only the tile containing the best available street or address
// estimate. Match the number locally, never send the search to tile storage.
export async function addressPoints(anchor, number, signal = timeout(3000)) {
  const [{ addresses }] = await archives()
  signal.throwIfAborted()
  const z = (await addresses.getHeader()).maxZoom
  signal.throwIfAborted()
  const { x, y } = tileSpace({ ...anchor, span: 0 }, z)
  const i = Math.floor(x),
    j = Math.floor(y)
  const raw = await addresses.getZxy(z, i, j, signal)
  if (!raw || signal.aborted) return []
  const layer = vectorTile(raw.data).layers.address
  if (!layer || layer.length > 120000) return []
  const points = []
  const maxDistance = anchor.source === 'U.S. Census' ? 200 : 1800
  for (let k = 0; k < layer.length; k++) {
    const feature = layer.feature(k)
    const { number: house, street, postcode, postal_city: city, country } = feature.properties
    if (!street || String(house).toLowerCase() !== number.toLowerCase() || feature.type !== 1) continue
    const [lon, lat] = feature.toGeoJSON(i, j, z).geometry.coordinates
    const distance = 111320 * Math.hypot(lat - anchor.lat, (lon - anchor.lon) * Math.cos(anchor.lat * rad))
    if (!(distance <= maxDistance)) continue
    let state = anchor.state,
      place = city || anchor.place
    // US address_levels carry the state and municipality, which can
    // differ from the postal city or the nearby street used as a seed.
    if (country === 'US' && feature.properties.address_levels) {
      try {
        const levels = JSON.parse(feature.properties.address_levels)
        state = levels[0]?.value || state
        place = levels[1]?.value || place
      } catch {
        continue
      }
    }
    const label = [house + ' ' + street, place, state, postcode, country].filter(Boolean).join(', ')
    points.push({
      distance,
      street,
      number: house,
      lat,
      lon,
      label,
      name: anchor.name,
      place,
      postalCity: city,
      state,
      country,
      postcode,
      source: 'Overture Maps',
      approximate: false,
    })
  }
  return points.sort((a, b) => a.distance - b.distance)
}

export function decodeFeatures(data, space, coords, source = 'Overture') {
  const tile = vectorTile(data)
  const picked = []
  for (const [name, layer] of Object.entries(tile.layers)) {
    if (!['MSBFLow', 'MSBFP', 'building', 'land', 'infrastructure', 'water'].includes(name)) continue
    const toX = (v) => precision(0.5 + (coords.i + v / layer.extent - space.x) / space.scale)
    const toY = (v) => precision(0.5 + (coords.j + v / layer.extent - space.y) / space.scale)
    for (let k = 0; k < layer.length; k++) {
      const feature = layer.feature(k)
      const tags = feature.properties
      if (tags.is_underground === true) continue
      let type
      if (name === 'building' || name.startsWith('MSBF')) type = 'house'
      else if (name === 'land' && tags.class === 'tree' && feature.type === 1) type = 'canopy'
      else if (name === 'infrastructure' && ['fence', 'wall', 'retaining_wall'].includes(tags.class))
        type = 'fence'
      else if (name === 'water' && ['swimming_pool', 'pond'].includes(tags.class)) type = 'pond'
      if (!type) continue
      const [x0, y0, x1, y1] = feature.bbox()
      if (!overlaps([toX(x0), toY(y0), toX(x1), toY(y1)])) continue
      const paths = feature.loadGeometry()
      const pts = paths[0]?.map((p) => [toX(p.x), toY(p.y)])
      if (!pts?.length || pts.length > 500) continue
      const defaults =
        type === 'house'
          ? ['garage', 'shed', 'hut'].includes(tags.class)
            ? 9
            : 14
          : type === 'canopy'
            ? 18
            : type === 'fence'
              ? 5
              : 0
      const h =
        type === 'pond'
          ? 0
          : limit(
              Math.round((Number(tags.height) || Number(tags.num_floors) * 3 || 0) * ft) || defaults,
              1,
              80,
            )
      const wall = ['wall', 'retaining_wall'].includes(tags.class)
      picked.push({ type, pts, h, source, wall, key: tags.id || type + JSON.stringify(pts) })
    }
  }
  return picked
}
async function overture(survey, theme, signal) {
  const sets = await archives()
  for (const set of sets) {
    const archive = set[theme]
    try {
      const z = (await archive.getHeader()).maxZoom
      const space = tileSpace(survey, z)
      const groups = await Promise.all(
        intersecting(space).map(async (tile) => {
          const raw = await archive.getZxy(z, tile.tx, tile.j, signal)
          return raw ? decodeFeatures(raw.data, space, tile) : []
        }),
      )
      return groups.flat()
    } catch {
      if (signal.aborted) break
    }
  }
  throw Error('Map layer unavailable')
}
async function microsoft(survey, signal) {
  const space = tileSpace(survey, 15)
  const path =
    'https://tiles.arcgis.com/tiles/P3ePLMYs2RVChkJx/arcgis/rest/services/Microsoft_Building_Footprints/VectorTileServer/tile/15/'
  const groups = await Promise.all(
    intersecting(space).map(async (tile) => {
      const res = await fetch(path + tile.j + '/' + tile.tx + '.pbf', { signal })
      if (!res.ok) throw Error()
      return decodeFeatures(await res.arrayBuffer(), space, tile, 'Microsoft')
    }),
  )
  return groups.flat()
}

const size = 33
function checkGrid(samples, source) {
  if (samples.length !== size ** 2 || samples.some((h) => !Number.isFinite(h) || h < -500 || h > 9000))
    throw Error('Missing elevations')
  const low = Math.min(...samples)
  return { size, source, feet: samples.map((h) => Math.round((h - low) * ft * 100) / 100) }
}
async function nationalMap({ lat, lon, span }, signal) {
  // The first and last pixel centers must coincide with the garden edges.
  const x = (lon / 360) * circumference,
    y = (Math.asinh(Math.tan(lat * rad)) * circumference) / (2 * Math.PI)
  const half = ((span / ft / (2 * Math.cos(lat * rad))) * size) / (size - 1)
  const params = new URLSearchParams({
    bbox: [x - half, y - half, x + half, y + half].join(','),
    bboxSR: '3857',
    imageSR: '3857',
    size: size + ',' + size,
    format: 'lerc',
    pixelType: 'F32',
    f: 'image',
    interpolation: 'RSP_BilinearInterpolation',
  })
  const res = await fetch(
    'https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/exportImage?' + params,
    { signal },
  )
  if (!res.ok) throw Error()
  await Lerc.load()
  const block = Lerc.decode(await res.arrayBuffer())
  if (block.mask?.includes(0) || block.width !== size || block.height !== size)
    throw Error('Incomplete terrain')
  return checkGrid(Array.from(block.pixels[0]), 'USGS 3DEP')
}
async function terrarium(survey, signal) {
  const space = tileSpace(survey, 15)
  const images = new Map()
  await Promise.all(
    intersecting(space, 1 / 256).map(async (tile) => {
      const res = await fetch(
        'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/15/' + tile.tx + '/' + tile.j + '.png',
        { signal },
      )
      if (!res.ok) throw Error()
      const image = PNG.sync.read(Buffer.from(await res.arrayBuffer()))
      if (image.width !== 256 || image.height !== 256) throw Error()
      images.set(tile.i + ',' + tile.j, image.data)
    }),
  )
  const height = (x, y) => {
    const pixels = images.get(Math.floor(x / 256) + ',' + Math.floor(y / 256))
    const pos = 4 * ((x & 255) + 256 * (y & 255))
    if (!pixels[pos + 3]) throw Error()
    return pixels[pos] * 256 + pixels[pos + 1] + pixels[pos + 2] / 256 - 32768
  }
  const samples = Array.from({ length: size ** 2 }, (_, i) => {
    const u = 256 * (space.x + space.scale * ((i % size) / (size - 1) - 0.5)) - 0.5
    const v = 256 * (space.y + space.scale * (Math.floor(i / size) / (size - 1) - 0.5)) - 0.5
    const x = Math.floor(u),
      y = Math.floor(v)
    const line = (j) => height(x, j) * (1 - u + x) + height(x + 1, j) * (u - x)
    return line(y) * (1 - v + y) + line(y + 1) * (v - y)
  })
  return checkGrid(samples, 'Mapzen')
}
export const usBounds = ({ lat, lon }) => lat >= 17 && lat <= 73 && lon >= -180 && lon <= -64
async function ground(survey, signal) {
  if (usBounds(survey)) {
    try {
      return await nationalMap(survey, AbortSignal.any([signal, timeout(5500)]))
    } catch {
      /* use global relief */
    }
  }
  return terrarium(survey, signal)
}

export async function loadSurvey(survey) {
  const signal = timeout(11000)
  const buildings = async () => {
    const mapped = await overture(survey, 'buildings', signal).catch(() => null)
    if (!mapped?.length && usBounds(survey)) return microsoft(survey, signal).catch(() => mapped)
    return mapped
  }
  const [structures, land, terrain] = await Promise.all([
    buildings(),
    overture(survey, 'base', signal).catch(() => null),
    ground(survey, signal).catch(() => null),
  ])
  const unique = new Map()
  for (const f of [...(structures ?? []), ...(land ?? [])]) {
    if (!unique.has(f.key) || unique.get(f.key).pts.length < f.pts.length) unique.set(f.key, f)
  }
  const features = [...unique.values()].slice(0, 250).map(({ key, ...rest }) => rest)
  return { features, terrain, coverage: { structures: structures !== null, land: land !== null } }
}
