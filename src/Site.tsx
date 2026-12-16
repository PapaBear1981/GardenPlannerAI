import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Check,
  MapPin,
  Search,
  Sparkles,
  Upload,
  X,
  Map as MapIcon,
  Mountain,
  LoaderCircle,
} from 'lucide-react'
import type { PanelProps } from './Panels'
import { blank, fixtures, locate, makeItem, round, uid, year } from './model'
import type { Item, Point, Site } from './model'
import { changeYear } from './growing'
import { errorText, request } from './client'
import {
  centered,
  frame,
  mapFeatures,
  range,
  subsetTerrain,
  tracedLine,
  vertices,
  type Survey,
  type Boundary,
} from './land'
import { photos, toJpeg } from './reference'

type Feature = Boundary & { type: string; endpoints?: [[number, number], [number, number]] }
type Match = Site & { label: string; approximate?: boolean }
const kinds = ['house', 'fence', 'shed', 'canopy', 'bed', 'plot', 'path', 'gravel', 'pond', 'rose', 'trellis']
const nameOf = (id: string) => fixtures.find((f) => f.id === id)!.name
const middle = { x: 0.5, y: 0.5 }
const full = { x: 0, y: 0, w: 1, d: 1 }
function Footprints({ items, w, d, area }: { items: Item[]; w: number; d: number; area: Boundary }) {
  return (
    <svg className="footprints" viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden>
      <g
        transform={
          'translate(' +
          area.x * 1000 +
          ' ' +
          area.y * 1000 +
          ') scale(' +
          (area.w * 1000) / w +
          ' ' +
          (area.d * 1000) / d +
          ')'
        }
      >
        {items.map((i) => {
          const points = vertices(i)
            .map((v) => v.join(','))
            .join(' ')
          if (i.type === 'fence')
            return (
              <polyline
                key={i.id}
                points={points}
                stroke="#ffd361"
                strokeWidth={3}
                vectorEffect="non-scaling-stroke"
                fill="none"
              />
            )
          if (i.type === 'canopy')
            return (
              <ellipse
                key={i.id}
                cx={i.x}
                cy={i.y}
                rx={i.w / 2}
                ry={i.d / 2}
                stroke="#d6ff97"
                fill="#228350bb"
                vectorEffect="non-scaling-stroke"
              />
            )
          return (
            <polygon
              key={i.id}
              points={points}
              fill={i.type === 'house' ? '#063846a6' : '#28896691'}
              stroke="#adffff"
              strokeWidth="1.6"
              vectorEffect="non-scaling-stroke"
            />
          )
        })}
      </g>
    </svg>
  )
}
export function SiteSettings({ panel, g, ws, change, commit, open, ai, user, setNotice }: PanelProps) {
  const creating = panel === 'new'
  const [draft, setDraft] = useState(() => (creating ? blank('Garden ' + (ws.gardens.length + 1)) : g))
  const [address, setAddress] = useState(''),
    [matches, setMatches] = useState<Match[]>([])
  const [error, setError] = useState(''),
    [busy, setBusy] = useState(''),
    [climate, setClimate] = useState('')
  const [source, setSource] = useState(''),
    [photo, setPhoto] = useState(''),
    [span, setSpan] = useState(300)
  const [center, setCenter] = useState(middle),
    [survey, setSurvey] = useState<Survey>()
  const [extras, setExtras] = useState<Item[]>([]),
    [removed, setRemoved] = useState<string[]>([])
  const [tracing, setTracing] = useState(false)
  const preview = useRef<HTMLDivElement>(null)
  const lookup = useRef<Promise<string> | null>(null)
  const [augmenting, setAugmenting] = useState(false)
  const [fetching, setFetching] = useState(false)
  const detail = !!photo || tracing
  const [corner, setCorner] = useState<Point>(),
    [kind, setKind] = useState('house'),
    [result, setResult] = useState('')
  const [preciseSize, setPreciseSize] = useState(false),
    [approximate, setApproximate] = useState(false)
  const [skip, setSkip] = useState(false)
  const w = draft.width,
    d = draft.depth
  const area = useMemo(() => frame(center, w, d, span), [center, w, d, span])
  const terrain = useMemo(() => subsetTerrain(survey?.terrain, area), [survey, area])
  const mapped = useMemo(() => mapFeatures(survey, area, w, d), [survey, area, w, d])
  const surroundings = useMemo(() => mapFeatures(survey, full, span, span), [survey, span])
  const totalRelief = survey?.terrain ? range(survey.terrain) : 0
  const items = [...mapped, ...extras].filter((i) => !removed.includes(i.id))
  const mapping = busy.startsWith('Mapping')
  const staged = !!(survey || source || photo || augmenting) && !mapping
  const failed = !!survey && !items.length
  useEffect(() => {
    if (staged) preview.current?.scrollIntoView({ block: 'start' })
  }, [staged, detail])
  const matchNeeded = !!address.trim()
  const clear = () => {
    lookup.current = null
    setFetching(false)
    setAugmenting(false)
    setApproximate(false)
    setTracing(false)
    setPhoto('')
    setSource('')
    setExtras([])
    setRemoved([])
    setResult('')
    setCorner(undefined)
    setCenter(middle)
    setSurvey(undefined)
    setError('')
    setSkip(false)
  }
  async function run(label: string, task: () => Promise<void>) {
    if (busy) return
    setBusy(label)
    setError('')
    try {
      await task()
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy('')
    }
  }
  function search() {
    run('Finding address…', async () => {
      setMatches([])
      const parts = address.trim().split(/\s*,\s*/)
      const [lat, lon] = parts.map(Number)
      if (parts.length === 2 && parts.every(Boolean) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180) {
        setMatches([{ lat, lon, name: 'Garden site', label: address }])
      } else {
        const data = await request<{ matches: Match[] }>('geocode', { address })
        setMatches(data.matches)
      }
    })
  }
  function loadSite({ lat, lon, name }: Site, approx = false) {
    const expand = !preciseSize && !draft.map && w === 24 && d === 18
    const width = expand ? 110 : w,
      depth = expand ? 150 : d
    const size = Math.min(1200, Math.max(300, Math.ceil(Math.max(width, depth) * 1.8)))
    clear()
    setSpan(size)
    setClimate('')
    setAddress('')
    setMatches([])
    setApproximate(approx)
    setDraft({ ...draft, width, depth, site: { lat, lon, name } })
    run('Mapping buildings, fences and terrain…', async () => {
      const args = { lat, lon, span: size }
      if (lat >= 17 && lat <= 73 && lon >= -180 && lon <= -64) {
        setFetching(true)
        const pending = request<{ photo: string }>('aerial', args)
          .then((r) => toJpeg(r.photo, full))
          .catch(() => '')
        lookup.current = pending
        pending.then((src) => {
          if (pending === lookup.current) {
            setSource(src)
            setFetching(false)
          }
        })
      }
      const data = await request<Survey>('survey', args).catch(() => null)
      setSurvey(data ?? { features: [], terrain: null, coverage: { structures: false, land: false } })
    })
  }
  function estimate() {
    run('Checking spring frosts…', async () => {
      const { date, count } = await request<{ date: string | null; count: number }>('climate', draft.site!)
      const frost = date ? changeYear('2024-' + date, draft.year) : draft.frost
      setDraft({ ...draft, frost })
      setClimate(
        date
          ? 'Estimated from ' + count + ' of the last 5 years with frost. Check local guidance.'
          : 'No spring frost in the last five years. Choose a local planting reference date.',
      )
    })
  }
  function aerial() {
    run('Fetching aerial image…', async () => {
      clear()
      const size = Math.min(1200, Math.max(180, Math.ceil(Math.max(w, d) * 1.8)))
      const { photo } = await request<{ photo: string }>('aerial', { ...draft.site, span: size })
      setSpan(size)
      setSource(photo)
    })
  }
  function trace() {
    if (source) {
      crop()
      return
    }
    lookup.current = null
    setFetching(false)
    setTracing(true)
  }
  function addToMap() {
    run('Opening site…', async () => {
      const image = await photos.get(draft.map!)
      clear()
      setAugmenting(true)
      setTracing(true)
      setPhoto(image ?? '')
    })
  }
  function crop() {
    run('Selecting area…', async () => {
      setPhoto(await toJpeg(source, area))
      setResult('')
      setCorner(undefined)
    })
  }
  function box(f: Feature, origin: 'AI' | 'Traced') {
    if (f.type === 'fence' && f.endpoints) return tracedLine(...f.endpoints, w, d, origin)
    const t = f.type === 'tree' ? 'canopy' : f.type
    const def = fixtures.find((entry) => entry.id === t)!
    const min = t === 'bed' ? 1 : 0.25
    const point = { x: f.x * w, y: f.y * d }
    return locate(
      {
        ...makeItem(def, point, draft),
        w: Math.max(min, round(f.w * w)),
        d: Math.max(min, round(f.d * d)),
        source: origin,
      },
      point,
      draft,
    )
  }
  function analyze() {
    run('Identifying features…', async () => {
      const picture = photo || (await toJpeg(source, area))
      if (!photo) setPhoto(picture)
      const data = await request<{ items: Feature[] }>('layout', { ai, photo: picture })
      const current = [...items.filter((i) => i.source !== 'AI'), ...(augmenting ? draft.items : [])]
      const added = data.items
        .map((f) => box(f, 'AI'))
        .filter(
          (i) =>
            !current.some(
              (b) =>
                b.type === i.type &&
                Math.abs(i.x - b.x) < Math.max(i.w, b.w) * 0.45 &&
                Math.abs(i.y - b.y) < Math.max(i.d, b.d) * 0.45,
            ),
        )
      setExtras([...extras.filter((i) => i.source !== 'AI'), ...added])
      setCorner(undefined)
      setResult(
        added.length
          ? 'Review these estimates. Added ' + added.length + ' features from the image.'
          : 'No additional features detected. Mark two points to add one.',
      )
    })
  }
  function clickMap(e: React.MouseEvent<HTMLDivElement>) {
    if (busy) return
    const b = e.currentTarget.getBoundingClientRect(),
      p = { x: (e.clientX - b.left) / b.width, y: (e.clientY - b.top) / b.height }
    if (!detail) {
      setCenter(p)
      setRemoved([])
      setSkip(false)
      return
    }
    if (!corner) {
      setCorner(p)
      return
    }
    const W = Math.abs(p.x - corner.x),
      D = Math.abs(p.y - corner.y)
    if (kind === 'fence' && Math.hypot(W * w, D * d) > 0.25) {
      setExtras([...extras, tracedLine([corner.x, corner.y], [p.x, p.y], w, d)])
    } else if (W > 0.001 && D > 0.001)
      setExtras([
        ...extras,
        box({ w: W, d: D, x: (p.x + corner.x) / 2, y: (p.y + corner.y) / 2, type: kind }, 'Traced'),
      ])
    setCorner(undefined)
  }
  function submit() {
    if (busy || !draft.name.trim()) return
    if (matchNeeded) {
      if (!matches.length) search()
      else setError('Choose a result to map this address.')
      return
    }
    if (failed && !skip) return
    run('Preparing garden…', async () => {
      const refresh = !!survey
      const current = draft.items
        .filter((i) => !refresh || !['Overture', 'Microsoft'].includes(i.source ?? ''))
        .map((i) => (w === g.width && d === g.depth ? i : locate(i, i, draft)))
      const saved = { ...draft, name: draft.name.trim(), items: [...current, ...items] }
      if (staged && !augmenting) {
        if (draft.site && (source || survey)) saved.site = centered(draft.site, area, span)
        saved.map = { id: uid(), width: w, depth: d, terrain, aerial: !!source || fetching }
        const picture = photo || (source ? await toJpeg(source, area) : '')
        if (picture) photos.set(saved.map, picture)
        else if (fetching && lookup.current)
          photos.set(
            saved.map,
            lookup.current.then((src) => (src ? toJpeg(src, area) : '')).catch(() => ''),
          )
      }
      if (creating) commit({ ...ws, gardens: [...ws.gardens, saved], active: saved.id })
      else change(saved)
      open('')
      setNotice(creating ? 'Garden created' : 'Garden updated')
    })
  }
  const tooLarge = (survey || source) && (w > span || d > span)
  const hasHouse = items.filter((i) => i.type === 'house').length
  const hasFence = items.filter((i) => i.type === 'fence').length
  const invalidSize = !!tooLarge || w < 4 || d < 4 || w > 600 || d > 600
  const display = augmenting ? [...draft.items.filter((i) => !i.date), ...items] : items
  return (
    <form
      className="stack site-form"
      onSubmit={(e) => {
        e.preventDefault()
        submit()
      }}
    >
      <fieldset disabled={!!busy} className="stack">
        <label>
          Garden name
          <input
            value={draft.name}
            required
            maxLength={64}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
          />
        </label>
        <div className="row">
          <h3>
            <MapPin size={18} />
            Map a location
          </h3>
          {draft.site && (
            <button
              className="text"
              type="button"
              onClick={() => {
                setDraft({ ...draft, site: undefined, map: undefined })
                setClimate('')
                clear()
              }}
            >
              Remove location
            </button>
          )}
        </div>
        {draft.site && (
          <div className="row">
            <strong>{draft.site.name}</strong>
            {!staged && (
              <button className="text" type="button" onClick={() => loadSite(draft.site!)}>
                <MapIcon size={16} />
                {draft.map ? 'Refresh site' : 'Map this location'}
              </button>
            )}
          </div>
        )}
        <div className="row">
          <input
            placeholder="Address, city or latitude, longitude"
            aria-label="Address"
            autoComplete="off"
            maxLength={280}
            value={address}
            onChange={(e) => {
              setAddress(e.target.value)
              setMatches([])
              setError('')
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                search()
              }
            }}
          />
          <button
            type="button"
            title="Search address"
            className="secondary"
            onClick={search}
            disabled={address.trim().length < 3}
          >
            <Search size={18} />
          </button>
        </div>
        {matches.length > 0 && (
          <div className="list">
            <small>Choose a location to load the site.</small>
            {matches.map((m, k) => (
              <button className="left" key={k} type="button" onClick={() => loadSite(m, m.approximate)}>
                <MapPin size={15} />
                {m.label}
              </button>
            ))}
          </div>
        )}
        <small>
          Search uses Photon and ©{' '}
          <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
            OpenStreetMap
          </a>
          . Selecting a result checks public map tiles, U.S. imagery where available and elevation.{' '}
          {user ? 'Location syncs privately.' : 'Exact coordinates last until reload.'}
        </small>
        {(draft.map || survey) && (
          <small>
            Map sources include ©{' '}
            <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
              OpenStreetMap contributors
            </a>
            ,{' '}
            <a href="https://docs.overturemaps.org/attribution/" target="_blank" rel="noreferrer">
              Overture Maps Foundation
            </a>{' '}
            and{' '}
            <a href="https://github.com/microsoft/USBuildingFootprints" target="_blank" rel="noreferrer">
              Microsoft
            </a>
            .
          </small>
        )}
        {mapping && (
          <div role="status" className="site-loading">
            <LoaderCircle />
            {busy}
            <small>Loading your site at the selected scale</small>
          </div>
        )}
        <div className="fields">
          {(['width', 'depth'] as const).map((k) => (
            <label key={k}>
              {k === 'width' ? 'East–west' : 'North–south'} (ft)
              <input
                type="number"
                min={4}
                max={600}
                step=".1"
                required
                value={draft[k] || ''}
                disabled={detail || !!(draft.map && !staged)}
                onChange={(e) => {
                  setDraft({ ...draft, [k]: +e.target.value })
                  setPreciseSize(true)
                  setRemoved([])
                  setSkip(false)
                }}
              />
            </label>
          ))}
        </div>
        {draft.map && !staged && (
          <button type="button" className="secondary" onClick={addToMap}>
            Trace more site features
          </button>
        )}
        {draft.map && !staged && (
          <small>
            The site is scaled to these dimensions.{' '}
            {draft.site ? 'Refresh the site' : 'Select an address again'} to change the area, or{' '}
            <button type="button" className="text" onClick={() => setDraft({ ...draft, map: undefined })}>
              remove the ground layer
            </button>{' '}
            and keep the items.
          </small>
        )}
        {tooLarge && (
          <div className="warning">
            The plan exceeds the loaded area.{' '}
            <button type="button" className="text" onClick={() => loadSite(draft.site!)}>
              Load wider map
            </button>
          </div>
        )}
        {staged && (
          <>
            <div ref={preview} className="site-head">
              <h3>
                <MapIcon size={17} />
                {detail ? 'Selected area' : 'Site preview'}
              </h3>
              <span>North ↑</span>
            </div>
            {approximate && (
              <div className="warning">
                This result may be a street or place center. Check the outline or enter a more precise
                location.
              </div>
            )}
            <div
              className={'map survey-map ' + (!detail ? 'overview' : '')}
              style={detail ? { maxWidth: 'min(440px, ' + Math.max(8, (70 * w) / d) + 'dvh)' } : undefined}
              onClick={clickMap}
            >
              {photo || source ? (
                <img alt="North-up layout" src={photo || source} draggable={false} />
              ) : (
                <svg
                  viewBox="0 0 100 100"
                  aria-label="North-up layout"
                  className="map-ground"
                  style={tracing ? { aspectRatio: w / d } : undefined}
                  preserveAspectRatio="none"
                >
                  {!tracing &&
                    survey?.terrain &&
                    survey.terrain.feet.slice(0, -survey.terrain.size).map((h, j) => {
                      const t = survey.terrain!,
                        n = t.size - 1
                      if (j % t.size === n) return null
                      return (
                        <rect
                          key={j}
                          x={((j % t.size) * 100) / n}
                          y={(Math.floor(j / t.size) * 100) / n}
                          width={100 / n + 0.15}
                          height={100 / n + 0.15}
                          fill={'hsl(88 35% ' + (52 + (30 * h) / Math.max(0.1, totalRelief)) + '%)'}
                        />
                      )
                    })}
                </svg>
              )}
              {!detail && !removed.length && (
                <Footprints items={surroundings} area={full} w={span} d={span} />
              )}
              {!detail && (
                <div
                  className="crop-box"
                  style={{
                    left: area.x * 100 + '%',
                    top: area.y * 100 + '%',
                    width: area.w * 100 + '%',
                    height: area.d * 100 + '%',
                  }}
                />
              )}
              {corner && <i style={{ left: corner.x * 100 + '%', top: corner.y * 100 + '%' }} />}
              <Footprints items={display} area={detail ? full : area} w={w || 1} d={d || 1} />
              {!detail && (
                <span className="address-pin" title="Address point">
                  +
                </span>
              )}
            </div>
            {augmenting ? (
              <small>Existing features stay in place. Mark any additions on the plan.</small>
            ) : (
              <div className="site-summary">
                <b>
                  {hasHouse} {hasHouse === 1 ? 'building' : 'buildings'}
                </b>
                <b>
                  {hasFence} {hasFence === 1 ? 'fence section' : 'fence sections'}
                </b>
                <b>
                  <Mountain size={14} />
                  {terrain ? range(terrain).toFixed(1) + ' ft relief' : 'No elevation'}
                </b>
              </div>
            )}
            {!detail && (
              <p>
                Click to center the {w} × {d} ft outline over your yard. Adjust the dimensions above. Property
                lines may differ.
              </p>
            )}
            {fetching && <small>Checking aerial coverage…</small>}
            {survey && (!hasHouse || !hasFence) && (
              <small>
                {!hasHouse ? 'No building identified inside this area. ' : ''}
                {!hasFence ? 'Fences are often missing from public maps. ' : ''}
                {source ? 'Use the image to add missing features.' : 'You can draw them or upload a plan.'}
              </small>
            )}
            {survey && (!survey.coverage.structures || !survey.coverage.land) && (
              <small>
                Some map layers were unavailable.{' '}
                <button className="text" type="button" onClick={() => loadSite(draft.site!)}>
                  Retry map lookup
                </button>
              </small>
            )}
            {survey && draft.items.some((i) => i.source === 'Overture' || i.source === 'Microsoft') && (
              <div className="warning">
                Saving replaces prior map imports, including edits to those features. Other items stay in
                place.
              </div>
            )}
            <small>
              {source ? 'USGS / USDA aerial · ' : ''}
              {terrain ? terrain.source + ' · ' : ''}Estimates may be out of date. Check features on site.
            </small>
            {!detail && source && ai.key && (
              <>
                <button className="secondary" type="button" disabled={invalidSize} onClick={analyze}>
                  <Sparkles size={16} />
                  Find more features with AI
                </button>
                <small>Sends only the aerial image inside the outline to {ai.provider} for review.</small>
              </>
            )}
            {!detail && source && (
              <button type="button" className="secondary" disabled={invalidSize} onClick={crop}>
                Use selected area
              </button>
            )}
            {!detail && (
              <button
                type="button"
                className="text"
                disabled={invalidSize}
                onClick={() => {
                  setKind('fence')
                  trace()
                }}
              >
                Trace a fence on this area
              </button>
            )}
            {!detail && !source && (
              <button type="button" className="secondary" disabled={invalidSize} onClick={trace}>
                Trace selected area
              </button>
            )}
            {detail && (
              <>
                {(source || survey) && (
                  <button
                    className="text"
                    type="button"
                    onClick={() => {
                      setTracing(false)
                      setPhoto('')
                      setExtras([])
                      setCorner(undefined)
                      setResult('')
                    }}
                  >
                    Reselect area
                  </button>
                )}
                {photo && (
                  <>
                    <button type="button" className="secondary" onClick={analyze} disabled={!ai.key}>
                      <Sparkles size={16} />
                      Detect layout with AI
                    </button>
                    <small>
                      {ai.key
                        ? 'Sends the selected image to ' +
                          ai.provider +
                          ' and keeps mapped and traced features.'
                        : 'Connect a vision-capable model in Settings to check the image for additional features.'}
                    </small>
                  </>
                )}
                {result && <p className="note">{result}</p>}
                <label>
                  {corner
                    ? 'Select the second point'
                    : kind === 'fence'
                      ? 'Click two fence endpoints'
                      : 'Click two opposite corners to mark a feature'}
                  <select
                    value={kind}
                    onChange={(e) => {
                      setKind(e.target.value)
                      setCorner(undefined)
                    }}
                  >
                    {kinds.map((k) => (
                      <option key={k} value={k}>
                        {nameOf(k)}
                      </option>
                    ))}
                  </select>
                </label>
              </>
            )}
            {items.length > 0 && (
              <details className="site-features">
                <summary>Review {items.length} features</summary>
                {items.map((i, index) => (
                  <div className="row" key={i.id}>
                    <span>
                      {index + 1}. {nameOf(i.type)} · {i.w} × {i.d} ft
                      <small>
                        {i.source} · {i.h} ft high
                      </small>
                    </span>
                    <button
                      className="icon"
                      type="button"
                      title="Remove feature"
                      onClick={() => setRemoved([...removed, i.id])}
                    >
                      <X size={16} />
                    </button>
                  </div>
                ))}
              </details>
            )}
            <button
              className="text"
              type="button"
              onClick={() => {
                clear()
                setDraft({
                  ...draft,
                  site: creating ? undefined : g.site,
                  width: creating ? w : g.width,
                  depth: creating ? d : g.depth,
                })
              }}
            >
              Discard site preview
            </button>
            {failed && (
              <div className="warning">
                <p>
                  No structures found inside the selection. Reposition the map, add a plan or continue without
                  structures.
                </p>
                <label className="skip">
                  <input type="checkbox" checked={skip} onChange={(e) => setSkip(e.target.checked)} />{' '}
                  Continue without structures
                </label>
              </div>
            )}
          </>
        )}
        <div className="actions">
          {!staged && !draft.map && (
            <button
              type="button"
              className="secondary"
              disabled={!draft.site || invalidSize}
              onClick={aerial}
            >
              Load USGS aerial
            </button>
          )}
          <label className="secondary upload">
            <Upload size={16} />
            Upload plan
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={invalidSize}
              onChange={(e) => {
                const file = e.target.files?.[0]
                if (file)
                  run('Loading image…', async () => {
                    if (
                      file.size > 15000000 ||
                      !['image/png', 'image/jpeg', 'image/webp'].includes(file.type)
                    )
                      throw Error('Choose a JPEG, PNG or WebP up to 15 MB.')
                    const picture = await toJpeg(file)
                    clear()
                    setPhoto(picture)
                  })
              }}
            />
          </label>
        </div>
        <small>
          Upload a north-up plan matching your dimensions to replace the preview. Images stay in memory.{' '}
          {user ? '' : 'Your layout and relative terrain save in this browser.'}
        </small>
        <hr />
        <div className="fields">
          <label>
            Season
            <select
              value={draft.year}
              onChange={(e) => {
                const year = +e.target.value
                setDraft({
                  ...draft,
                  year,
                  frost: changeYear(draft.frost, year),
                  items: draft.items.map((i) => (i.date ? { ...i, date: changeYear(i.date, year) } : i)),
                })
              }}
            >
              {Array.from({ length: 12 }, (_, n) => (
                <option key={n}>{year - 3 + n}</option>
              ))}
            </select>
          </label>
          <label>
            Last spring frost
            <input
              type="date"
              required
              value={draft.frost}
              min={draft.year + '-01-01'}
              max={draft.year + '-12-31'}
              onChange={(e) => {
                setDraft({ ...draft, frost: e.target.value })
                setClimate('')
              }}
            />
          </label>
        </div>
        {draft.site && (
          <>
            <button className="secondary" type="button" onClick={estimate}>
              Estimate last frost from weather history
            </button>
            <small>
              {climate} Forecast and frost history use rounded coordinates with{' '}
              <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">
                Open-Meteo
              </a>
              .
            </small>
          </>
        )}
        {!creating && (
          <small>
            Existing plantings retain their month and day. Shrinking the garden moves or trims items along its
            edges.
          </small>
        )}
      </fieldset>
      <div className="site-footer">
        {busy && !mapping && <p className="note">{busy}</p>}
        {error && <p role="alert">{error}</p>}
        <button
          className="primary"
          disabled={!!busy || invalidSize || !draft.name.trim() || (failed && !skip && !matchNeeded)}
        >
          <Check size={17} />
          {matchNeeded
            ? matches.length
              ? 'Choose a location above'
              : 'Find address'
            : creating
              ? 'Create garden'
              : 'Save garden'}
          {!matchNeeded && items.length
            ? ' and add ' + items.length + (items.length === 1 ? ' feature' : ' features')
            : ''}
        </button>
      </div>
    </form>
  )
}
