import { test } from 'node:test'
import assert from 'node:assert/strict'
import { geocode } from '../server/geocode.mjs'
import { readPin } from '../src/address.ts'

const query = '1100 S Main St, Perryton, TX 79070'
function feature(properties = {}) {
  return {
    geometry: { coordinates: [-100.8027, 36.389] },
    properties: {
      type: 'house',
      housenumber: '1100',
      street: 'South Main Street',
      city: 'Perryton',
      state: 'Texas',
      postcode: '79070',
      countrycode: 'US',
      ...properties,
    },
  }
}
function census(label = '1100 S MAIN ST, PERRYTON, TX, 79070') {
  return {
    result: {
      addressMatches: [
        {
          matchedAddress: label,
          addressComponents: { city: 'PERRYTON', state: 'TX', zip: '79070' },
          coordinates: { x: -100.8026, y: 36.3892 },
        },
      ],
    },
  }
}
const wrong = feature({ housenumber: '2601' })
const street = feature({ housenumber: undefined, type: 'street', name: 'South Main Street' })
const offline = async () => {
  throw Error('Service failed')
}
const noPoints = async () => []
const respond =
  (features, us = { result: { addressMatches: [] } }) =>
  async (url) =>
    new URL(url).hostname === 'photon.komoot.io' ? { features } : us

test('search excludes different house numbers, streets, directions, cities, ZIPs and states and removes duplicate POIs', async () => {
  const list = [
    wrong,
    feature({ street: 'South Main Court' }),
    feature({ street: 'North Main St' }),
    feature({ state: 'Oklahoma' }),
    feature({ postcode: '79071' }),
    feature({ city: 'Amarillo' }),
    feature({ name: 'Store' }),
    feature({ name: 'Another store' }),
  ]
  const { matches } = await geocode(query, respond(list), noPoints)
  assert.deepEqual(matches, [
    {
      label: '1100 South Main Street, Perryton, TX 79070',
      lat: 36.389,
      lon: -100.8027,
      source: 'OpenStreetMap',
      approximate: false,
      name: 'Perryton, US',
    },
  ])
})

test('common US formats normalize unit numbers, state names, ZIP+4 and punctuation before matching', async () => {
  for (const address of [
    '1100 S. Main St., Apt 2B, Perryton, Texas 79070-1234, USA',
    '1100 South Main Street Perryton TX 79070',
    '1100 S Main St, Perryton, TX',
    '1100 S Main St 79070',
    '1100, S Main St, Perryton, TX, 79070',
    '1100 S Main St #5, Perryton, TX, 79070',
  ]) {
    const requests = []
    const { matches } = await geocode(
      address,
      async (url) => {
        requests.push(url)
        return { features: [wrong, feature()] }
      },
      noPoints,
    )
    assert.equal(requests.length, 1, address)
    assert.doesNotMatch(decodeURIComponent(requests[0]), /2B|#5/i)
    assert.equal(matches[0]?.source, 'OpenStreetMap', address)
  }
})

test('Census gives a labeled, approximate match if the first service returns a neighbor or fails', async () => {
  for (const result of [[wrong], [], null]) {
    const get = async (url) => {
      if (url.includes('photon.')) {
        if (!result) throw Error('Connection')
        return { features: result }
      }
      assert.equal(new URL(url).searchParams.get('address'), query)
      return census()
    }
    const { matches } = await geocode(query, get, offline)
    assert.equal(matches.length, 1)
    assert.equal(matches[0].approximate, true)
    assert.equal(matches[0].source, 'U.S. Census')
    assert.match(matches[0].label, /^1100 S MAIN ST/)
    assert.equal(matches[0].lon, -100.8026)
    assert.doesNotMatch(matches[0].name, /1100|Main/i)
  }
})
test('a different number or street is rejected even from the fallback provider', async () => {
  for (const label of ['2601 S MAIN ST, PERRYTON, TX, 79070', '1100 S MAPLE ST, PERRYTON, TX, 79070']) {
    const { matches } = await geocode(query, respond([wrong], census(label)), noPoints)
    assert.deepEqual(matches, [])
  }
})

test('a nearby Overture address point can refine a street estimate only for the requested address', async () => {
  const { matches } = await geocode(query, respond([wrong], census()), async (anchor, number) => {
    assert.equal(number, '1100')
    const point = { ...anchor, source: 'Overture Maps', approximate: false, lat: 36.3891, lon: -100.803 }
    return [
      { ...point, street: 'Other Road' },
      { ...point, number: '1111' },
      { ...point, postcode: '79072' },
      point,
    ]
  })
  assert.equal(matches.length, 1)
  assert.equal(matches[0].source, 'Overture Maps')
  assert.equal(matches[0].approximate, false)
  assert.equal(matches[0].lon, -100.803)
})

test('street-only results do not expose a neighbor as a match, and network failure differs from no results', async () => {
  const { matches } = await geocode(query, respond([wrong, street]), noPoints)
  assert.equal(matches[0].approximate, true)
  assert.doesNotMatch(matches[0].label, /2601|1100/)
  assert.match(matches[0].label, /South Main Street/)
  assert.deepEqual(await geocode(query, respond([]), noPoints), { matches: [] })
  await assert.rejects(geocode(query, offline, noPoints), /temporarily unavailable/)
})

test('Canadian street queries and plain place searches stay out of the US-only service', async () => {
  const requests = []
  const lookup = async (url) => {
    requests.push(new URL(url).hostname)
    return {
      features: [
        feature({
          countrycode: 'CA',
          housenumber: '100',
          city: 'Toronto',
          state: 'Ontario',
          street: 'Queen Street West',
          postcode: 'M5H 2N2',
        }),
      ],
    }
  }
  for (const address of [
    '100 Queen St W, Toronto, ON M5H 2N2, Canada',
    'Toronto',
    '101 Queen St W, Toronto, ON',
  ])
    await geocode(address, lookup, noPoints)
  assert.ok(requests.every((host) => host === 'photon.komoot.io'))
})

test('coordinates and map pins are parsed locally without forwarding URLs, and map centers are not treated as pins', () => {
  for (const address of [
    '36.389, -100.8027',
    'https://maps.google.com/?q=36.389%2C-100.8027',
    'https://www.google.com/maps/place/Site/@38,-105,13z/data=!3d36.389!4d-100.8027',
  ]) {
    const pin = readPin(address)
    assert.equal(pin.lat, 36.389)
    assert.equal(pin.lon, -100.8027)
    assert.doesNotMatch(pin.label, /http/)
  }
  assert.throws(() => readPin('https://maps.app.goo.gl/example'), /coordinates/)
  assert.throws(() => readPin('https://maps.google.com/@38,-105,13z'), /coordinates/)
  assert.throws(() => readPin('91, -100'), /latitude/)
  assert.equal(readPin(query), undefined)
})

test('a stalled address tile does not swallow an available Census result', async () => {
  let signal
  const { matches } = await geocode(query, respond([wrong], census()), (_anchor, _number, current) => {
    signal = current
    return new Promise(() => {})
  })
  assert.ok(signal.aborted)
  assert.equal(matches[0]?.source, 'U.S. Census')
  assert.equal(matches[0]?.approximate, true)
})
