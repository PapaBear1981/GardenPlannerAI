import { useState } from 'react'
import { Check, MapPin, Search, Sparkles, Upload, X } from 'lucide-react'
import type { PanelProps } from './Panels'
import { blank, clamp, fixtures, locate, makeItem, round, year } from './model'
import type { Point, Site } from './model'
import { changeYear } from './growing'
import { errorText, request } from './client'

type Feature = Point & { w: number; d: number; type: string }
type Match = Site & { label: string }
const kinds = ['house', 'shed', 'tree', 'bed', 'plot', 'path', 'gravel', 'fence', 'pond', 'rose', 'trellis']
const nameOf = (id: string) => fixtures.find((f) => f.id === id)!.name
async function toJpeg(source: File | string, area?: { x: number; y: number; w: number; d: number }) {
  const img = new Image()
  const url = typeof source === 'string' ? source : URL.createObjectURL(source)
  try {
    img.src = url
    await img.decode()
    const canvas = document.createElement('canvas')
    const w = area ? img.width * area.w : img.width,
      h = area ? img.height * area.d : img.height
    const factor = 1000 / Math.max(w, h)
    canvas.width = Math.max(1, Math.round(w * factor))
    canvas.height = Math.max(1, Math.round(h * factor))
    const c = canvas.getContext('2d')!
    c.fillStyle = 'white'
    c.fillRect(0, 0, canvas.width, canvas.height)
    c.drawImage(
      img,
      (area?.x ?? 0) * img.width,
      (area?.y ?? 0) * img.height,
      w,
      h,
      0,
      0,
      canvas.width,
      canvas.height,
    )
    return canvas.toDataURL('image/jpeg', 0.93)
  } finally {
    if (typeof source !== 'string') URL.revokeObjectURL(url)
  }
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
    [span, setSpan] = useState(200)
  const [center, setCenter] = useState({ x: 0.5, y: 0.5 }),
    [features, setFeatures] = useState<Feature[]>([])
  const [corner, setCorner] = useState<Point>(),
    [kind, setKind] = useState('house'),
    [result, setResult] = useState('')
  const w = draft.width,
    d = draft.depth
  const area = {
    x: clamp(center.x - w / span / 2, 0, 1 - w / span),
    y: clamp(center.y - d / span / 2, 0, 1 - d / span),
    w: w / span,
    d: d / span,
  }
  const clear = () => {
    setPhoto('')
    setSource('')
    setFeatures([])
    setResult('')
    setCorner(undefined)
  }
  async function run(label: string, task: () => Promise<void>) {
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
    run('Searching…', async () => {
      setMatches([])
      const parts = address
        .trim()
        .split(/\s*,\s*/)
        .map(Number)
      if (
        parts.length === 2 &&
        parts.every(Number.isFinite) &&
        Math.abs(parts[0]) <= 90 &&
        Math.abs(parts[1]) <= 180
      ) {
        setMatches([{ lat: parts[0], lon: parts[1], name: 'Garden site', label: address }])
      } else {
        const data = await request<{ matches: Match[] }>('geocode', { address })
        setMatches(data.matches)
      }
    })
  }
  function useSite({ lat, lon, name }: Site) {
    clear()
    setClimate('')
    setAddress('')
    setMatches([])
    setDraft({ ...draft, site: { lat, lon, name } })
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
      const span = Math.min(1200, Math.max(180, Math.ceil(Math.max(w, d) * 1.8)))
      const { photo } = await request<{ photo: string }>('aerial', { ...draft.site, span })
      setSpan(span)
      setCenter({ x: 0.5, y: 0.5 })
      setSource(photo)
    })
  }
  function crop() {
    run('Selecting area…', async () => {
      setPhoto(await toJpeg(source, area))
      setFeatures([])
      setResult('')
      setCorner(undefined)
    })
  }
  function analyze() {
    run('Identifying features…', async () => {
      const { items } = await request<{ items: Feature[] }>('layout', { ai, photo })
      setFeatures(items)
      setCorner(undefined)
      setResult(
        items.length
          ? 'Review these estimates and remove incorrect features before saving.'
          : 'No features detected. Mark two corners on the image to add one.',
      )
    })
  }
  function clickMap(e: React.MouseEvent<HTMLDivElement>) {
    const b = e.currentTarget.getBoundingClientRect()
    const p = { x: (e.clientX - b.left) / b.width, y: (e.clientY - b.top) / b.height }
    if (!photo) {
      setCenter(p)
      return
    }
    if (!corner) {
      setCorner(p)
      return
    }
    const W = Math.abs(p.x - corner.x),
      D = Math.abs(p.y - corner.y)
    if (W > 0.001 && D > 0.001)
      setFeatures([...features, { w: W, d: D, x: (p.x + corner.x) / 2, y: (p.y + corner.y) / 2, type: kind }])
    setCorner(undefined)
  }
  function submit() {
    if (busy || !draft.name.trim()) return
    const current = draft.items.map((i) => locate(i, i, draft))
    const items = features.map((f) => {
      const def = fixtures.find((entry) => entry.id === f.type)!
      const min = f.type === 'bed' ? 1 : 0.25
      const point = { x: f.x * w, y: f.y * d }
      return locate(
        {
          ...makeItem(def, point, draft),
          w: Math.max(min, round(f.w * w)),
          d: Math.max(min, round(f.d * d)),
        },
        point,
        draft,
      )
    })
    const saved = { ...draft, name: draft.name.trim(), items: [...current, ...items] }
    if (creating) commit({ ...ws, gardens: [...ws.gardens, saved], active: saved.id })
    else change(saved)
    open('')
    setNotice(creating ? 'Garden created' : 'Garden updated')
  }
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault()
        submit()
      }}
    >
      <label>
        Garden name
        <input
          value={draft.name}
          required
          maxLength={64}
          onChange={(e) => setDraft({ ...draft, name: e.target.value })}
        />
      </label>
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
              onChange={(e) => {
                setDraft({ ...draft, [k]: +e.target.value })
                if (source) clear()
              }}
            />
          </label>
        ))}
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
      {!creating && (
        <small>
          Existing planting dates keep their month and day. Shrinking a garden moves or trims items at its
          edges.
        </small>
      )}
      <hr />
      <h3>
        <MapPin size={18} />
        Location and weather
      </h3>
      {draft.site && (
        <div className="row">
          <strong>{draft.site.name}</strong>
          <button
            type="button"
            className="text"
            onClick={() => {
              setDraft({ ...draft, site: undefined })
              setClimate('')
              clear()
            }}
          >
            Remove
          </button>
        </div>
      )}
      <div className="row">
        <input
          placeholder="Address, city or latitude, longitude"
          aria-label="Address"
          autoComplete="off"
          maxLength={280}
          value={address}
          onChange={(e) => setAddress(e.target.value)}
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
          disabled={!!busy || address.trim().length < 3}
        >
          <Search size={18} />
        </button>
      </div>
      {matches.length > 0 && (
        <div className="list">
          {matches.map((m, k) => (
            <button className="left" key={k} type="button" onClick={() => useSite(m)}>
              <MapPin size={15} />
              {m.label}
            </button>
          ))}
        </div>
      )}
      <small>
        Search sends the query to{' '}
        <a target="_blank" rel="noreferrer" href="https://photon.komoot.io/">
          Photon
        </a>{' '}
        (©{' '}
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
          OpenStreetMap contributors
        </a>
        ). Weather uses rounded coordinates with{' '}
        <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">
          Open-Meteo
        </a>
        .{' '}
        {user
          ? 'Only coordinates and a locality are saved to your private garden.'
          : 'Your selected location lasts until reload.'}
      </small>
      {draft.site && (
        <>
          <button className="secondary" type="button" onClick={estimate} disabled={!!busy}>
            Estimate last frost from weather history
          </button>
          {climate && <small>{climate}</small>}
        </>
      )}
      <hr />
      <h3>Map your layout</h3>
      <p>
        Use a north-up U.S. aerial image or upload a plan that matches your dimensions. Confirm the scale and
        boundaries before building.
      </p>
      <div className="actions">
        <button
          type="button"
          className="secondary"
          disabled={!!busy || !draft.site || w < 4 || d < 4}
          onClick={aerial}
        >
          Load USGS aerial
        </button>
        <label className="secondary upload">
          <Upload size={16} />
          Upload plan
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            disabled={!!busy}
            onChange={(e) => {
              const file = e.target.files?.[0]
              if (file)
                run('Loading image…', async () => {
                  clear()
                  if (file.size > 15000000 || !['image/png', 'image/jpeg', 'image/webp'].includes(file.type))
                    throw Error('Choose a JPEG, PNG or WebP up to 15 MB.')
                  setPhoto(await toJpeg(file))
                })
            }}
          />
        </label>
      </div>
      <small>
        Aerial lookup sends coordinates to USGS.{' '}
        {ai.key
          ? 'AI analysis sends the selected image to ' + ai.provider + '.'
          : 'For AI detection, first connect a vision-capable model in Settings.'}{' '}
        Images are discarded when you close this window.
      </small>
      {(source || photo) && (
        <>
          <div className="map" onClick={clickMap}>
            <img alt="North-up layout" src={photo || source} draggable={false} />
            {!photo && (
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
            {features.map((f, index) => (
              <div
                key={index}
                className="map-mark"
                style={{
                  left: (f.x - f.w / 2) * 100 + '%',
                  top: (f.y - f.d / 2) * 100 + '%',
                  width: f.w * 100 + '%',
                  height: f.d * 100 + '%',
                }}
              >
                {index + 1}
              </div>
            ))}
          </div>
          {source && (
            <small>
              USGS, USDA, The National Map · Orthoimagery. {span} ft across before cropping. Images may be
              outdated.
            </small>
          )}
          {!photo ? (
            <>
              <p>
                Click to center the {w} × {d} ft garden outline.
              </p>
              <button type="button" className="secondary" onClick={crop}>
                Use selected area
              </button>
            </>
          ) : (
            <>
              {source && (
                <button
                  className="text"
                  type="button"
                  onClick={() => {
                    setPhoto('')
                    setFeatures([])
                    setCorner(undefined)
                  }}
                >
                  Reselect area
                </button>
              )}
              <button type="button" className="secondary" onClick={analyze} disabled={!ai.key || !!busy}>
                <Sparkles size={16} />
                {features.length ? 'Replace marks with AI detection' : 'Detect layout with AI'}
              </button>
              {result && <p className="note">{result}</p>}
              <label>
                {corner ? 'Click the opposite corner' : 'Or click two opposite corners to mark a feature'}
                <select value={kind} onChange={(e) => setKind(e.target.value)}>
                  {kinds.map((k) => (
                    <option key={k} value={k}>
                      {nameOf(k)}
                    </option>
                  ))}
                </select>
              </label>
              {features.map((f, index) => (
                <div className="row" key={index}>
                  <span>
                    {index + 1}. {nameOf(f.type)} · {round(w * f.w)} × {round(d * f.d)} ft
                  </span>
                  <button
                    className="icon"
                    type="button"
                    title="Remove feature"
                    onClick={() => setFeatures(features.filter((_, k) => k !== index))}
                  >
                    <X size={16} />
                  </button>
                </div>
              ))}
            </>
          )}
          <button className="text" type="button" onClick={clear}>
            Discard image and marks
          </button>
        </>
      )}
      {busy && <p className="note">{busy}</p>}
      {error && <p role="alert">{error}</p>}
      <button className="primary" disabled={!!busy || !draft.name.trim()}>
        <Check size={17} />
        {creating ? 'Create garden' : 'Save garden'}
        {features.length ? ' and add ' + features.length + ' features' : ''}
      </button>
    </form>
  )
}
