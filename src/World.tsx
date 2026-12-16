import { useLayoutEffect, useEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointer } from 'react'
import {
  ChevronDown,
  MapPin,
  Mountain,
  Image as Picture,
  Maximize,
  Minus,
  Plus,
  Grid2x2,
  Hand,
  MousePointer2,
  Undo2,
  Redo2,
  Sun,
  Sparkles,
  PanelLeftOpen,
  X,
  Layers,
  Ruler,
  Check,
} from 'lucide-react'
import { bestSpot } from './growing'
import { loaded, render } from './drawing'
import { projection } from './camera'
import { photos, toJpeg } from './reference'
import { request } from './client'
import { frame, range, elevation, contourInterval } from './land'
import type { Hit } from './drawing'
import type { CatalogItem, Garden, Item, Point, Plant, SiteMap } from './model'
import { bedAt, clamp, locate, makeItem, round, updateItem } from './model'

type Props = {
  g: Garden
  plants: Plant[]
  day: string
  pending?: CatalogItem
  selected?: string
  collapsed: boolean
  setCollapsed: (v: boolean) => void
  select: (id?: string) => void
  open: (name: string) => void
  undo: () => void
  redo: () => void
  canUndo: boolean
  canRedo: boolean
  change: (g: Garden) => void
  cancel: () => void
  place: (i: Item, repeat: boolean) => void
  catalog: CatalogItem[]
  dragRef: React.RefObject<CatalogItem | undefined>
}
const zero = { x: 0, y: 0 }
export function World({
  g,
  plants,
  day,
  pending,
  selected,
  collapsed,
  setCollapsed,
  select,
  open,
  undo,
  redo,
  canUndo,
  canRedo,
  change,
  cancel,
  place,
  catalog,
  dragRef,
}: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  const [flat, setFlat] = useState(false),
    [zoom, setZoom] = useState(1),
    [pan, setPan] = useState(zero)
  const [grid, setGrid] = useState(false),
    [light, setLight] = useState(false)
  const [tool, setTool] = useState('select'),
    [ready, setReady] = useState(false)
  const [ghost, setGhost] = useState<Item>(),
    [draft, setDraft] = useState<Garden>()
  const [contours, setContours] = useState(false)
  const [showPhoto, setShowPhoto] = useState(true)
  const [reference, setReference] = useState<{ map: SiteMap; image: HTMLImageElement }>()
  const image = reference && reference.map === g.map ? reference.image : undefined
  const terrain = g.map?.terrain
  const relief = terrain ? range(terrain) : 0
  const attribution = [
    g.items.some((i) => i.source === 'Overture') ? 'Overture Maps / OSM' : '',
    g.items.some((i) => i.source === 'Microsoft') ? 'Microsoft' : '',
    image && showPhoto && g.map?.aerial ? 'USGS / USDA' : '',
    terrain?.source,
  ]
    .filter(Boolean)
    .join(' · ')
  useEffect(() => {
    const map = g.map
    if (!map) return
    let live = true
    async function restore(m: SiteMap) {
      let src = await photos.get(m)
      if (!src && m.aerial && g.site && live && !photos.has(m)) {
        const span = Math.max(40, m.width, m.depth)
        const data = await request<{ photo: string }>('aerial', { lat: g.site.lat, lon: g.site.lon, span })
        src = await toJpeg(data.photo, frame({ x: 0.5, y: 0.5 }, m.width, m.depth, span))
        photos.set(m, src)
      }
      if (!src || !live) return
      const img = new Image()
      img.src = src
      await img.decode()
      if (live) setReference({ map: m, image: img })
    }
    // A saved site still has its terrain and structures if imagery is offline.
    restore(map).catch(() => {})
    return () => {
      live = false
    }
  }, [g.map, g.site])
  const [measure, setMeasure] = useState<Point[]>([])
  const [suggested, setSuggested] = useState<ReturnType<typeof bestSpot> | null>()
  function suggest() {
    if (!pending || !('sprite' in pending)) return
    const best = bestSpot(g, pending, day)
    setSuggested(best ?? null)
    setGhost(best ? makeItem(pending, best, g) : undefined)
  }
  const hits = useRef<Hit[]>([])
  const drag = useRef<
    { start: Point; origin: Point; item?: Item; moved: boolean; pan: boolean; latest?: Garden } | undefined
  >(undefined)
  const v = { ...size, flat, zoom, pan, grid, light, contours }
  const { s, ox, oy, project, unproject } = projection(g, v)
  const fit = () => {
    setZoom(1)
    setPan(zero)
  }
  const switchView = (value: boolean) => {
    fit()
    setFlat(value)
  }
  useLayoutEffect(() => {
    const el = canvas.current!
    const observer = new ResizeObserver(([entry]) => {
      const { width: w, height: h } = entry.contentRect
      setSize({ w, h })
    })
    observer.observe(el)
    loaded.then(() => setReady(true))
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    fit()
    setMeasure([])
    setGhost(undefined)
    setShowPhoto(true)
    setContours(false)
    if (g.map) setFlat(false)
  }, [g.id, g.map])
  useEffect(() => {
    setGhost(undefined)
    setSuggested(undefined)
    if (pending) setTool('select')
  }, [pending, day])
  useEffect(() => {
    const escape = (e: KeyboardEvent) => {
      if (
        e.key === 'Escape' ||
        (e.key === 'v' &&
          !e.ctrlKey &&
          !e.metaKey &&
          !(e.target as HTMLElement)?.matches('input,textarea,select'))
      ) {
        setTool('select')
        setGhost(undefined)
        setMeasure([])
      }
    }
    document.addEventListener('keydown', escape)
    return () => document.removeEventListener('keydown', escape)
  }, [])
  useLayoutEffect(() => {
    if (!ready || !size.w || !size.h) return
    const el = canvas.current!
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    if (el.width !== Math.round(size.w * dpr)) el.width = Math.round(size.w * dpr)
    if (el.height !== Math.round(size.h * dpr)) el.height = Math.round(size.h * dpr)
    const c = el.getContext('2d')!
    c.setTransform(dpr, 0, 0, dpr, 0, 0)
    hits.current = render(c, draft ?? g, v, plants, day, selected, ghost, showPhoto ? image : undefined)
    if (tool === 'ruler' && measure.length) {
      c.strokeStyle = '#13583c'
      c.fillStyle = '#13583c'
      c.lineWidth = 2.5
      c.beginPath()
      measure.forEach((p) => {
        const [x, y] = project(p.x, p.y)
        c.lineTo(ox + x * s, oy + y * s)
      })
      c.stroke()
      for (const p of measure) {
        const [x, y] = project(p.x, p.y)
        c.beginPath()
        c.arc(ox + x * s, oy + y * s, 5, 0, 7)
        c.fill()
      }
    }
  }, [
    g,
    plants,
    day,
    selected,
    draft,
    size,
    flat,
    zoom,
    pan,
    grid,
    light,
    ready,
    ghost,
    measure,
    tool,
    contours,
    image,
    showPhoto,
  ])
  function local(e: { clientX: number; clientY: number }) {
    const { left, top } = canvas.current!.getBoundingClientRect()
    return { x: e.clientX - left, y: e.clientY - top }
  }
  function hit(p: Point) {
    return hits.current.find((h) => h.has((p.x - ox) / s, (p.y - oy) / s))?.item
  }
  function snap(p: Point) {
    const n = grid ? 2 : 12
    return { x: Math.round(p.x * n) / n, y: Math.round(p.y * n) / n }
  }
  function marker(t: CatalogItem, p: Point) {
    let point = unproject(p.x, p.y)
    if ('sprite' in t) {
      const bed = g.items.findLast((i) =>
        i.type === 'bed' || i.type === 'pot' ? bedAt([i], unproject(p.x, p.y, i.h)) : false,
      )
      if (bed) point = bed.type === 'pot' ? bed : unproject(p.x, p.y, bed.h)
    }
    const item = makeItem(t, snap(point), g)
    return item
  }
  function down(e: ReactPointer) {
    if (e.button !== 0 && e.button !== 1) return
    const start = local(e)
    if (pending) {
      place(marker(pending, start), e.shiftKey)
      setSuggested(undefined)
      setGhost(undefined)
      return
    }
    if (tool === 'ruler') {
      const p = snap(unproject(start.x, start.y))
      setMeasure(measure.length === 1 ? [...measure, p] : [p])
      return
    }
    e.currentTarget.setPointerCapture(e.pointerId)
    const item = hit(start)
    drag.current = { start, origin: pan, item, pan: tool === 'pan' || e.button === 1 || !item, moved: false }
  }
  function move(e: ReactPointer<HTMLCanvasElement>) {
    const p = local(e)
    const active = drag.current
    if (pending) {
      if (!suggested) setGhost(marker(pending, p))
      return
    }
    if (!active) {
      e.currentTarget.style.cursor =
        tool === 'ruler' ? 'crosshair' : tool === 'pan' ? 'grab' : hit(p) ? 'move' : 'default'
      return
    }
    const dx = p.x - active.start.x,
      dy = p.y - active.start.y
    if (!active.moved && Math.hypot(dx, dy) < 4) return
    active.moved = true
    if (active.pan) {
      setPan({ x: active.origin.x + dx, y: active.origin.y + dy })
      return
    }
    const a = unproject(p.x, p.y),
      b = unproject(active.start.x, active.start.y),
      i = active.item!
    const item = locate(i, snap({ x: i.x + a.x - b.x, y: i.y + a.y - b.y }), g)
    active.latest = updateItem(g, item)
    setDraft(active.latest)
  }
  function up() {
    const a = drag.current
    if (!a) return
    if (a.latest) change(a.latest)
    if (!a.moved && tool === 'select') select(a.item?.id)
    drag.current = undefined
    setDraft(undefined)
  }
  function choose(t: string) {
    cancel()
    setTool(t)
    setMeasure([])
  }
  const maxZoom = g.map ? 20 : 4
  const zoomBy = (factor: number, p?: Point) => {
    const next = clamp(round(zoom * factor), 0.4, maxZoom)
    if (p) {
      const x = p.x - size.w / 2,
        y = p.y - size.h / 2
      setPan({ x: x - ((x - pan.x) * next) / zoom, y: y - ((y - pan.y) * next) / zoom })
    }
    setZoom(next)
  }
  const measureText =
    measure.length === 2
      ? round(Math.hypot(measure[0].x - measure[1].x, measure[0].y - measure[1].y)) +
        ' ft' +
        (terrain
          ? ' · ' +
            round(
              Math.abs(elevation(g, measure[0].x, measure[0].y) - elevation(g, measure[1].x, measure[1].y)),
            ) +
            ' ft elevation change'
          : ' · Select two more points')
      : measure.length
        ? 'Select the end point'
        : 'Select the start point'
  return (
    <div className="world">
      <div className="stage">
        <canvas
          aria-label="Interactive garden layout"
          className={pending ? 'placing' : ''}
          ref={canvas}
          onPointerDown={down}
          onPointerUp={up}
          onPointerMove={move}
          onPointerCancel={() => {
            drag.current = undefined
            setDraft(undefined)
          }}
          onPointerLeave={() => {
            if (!suggested) setGhost(undefined)
          }}
          onWheel={(e) => zoomBy(Math.exp(-clamp(e.deltaY, -100, 100) * 0.0015), local(e))}
          onDragOver={(e) => {
            if (dragRef.current) {
              e.preventDefault()
              setGhost(marker(dragRef.current, local(e)))
            }
          }}
          onDragLeave={() => setGhost(undefined)}
          onDrop={(e) => {
            e.preventDefault()
            const t = catalog.find((i) => i.id === e.dataTransfer.getData('text/plain'))
            if (t) place(marker(t, local(e)), false)
            setGhost(undefined)
          }}
        />
      </div>
      <div className="project">
        {collapsed && (
          <button
            title="Open garden tools"
            className="icon floating expand"
            onClick={() => setCollapsed(false)}
          >
            <PanelLeftOpen />
          </button>
        )}
        <div>
          <button className="garden-name" onClick={() => open('gardens')}>
            <span>{g.name}</span>
            <ChevronDown size={18} />
          </button>
          <button
            className="location"
            title="Edit location and garden dimensions"
            onClick={() => open('site')}
          >
            <MapPin size={15} />
            {g.site?.name || (g.map ? 'Mapped garden' : 'Set location')}
            <b /> {g.width} × {g.depth} ft
          </button>
        </div>
      </div>
      <div className="toolbox floating">
        <button
          title="Select and move (V)"
          className={tool === 'select' && !pending ? 'chosen' : ''}
          onClick={() => choose('select')}
        >
          <MousePointer2 fill={tool === 'select' ? 'currentColor' : 'none'} />
        </button>
        <button title="Pan" className={tool === 'pan' ? 'chosen' : ''} onClick={() => choose('pan')}>
          <Hand />
        </button>
        <i />
        <button title="Undo" disabled={!canUndo} onClick={undo}>
          <Undo2 />
        </button>
        <button title="Redo" disabled={!canRedo} onClick={redo}>
          <Redo2 />
        </button>
        <i />
        <button
          title="Measure"
          className={tool === 'ruler' ? 'chosen' : ''}
          onClick={() => choose(tool === 'ruler' ? 'select' : 'ruler')}
        >
          <Ruler />
        </button>
        <button
          title="Foot grid and half-foot snapping"
          className={grid ? 'chosen' : ''}
          onClick={() => setGrid(!grid)}
        >
          <Grid2x2 />
        </button>
      </div>
      <div className="views">
        <div className="floating view-toggle">
          <button className={flat ? 'chosen' : ''} onClick={() => switchView(true)}>
            2D
          </button>
          <button className={!flat ? 'chosen' : ''} onClick={() => switchView(false)}>
            3D
          </button>
        </div>
        <button
          title="Sunlight estimates"
          className={'icon floating sunlight ' + (light ? 'on' : '')}
          onClick={() => setLight(!light)}
        >
          <Sun size={21} />
        </button>
        <button
          title="Garden items and cut sheets"
          className="icon floating layers"
          onClick={() => open('layers')}
        >
          <Layers size={20} />
        </button>
      </div>
      <div className="canvas-note">
        {pending ? (
          <div className="hint">
            {suggested && ghost ? (
              <>
                {suggested.hours}h sun · {suggested.inBed ? 'In a bed' : 'In ground'}
                <button className="suggest" onClick={() => place(ghost, false)}>
                  Plant here
                </button>
              </>
            ) : (
              <>
                {suggested === null ? 'No open sunny spot found' : 'Place ' + pending.name.toLowerCase()}
                {suggested !== null &&
                  ('sprite' in pending ? (
                    <button className="suggest" onClick={suggest}>
                      Suggest a spot
                    </button>
                  ) : (
                    <span> · Shift to repeat</span>
                  ))}
              </>
            )}
            <button onClick={cancel} title="Cancel placement">
              <X />
            </button>
          </div>
        ) : tool === 'ruler' ? (
          <div className="hint">
            {measureText}
            <button onClick={() => choose('select')} title="Done measuring">
              <Check />
            </button>
          </div>
        ) : light ? (
          <div className="hint light-key">
            <strong>Est. sun</strong>
            <b />
            6h+
            <b />
            4–6h
            <b />
            &lt;4h
            <button onClick={() => setLight(false)} title="Close sunlight">
              <X />
            </button>
          </div>
        ) : null}
      </div>
      <div className="lower-left">
        <div className="compass" title="North">
          <span style={{ transform: 'rotate(' + (flat ? 0 : 47) + 'deg)' }}>
            <b>N</b>
            <i />
          </span>
        </div>
        <div className="zoom floating">
          <button onClick={() => zoomBy(0.8)} title="Zoom out" disabled={zoom <= 0.4}>
            <Minus />
          </button>
          <button title="Reset zoom" onClick={fit}>
            {Math.round(zoom * 100)}%
          </button>
          <button onClick={() => zoomBy(1.25)} title="Zoom in" disabled={zoom >= maxZoom}>
            <Plus />
          </button>
          <i />
          <button title="Fit garden" onClick={fit}>
            <Maximize />
          </button>
        </div>
      </div>
      {g.map && (
        <div className="site-layers">
          {(terrain || image) && (
            <div className="floating">
              {image && (
                <button
                  aria-pressed={showPhoto}
                  onClick={() => setShowPhoto(!showPhoto)}
                  title="Show image on the ground"
                >
                  <Picture size={16} />
                  {g.map.aerial ? 'Aerial' : 'Plan'}
                </button>
              )}
              {terrain && (
                <button
                  aria-pressed={contours}
                  onClick={() => setContours(!contours)}
                  title={
                    terrain.source +
                    ' · ' +
                    relief +
                    ' ft elevation change. Toggle contour lines every ' +
                    contourInterval(relief) +
                    ' ft.'
                  }
                >
                  <Mountain size={16} />
                  {contours ? contourInterval(relief) + ' ft contours' : relief + ' ft relief'}
                </button>
              )}
            </div>
          )}
          <button className="credit" title="View site details" onClick={() => open('site')}>
            {attribution ? '© ' + attribution : 'Site details'}
          </button>
        </div>
      )}
      {!g.map && !g.items.length && (
        <button className="floating map-trigger" onClick={() => open('site')}>
          <MapPin size={16} />
          Map this garden
        </button>
      )}
      <button className="ask" onClick={() => open('chat')}>
        <Sparkles size={21} /> Ask AI
      </button>
    </div>
  )
}
