import { z } from 'zod'
import { ServiceError } from './ai.mjs'
import { loadSurvey } from './survey.mjs'

export function lastFrost(daily, south) {
  const seasons = new Map()
  for (const [i, date] of daily.time.entries()) {
    const month = Number(date.slice(5, 7)),
      temp = daily.temperature_2m_min[i]
    if (south ? month < 7 : month > 6) continue
    if (temp != null && temp <= 0) seasons.set(date.slice(0, 4), date.slice(5))
  }
  const dates = [...seasons.values()].sort()
  return { date: dates[Math.floor(dates.length * 0.75)] ?? null, count: dates.length }
}
export function siteRoutes(route, getJSON, coords) {
  route(
    'survey',
    coords.extend({ span: z.number().min(40).max(1200) }),
    loadSurvey,
    'Could not load site data. Please try again.',
  )
  route(
    'geocode',
    z.object({ address: z.string().trim().min(3).max(280) }),
    async ({ address }) => {
      const params = new URLSearchParams({ q: address, limit: '5', lang: 'en' })
      const results = await getJSON('https://photon.komoot.io/api/?' + params)
      const matches = results.features.map(
        ({
          geometry: {
            coordinates: [lon, lat],
          },
          properties: p,
        }) => ({
          lat,
          lon,
          approximate: !p.housenumber && !['house', 'building'].includes(p.type),
          label: [p.housenumber, p.street, p.name, p.city, p.state, p.country].filter(Boolean).join(' '),
          name:
            [
              p.city ||
                p.town ||
                p.village ||
                (['city', 'town', 'village'].includes(p.type) ? p.name : '') ||
                p.county ||
                p.state,
              p.countrycode,
            ]
              .filter(Boolean)
              .join(', ') || 'Garden site',
        }),
      )
      if (!matches.length) throw new ServiceError('No matching location. Try a nearby town or coordinates.')
      return { matches }
    },
    'Address search unavailable. Try latitude and longitude instead.',
  )
  route(
    'climate',
    coords,
    async ({ lat, lon }) => {
      const year = new Date().getFullYear()
      const params = new URLSearchParams({
        latitude: lat.toFixed(2),
        longitude: lon.toFixed(2),
        daily: 'temperature_2m_min',
        start_date: year - 5 + '-01-01',
        end_date: year - 1 + '-12-31',
        timezone: 'auto',
      })
      const result = await getJSON('https://archive-api.open-meteo.com/v1/archive?' + params, {}, 22000)
      return lastFrost(result.daily, lat < 0)
    },
    'Frost history unavailable. Set your local date manually.',
  )
  route(
    'aerial',
    coords.extend({ span: z.number().min(40).max(1200) }),
    async ({ lat, lon, span }) => {
      if (lat < 17 || lat > 73 || lon < -180 || lon > -64)
        throw new ServiceError('USGS coverage is limited to U.S. locations. Upload a plan for this site.')
      const rad = Math.PI / 180,
        R = 6378137
      const x = R * lon * rad,
        y = R * Math.log(Math.tan(Math.PI / 4 + (lat * rad) / 2)),
        half = (span * 0.3048) / (2 * Math.cos(lat * rad))
      const params = new URLSearchParams({
        bbox: [x - half, y - half, x + half, y + half].join(','),
        bboxSR: '3857',
        imageSR: '3857',
        size: '900,900',
        format: 'jpg',
        f: 'image',
      })
      const image = await fetch(
        'https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPImagery/ImageServer/exportImage?' +
          params,
        { signal: AbortSignal.timeout(10500) },
      )
      if (!image.ok || !image.headers.get('content-type')?.startsWith('image/jpeg')) throw Error()
      return { photo: 'data:image/jpeg;base64,' + Buffer.from(await image.arrayBuffer()).toString('base64') }
    },
    'Aerial image unavailable. You can upload a plan instead.',
  )
}
