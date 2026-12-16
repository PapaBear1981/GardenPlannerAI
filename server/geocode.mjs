import { ServiceError } from './ai.mjs'
import { addressPoints } from './survey.mjs'

// Recognize US mailing addresses without sending arbitrary worldwide searches
// to a US-only provider. Keep international spellings intact for Photon.
const states = new Map(
  'AL Alabama|AK Alaska|AZ Arizona|AR Arkansas|CA California|CO Colorado|CT Connecticut|DE Delaware|DC District of Columbia|FL Florida|GA Georgia|HI Hawaii|ID Idaho|IL Illinois|IN Indiana|IA Iowa|KS Kansas|KY Kentucky|LA Louisiana|ME Maine|MD Maryland|MA Massachusetts|MI Michigan|MN Minnesota|MS Mississippi|MO Missouri|MT Montana|NE Nebraska|NV Nevada|NH New Hampshire|NJ New Jersey|NM New Mexico|NY New York|NC North Carolina|ND North Dakota|OH Ohio|OK Oklahoma|OR Oregon|PA Pennsylvania|RI Rhode Island|SC South Carolina|SD South Dakota|TN Tennessee|TX Texas|UT Utah|VT Vermont|VA Virginia|WA Washington|WV West Virginia|WI Wisconsin|WY Wyoming|PR Puerto Rico'
    .split('|')
    .flatMap((v) => [
      [v.slice(0, 2), v.slice(0, 2)],
      [v.slice(3).toUpperCase(), v.slice(0, 2)],
    ]),
)
const abbreviations = new Map(
  Object.entries({
    saint: 'st',
    mount: 'mt',
    fort: 'ft',
    heights: 'hts',
    center: 'ctr',
    creek: 'crk',
    lake: 'lk',
    valley: 'vly',
    north: 'n',
    south: 's',
    east: 'e',
    west: 'w',
    northeast: 'ne',
    northwest: 'nw',
    southeast: 'se',
    southwest: 'sw',
    street: 'st',
    road: 'rd',
    avenue: 'ave',
    boulevard: 'blvd',
    drive: 'dr',
    court: 'ct',
    lane: 'ln',
    circle: 'cir',
    expressway: 'expy',
    crossing: 'xing',
    hollow: 'holw',
    ridge: 'rdg',
    plaza: 'plz',
    point: 'pt',
    highway: 'hwy',
    route: 'rte',
    parkway: 'pkwy',
    place: 'pl',
    terrace: 'ter',
    square: 'sq',
    trail: 'trl',
    first: '1st',
    second: '2nd',
    third: '3rd',
    fourth: '4th',
    fifth: '5th',
    sixth: '6th',
    seventh: '7th',
    eighth: '8th',
    ninth: '9th',
    tenth: '10th',
  }),
)
function words(text = '') {
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/\p{M}|[.'’]/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\b(?:county (?:road|rd)|co rd)\b/g, 'cr')
    .replace(/\b(?:state (?:highway|hwy)|state hw)\b/g, 'sh')
    .replace(/\b(?:us (?:highway|hwy|route|rte))\b/g, 'us')
    .split(' ')
    .map((word) => abbreviations.get(word) ?? word)
    .join(' ')
}
const clean = (address) =>
  address
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/\s*,[ ,]*/g, ', ')
    .replace(/, $/, '')
const join = (...values) => [...new Set(values.filter(Boolean))].join(', ')
const coordinates = (lat, lon) =>
  Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180

