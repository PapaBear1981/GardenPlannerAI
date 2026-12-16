import type { Site } from './model'

export type Match = Site & { label: string; approximate?: boolean; source?: string }
export function searchHint(match: Match) {
  if (match.source === 'U.S. Census') return 'Estimated along the street · U.S. Census'
  if (match.source === 'Device') return 'Device location · Confirm the yard on the map'
  if (match.source === 'Pin') return 'Map pin'
  if (match.approximate) return 'Street or area only · Check the map'
  return match.source ? 'Mapped address · ' + match.source : ''
}

// Read coordinates from a pasted pin on the device. Never follow links or
// send an entire URL (which can contain personal tokens) to a geocoder.
export function readPin(input: string): Match | undefined {
  let text = input.trim()
  const url = /^https?:\/\//i.test(text)
  if (url) {
    const map = new URL(text)
    const point = map.pathname.match(/!3d(-?[\d.]+)!4d(-?[\d.]+)/)
    text = point
      ? point[1] + ',' + point[2]
      : map.searchParams.get('query') || map.searchParams.get('q') || map.searchParams.get('ll') || ''
  }
  const pair = text.match(/^([+-]?\d{1,2}(?:\.\d+)?)\s*°?\s*,\s*([+-]?\d{1,3}(?:\.\d+)?)\s*°?$/)
  if (!pair) {
    if (url)
      throw Error(
        'Copy the coordinates from the pin and paste them here. Short map links do not include coordinates.',
      )
    return
  }
  const lat = Number(pair[1]),
    lon = Number(pair[2])
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180)
    throw Error('Check the coordinates. Enter latitude first, then longitude.')
  return { lat, lon, name: 'Garden site', label: url ? lat + ', ' + lon : text, source: 'Pin' }
}