function parse(address) {
  const query = clean(address)
    .replace(/^#?(\d+[a-z]?(?:-\d+[a-z]?)?),?\s+/i, '$1 ')
    .replace(/(?:,? )(?:apt\.?|apartment|suite|ste\.?|unit|#)\s*#?(?:[a-z]?\d+[\w-]*|[a-z](?=,|$))\b/gi, '')
    .replace(/, +,/g, ',')
  const usCountry = /(?:,? )(?:u\.?s\.?(?:a\.?)?|united states(?: of america)?)$/i
  const domestic = query.replace(usCountry, '')
  const postal = domestic.match(/(?:,? )(\d{5})(?:-\d{4})?$/)
  const tail = domestic
    .slice(0, postal?.index ?? domestic.length)
    .replaceAll('.', '')
    .toUpperCase()
  let state
  for (const name of states.keys()) {
    if (tail.endsWith(' ' + name) && (!state || state.length < name.length)) state = name
  }
  const number = query.match(/^((?:[nsew]\d+)?[nsew]?\d+[a-z]?(?:-\d+[a-z]?)?)\s+(.+)$/i)
  // In single-line US addresses, remove the state and ZIP before
  // comparing the remaining street and city to the candidate.
  const us = !!state || usCountry.test(query)
  const local = state ? tail.slice(0, -state.length) : tail
  const body = number ? local.slice(number[1].length).replace(/,? $/, '').trim() : ''
  const [line, city] = body.split(', ')
  return {
    query,
    domestic,
    number: number?.[1],
    rest: number?.[2],
    street: words(number?.[2]),
    state: states.get(state),
    line: words(line),
    city: words(city),
    zip: postal?.[1],
    us,
  }
}

// Compare the whole street, including direction, and any supplied locality.
// A plausible-looking result elsewhere in the same town is not a match.
function matchesAddress(q, p) {
  const street = words(p.street)
  if (!street || !(q.street + ' ').startsWith(street + ' ')) return false
  if (q.us && p.country !== 'US') return false
  if (q.state && states.get(p.state?.toUpperCase()) !== q.state) return false
  if (q.zip && p.postcode && q.zip !== String(p.postcode).slice(0, 5)) return false
  if (p.country !== 'US') return true
  if (q.zip && !p.postcode && !q.city && !q.state) return false
  if (q.city && q.line !== street) return false
  const city = q.city || q.line.slice(street.length).trim()
  const places = [p.place, p.postalCity].filter(Boolean).map(words)
  return !city || places.includes(city)
}

async function photon(query, getJSON, timeout) {
  const params = new URLSearchParams({ q: query, limit: '8', lang: 'en' })
  const response = await getJSON('https://photon.komoot.io/api/?' + params, {}, timeout)
  if (!Array.isArray(response?.features)) throw Error('Malformed geocoding result')
  return response.features.flatMap((f) => {
    const [lon, lat] = f?.geometry?.coordinates ?? []
    const p = f?.properties
    if (!p || !coordinates(lat, lon)) return []
    const place =
      p.city ||
      p.town ||
      p.village ||
      (['city', 'town', 'village'].includes(p.type) ? p.name : '') ||
      p.county
    const street = p.street || (p.type === 'street' ? p.name : '')
    const line = [p.housenumber, street].filter(Boolean).join(' ')
    const label =
      p.housenumber && street && p.countrycode === 'US'
        ? join(
            line,
            place,
            [states.get(p.state?.toUpperCase()) || p.state, p.postcode].filter(Boolean).join(' '),
          )
        : join(line, p.name, place, p.state, p.postcode, p.country)
    if (!label) return []
    return [
      {
        lat,
        lon,
        label,
        name: join(place || p.state, p.countrycode) || 'Garden site',
        number: p.housenumber,
        street,
        place,
        state: p.state,
        postcode: p.postcode,
        country: p.countrycode,
        approximate: !p.housenumber && !['house', 'building'].includes(p.type),
        source: 'OpenStreetMap',
      },
    ]
  })
}

// The Census geocoder interpolates from street ranges and can locate homes
// missing from OpenStreetMap. Its point often lies along the road.
async function census(q, getJSON, timeout) {
  const params = new URLSearchParams({
    address: q.domestic.replace(/(\d{5})-\d{4}$/, '$1'),
    benchmark: 'Public_AR_Current',
    format: 'json',
  })
  const data = await getJSON(
    'https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?' + params,
    {},
    timeout,
  )
  if (!Array.isArray(data?.result?.addressMatches)) throw Error('Malformed geocoding result')
  return data.result.addressMatches.flatMap((hit) => {
    const { x: lon, y: lat } = hit?.coordinates ?? {}
    const { city, state, zip } = hit?.addressComponents ?? {}
    const label = hit?.matchedAddress
    if (!coordinates(lat, lon) || typeof label !== 'string' || !city || !state) return []
    if ((q.state && state !== q.state) || (q.zip && zip !== q.zip)) return []
    const [number, ...parts] = label.split(',')[0].split(/\s+/)
    if (number.toLowerCase() !== q.number.toLowerCase()) return []
    const result = {
      lat,
      lon,
      label: join(label.split(',')[0], city, [state, zip].filter(Boolean).join(' ')),
      name: join(city, state),
      number,
      street: parts.join(' '),
      place: city,
      state,
      postcode: zip,
      country: 'US',
      source: 'U.S. Census',
      approximate: true,
    }
    return matchesAddress(q, result) ? [result] : []
  })
}

function results(candidates) {
  // Don't leak raw provider fields, street numbers or provenance into the
  // saved locality. Only this transient response includes the full label.
  const seen = new Set()
  const matches = []
  for (const { lat, lon, name, label, source, approximate } of candidates) {
    const key = label.toLowerCase() + '|' + approximate
    if (seen.has(key) || !coordinates(lat, lon)) continue
    seen.add(key)
    matches.push({ lat, lon, name, label, source, approximate })
    if (matches.length === 5) break
  }
  return { matches }
}

async function refine(findPoints, anchor, number, budget) {
  const controller = new AbortController()
  let timer
  try {
    const expired = new Promise((resolve) => {
      timer = setTimeout(() => {
        controller.abort()
        resolve([])
      }, budget)
    })
    return await Promise.race([findPoints(anchor, number, controller.signal), expired])
  } catch {
    return []
  } finally {
    clearTimeout(timer)
  }
}

export async function geocode(address, getJSON, findPoints = addressPoints) {
  const q = parse(address)
  if (!q.query || /^https?:\/\//i.test(q.query))
    throw new ServiceError('Enter an address or the latitude and longitude from a map pin.')
  const unavailable = 'Address search is temporarily unavailable. Try again or paste a map pin.'
  // Keep the complete search within one budget even when several upstream
  // services are slow. Leave time for a US fallback if Photon stalls.
  const deadline = Date.now() + 8500
  const remaining = () => Math.max(0, deadline - Date.now())
  const first = await photon(q.query, getJSON, q.number ? 3000 : 4500).catch(() => null)
  const candidates = first ?? []
  if (!q.number) {
    if (!first) throw new ServiceError(unavailable)
    return results(candidates)
  }

  const nearby = candidates.filter((p) => matchesAddress(q, p))
  const exact = nearby.filter((p) => String(p.number).toLowerCase() === q.number.toLowerCase())
  if (exact.length) return results(exact)
  const usa =
    q.us ||
    candidates[0]?.country === 'US' ||
    (!candidates.length && q.zip && /\b(st|ln|ave|rd|ct|pl|blvd|dr|hwy|pkwy|cir|trl)\b/.test(q.line))
  const estimated = usa ? await census(q, getJSON, Math.min(3600, remaining())).catch(() => null) : []
  // A street search can still supply a map center even where house
  // numbers are absent. Never present a neighbor's number as a result.
  let street = nearby.find((p) => !p.number)
  if (!estimated?.length && !street && first && remaining() > 300) {
    const streets = await photon(q.rest, getJSON, Math.min(2500, remaining())).catch(() => [])
    street = streets.find((p) => matchesAddress(q, p) && !p.number)
  }
  const anchor = estimated?.[0] ?? street ?? nearby[0]
  if (anchor) {
    // Point refinement is optional. An archive or index download must never
    // hold a usable street range open until the preview times out.
    const budget = Math.min(remaining(), estimated?.length ? 1800 : 2600)
    const points = budget > 100 ? await refine(findPoints, anchor, q.number, budget) : []
    const precise = points.filter(
      (p) =>
        String(p.number).toLowerCase() === q.number.toLowerCase() &&
        matchesAddress(q, p) &&
        (!anchor.country || anchor.country === p.country),
    )
    if (precise.length) return results(precise)
    if (estimated?.length) return results(estimated)
    if (street)
      return results([
        {
          ...street,
          label: join(street.street, street.place, street.state, street.postcode, street.country),
          approximate: true,
        },
      ])
  }
  if (!first || estimated === null) throw new ServiceError(unavailable)
  return { matches: [] }
}
