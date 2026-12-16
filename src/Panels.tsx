import type { User } from '@supabase/supabase-js'
import type { Garden, Workspace, Plant, Item, CatalogItem } from './model'
import type { AI } from './client'
import type { Forecast } from './growing'

export type Message = { role: 'user' | 'assistant'; content: string }
export type PanelProps = {
  saving: boolean
  panel: string
  g: Garden
  ws: Workspace
  commit: (d: Workspace) => void
  change: (g: Garden) => void
  open: (v: string) => void
  select: (id?: string) => void
  choose: (i: CatalogItem) => void
  info: (p: Plant) => void
  guide?: Plant
  day: string
  item?: Item
  remove: () => void
  catalog: CatalogItem[]
  plants: Plant[]
  ai: AI
  setAI: (v: AI) => void
  user?: User
  weather?: Forecast
  weatherError: string
  setNotice: (v: string) => void
  edit: (i: Item, rotate?: boolean) => void
  messages: Message[]
  setMessages: (m: Message[]) => void
  addPlant: (p: Plant) => void
}
import { useEffect, useState, useRef } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  ChevronRight,
  CloudSun,
  CloudRain,
  Cloud,
  CloudSnow,
  Copy,
  Download,
  Eye,
  EyeOff,
  Hammer,
  KeyRound,
  Layers,
  LogOut,
  MapPin,
  Pencil,
  Plus,
  Printer,
  RotateCw,
  Search,
  Sparkles,
  Sun,
  Trash2,
  X,
} from 'lucide-react'
import { addDays, bedAt, cutList, daysToPick, isPlant, method, plantingDate, pretty, uid } from './model'
import { placement, plantingAdvice, stage } from './growing'
import { db, defaultModels, download, errorText } from './client'
import { Art } from './Library'
import { Chat, Custom } from './Assist'
import { SiteSettings } from './Site'

const titles: Record<string, string> = {
  gardens: 'My gardens',
  site: 'Garden settings',
  new: 'New garden',
  settings: 'Settings',
  layers: 'Garden items',
  calendar: 'Planting calendar',
  chat: 'Garden assistant',
  guide: 'Plant library',
  custom: 'Add custom plant',
  cut: 'Planter cut sheet',
  item: 'Edit item',
}
export function Panels(p: PanelProps) {
  const { panel, open, item, catalog } = p
  const drawer = ['item', 'chat', 'layers'].includes(panel)
  const definition = catalog.find((t) => t.id === item?.type)
  const title = panel === 'item' ? definition?.name : titles[panel]
  const close = () => open('')
  const heading = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    heading.current?.focus({ preventScroll: true })
  }, [])
  return (
    <div
      className={drawer ? 'dock' : 'shade'}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !drawer) close()
      }}
    >
      <section className={'panel panel-' + panel} role="dialog" aria-modal={!drawer} aria-label={title}>
        <div className="panel-head row">
          <h2>
            {panel === 'chat' && <Sparkles size={21} />}
            {panel === 'cut' && (
              <button onClick={() => open('item')} title="Back to bed">
                <ArrowLeft size={19} />
              </button>
            )}
            {title}
          </h2>
          <button ref={heading} title="Close" className="icon" onClick={close}>
            <X size={19} />
          </button>
        </div>
        <div className="panel-content">
          {panel === 'gardens' && <Gardens {...p} />}
          {(panel === 'site' || panel === 'new') && <SiteSettings {...p} />}
          {panel === 'settings' && <Settings {...p} />}
          {panel === 'layers' && <Items {...p} />}
          {panel === 'guide' && <Guide {...p} />}
          {panel === 'calendar' && <Calendar {...p} />}
          {panel === 'custom' && <Custom {...p} />}
          {panel === 'chat' && <Chat {...p} />}
          {panel === 'item' && item && definition && <Editor {...p} item={item} definition={definition} />}
          {panel === 'cut' && item && <Cut item={item} g={p.g} />}
        </div>
      </section>
    </div>
  )
}
export function Account({ recovery, done }: { recovery?: boolean; done: () => void }) {
  const [mode, setMode] = useState(recovery ? 'New password' : 'Sign in')
  const [email, setEmail] = useState(''),
    [password, setPassword] = useState(''),
    [busy, setBusy] = useState(false)
  const [status, setStatus] = useState(''),
    [error, setError] = useState('')
  function swap(mode: string) {
    setMode(mode)
    setError('')
    setStatus('')
  }
  async function submit() {
    if (!db) return
    setBusy(true)
    setStatus('')
    setError('')
    try {
      const auth = db.auth
      const { error } =
        mode === 'Sign in'
          ? await auth.signInWithPassword({ email, password })
          : mode === 'New password'
            ? await auth.updateUser({ password })
            : mode === 'Reset password'
              ? await auth.resetPasswordForEmail(email, { redirectTo: location.origin })
              : await auth.signUp({ email, password, options: { emailRedirectTo: location.origin } })
      if (error) throw error
      if (recovery) done()
      else if (mode !== 'Sign in') {
        swap('Sign in')
        setStatus('Check your email for a link to continue.')
      }
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <form
      className="auth stack"
      onSubmit={(e) => {
        e.preventDefault()
        submit()
      }}
    >
      <h2>{mode}</h2>
      <p className="muted">Your garden plans and saved locations are private to your account.</p>
      {!recovery && (
        <label>
          Email
          <input
            required
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
      )}
      {mode !== 'Reset password' && (
        <label>
          Password
          <input
            type="password"
            required
            minLength={mode === 'Sign in' ? 1 : 8}
            autoComplete={mode === 'Sign in' ? 'current-password' : 'new-password'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
      )}
      {error && <div role="alert">{error}</div>}
      {status && <p className="note">{status}</p>}
      <button className="primary" disabled={busy}>
        {busy ? 'Please wait…' : mode}
      </button>
      {!recovery && (
        <div className="row">
          {mode === 'Sign in' ? (
            <>
              <button type="button" onClick={() => swap('Create account')}>
                Create account
              </button>
              <button type="button" onClick={() => swap('Reset password')}>
                Forgot password?
              </button>
            </>
          ) : (
            <button type="button" onClick={() => swap('Sign in')}>
              Back to sign in
            </button>
          )}
        </div>
      )}
    </form>
  )
}
function Settings({ ai, setAI, user, open, setNotice, ws, saving }: PanelProps) {
  const [draft, setDraft] = useState(ai),
    [show, setShow] = useState(false)
  const [error, setError] = useState('')
  return (
    <div className="stack">
      <div className="line-item">
        <div>
          <h3>{user?.email ?? 'Local workspace'}</h3>
          <p className="muted">
            {user
              ? 'Signed in with Supabase'
              : 'Plans are saved in this browser. Connect Supabase on the server to enable private accounts and location sync.'}
          </p>
        </div>
        {user && (
          <button
            className="secondary"
            disabled={saving}
            onClick={async () => {
              const r = await db?.auth.signOut({ scope: 'local' })
              if (r?.error) setError(r.error.message)
            }}
          >
            <LogOut size={16} />
            Sign out
          </button>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      <div className="row">
        <button className="text" onClick={() => open('site')}>
          <MapPin size={17} />
          Garden settings
        </button>
        <button
          className="text"
          onClick={() => download('gardens.json', JSON.stringify(ws, null, 2), 'application/json')}
        >
          <Download size={16} />
          Export my data
        </button>
      </div>
      <hr />
      <h3>
        <KeyRound size={18} /> AI connection
      </h3>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault()
          setAI({ ...draft, key: draft.key.trim(), model: draft.model.trim() })
          open('')
          setNotice(draft.key ? 'AI settings saved for this tab' : 'Using local garden tips')
        }}
      >
        <label>
          Provider
          <select
            value={draft.provider}
            onChange={(e) => {
              const provider = e.target.value as AI['provider']
              setDraft({ provider, model: defaultModels[provider], key: '' })
              setShow(false)
            }}
          >
            {Object.keys(defaultModels).map((provider) => (
              <option key={provider}>{provider}</option>
            ))}
          </select>
        </label>
        <label>
          Model
          <input
            required
            value={draft.model}
            maxLength={120}
            onChange={(e) => setDraft({ ...draft, model: e.target.value })}
          />
        </label>
        <label>
          API key
          <div className="secret">
            <input
              type={show ? 'text' : 'password'}
              placeholder="Paste your key"
              autoComplete="off"
              value={draft.key}
              maxLength={600}
              onChange={(e) => setDraft({ ...draft, key: e.target.value })}
            />
            <button title={show ? 'Hide key' : 'Show key'} type="button" onClick={() => setShow(!show)}>
              {show ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
        </label>
        <p className="muted">
          The key stays in this tab’s memory until you reload or sign out. AI requests pass through the app
          server to your provider. Your provider may charge for usage.
        </p>
        <div className="actions">
          {ai.key && (
            <button
              className="secondary"
              type="button"
              onClick={() => {
                setAI({ ...ai, key: '' })
                setDraft({ ...draft, key: '' })
                setNotice('Key cleared')
              }}
            >
              Clear key
            </button>
          )}
          <button className="primary">Save settings</button>
        </div>
      </form>
    </div>
  )
}
function Gardens({ ws, g, open, commit }: PanelProps) {
  const [del, setDel] = useState('')
  const activate = (garden: Garden, append = false) => {
    commit({ ...ws, active: garden.id, gardens: append ? [...ws.gardens, garden] : ws.gardens })
    open('')
  }
  return (
    <div className="stack">
      <p className="muted">Duplicate a layout to explore another design without changing the original.</p>
      {ws.gardens.map((a) => (
        <div className={'garden-row ' + (g.id === a.id ? 'current' : '')} key={a.id}>
          <button className="left" onClick={() => activate(a)}>
            <span className="badge-icon">
              <Layers size={21} />
            </span>
            <span>
              <strong>{a.name}</strong>
              <small>
                {a.width} × {a.depth} ft · {a.items.length} items · {a.year}
              </small>
            </span>
            {a.id === g.id && <Check size={16} />}
          </button>
          {a.id === g.id && (
            <button title="Edit garden" className="icon" onClick={() => open('site')}>
              <Pencil size={16} />
            </button>
          )}
          <button
            title={'Duplicate ' + a.name}
            className="icon"
            onClick={() => activate({ ...a, id: uid(), name: a.name + ' copy' }, true)}
          >
            <Copy size={17} />
          </button>
          {ws.gardens.length > 1 && (
            <button className="icon" title={'Delete ' + a.name} onClick={() => setDel(a.id)}>
              <Trash2 size={17} />
            </button>
          )}
          {del === a.id && (
            <div className="actions full">
              <button className="secondary" onClick={() => setDel('')}>
                Cancel
              </button>
              <button
                className="danger"
                onClick={() => {
                  const gardens = ws.gardens.filter((v) => v.id !== del)
                  commit({ ...ws, gardens, active: g.id === del ? gardens[0].id : g.id })
                  setDel('')
                }}
              >
                Delete garden
              </button>
            </div>
          )}
        </div>
      ))}
      <button className="primary" onClick={() => open('new')}>
        <Plus size={17} />
        New garden
      </button>
    </div>
  )
}
function Items({ g, catalog, select, open }: PanelProps) {
  const [query, setQuery] = useState('')
  const sorted = [...g.items].sort((a, b) => Number(!!a.date) - Number(!!b.date))
  return (
    <div className="stack">
      <button onClick={() => open('site')} className="secondary">
        <MapPin size={17} />
        Garden settings
      </button>
      <div className="search">
        <Search size={17} />
        <input placeholder="Find an item..." value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>
      <div className="list">
        {sorted.map((i) => {
          const def = catalog.find((t) => t.id === i.type)
          if (!def || !def.name.toLowerCase().includes(query.toLowerCase())) return null
          return (
            <button key={i.id} className="left" onClick={() => select(i.id)}>
              <Art item={def} />
              <span>
                <strong>{def.name}</strong>
                <small>
                  {i.date ? pretty(i.date) : i.w + ' × ' + i.d + ' ft'} · ({i.x}, {i.y})
                </small>
              </span>
              {i.type === 'bed' ? <Hammer size={16} /> : <ChevronRight size={16} />}
            </button>
          )
        })}
      </div>
      {!g.items.length && <p className="muted">Choose something to add from the garden tools.</p>}
    </div>
  )
}
function Guide(p: PanelProps) {
  const [plant, setPlant] = useState(p.guide),
    [search, setSearch] = useState('')
  if (plant)
    return (
      <div className="stack">
        <button className="text" onClick={() => setPlant(undefined)}>
          <ArrowLeft size={15} /> All plants
        </button>
        <div className="plant-title">
          <Art item={plant} />
          <div>
            <h2>{plant.name}</h2>
            <p className="muted">{plant.category}</p>
          </div>
        </div>
        <Facts {...p} plant={plant} />
        <button className="primary" onClick={() => p.choose(plant)}>
          <Plus size={17} />
          Place in garden
        </button>
      </div>
    )
  return (
    <div className="stack">
      <div className="search">
        <Search size={17} />
        <input placeholder="Find a plant..." value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>
      <div className="list">
        {p.plants
          .filter((t) => t.name.toLowerCase().includes(search.toLowerCase()))
          .map((t) => (
            <button key={t.id} className="left" onClick={() => setPlant(t)}>
              <Art item={t} />
              <span>
                <strong>{t.name}</strong>
                <small>
                  {t.category} · {t.sun}+ hours of sun · {t.spacing}″ apart
                </small>
              </span>
              <ChevronRight size={17} />
            </button>
          ))}
      </div>
      <button className="secondary" onClick={() => p.open('custom')}>
        <Plus size={16} />
        Add custom plant
      </button>
    </div>
  )
}
function Facts({ plant: p, g, weather }: PanelProps & { plant: Plant }) {
  return (
    <>
      <div className="facts">
        {[
          [p.sun + '+ hr', 'Daily sun'],
          [p.spacing + '″', 'Spacing'],
          [p.depth ? p.depth + '″' : 'Surface', 'Seed depth'],
          [p.days + ' days', p.category === 'Flowers' ? 'To bloom' : 'To harvest'],
        ].map(([v, k]) => (
          <div key={k}>
            <strong>{v}</strong>
            <small>{k}</small>
          </div>
        ))}
      </div>
      <div>
        <h3>{method(p)}</h3>
        <p>
          {p.indoor ? 'Start ' + p.indoor + ' weeks before transplanting. ' : ''}
          {p.tip}
        </p>
      </div>
      <div className="note">
        <strong>
          <CloudSun size={17} /> When to plant
        </strong>
        {plantingAdvice(g, p, weather)}
      </div>
    </>
  )
}
function Editor(p: PanelProps & { item: Item; definition: CatalogItem }) {
  const { g, item: i, definition: def, day, edit, choose, remove, open, select } = p
  const plant = isPlant(def) ? def : null
  const place = plant ? placement(g, i, plant, day) : null
  const [draft, setDraft] = useState(i)
  useEffect(() => setDraft(i), [i])
  const bed = i.type === 'bed'
  const numeric = (key: 'w' | 'd' | 'x' | 'y' | 'h', label: string, min: number, max: number) => (
    <label>
      {label}
      <input
        type="number"
        required
        min={min}
        max={max}
        value={Number.isNaN(draft[key]) ? '' : draft[key]}
        step="any"
        onChange={(e) => setDraft({ ...draft, [key]: e.target.valueAsNumber })}
      />
    </label>
  )
  return (
    <div className="stack">
      <div className="row">
        <button className="text" onClick={() => open('layers')}>
          <Layers size={16} />
          All items
        </button>
        <div className="row">
          {!plant && (
            <button
              title="Rotate 90 degrees"
              className="icon"
              onClick={() => edit({ ...i, w: i.d, d: i.w }, true)}
            >
              <RotateCw size={18} />
            </button>
          )}
          <button title="Place another" className="icon" onClick={() => choose(def)}>
            <Copy size={17} />
          </button>
          <button title="Remove item" className="icon danger" onClick={remove}>
            <Trash2 size={17} />
          </button>
        </div>
      </div>
      {plant && place && i.date && (
        <>
          <div className="plant-title">
            <Art item={plant} />
            <div>
              <h3>{stage(plant, i.date, day).name}</h3>
              <p className="muted">
                {plant.category === 'Flowers' ? 'Blooms' : 'Harvest'} around{' '}
                {pretty(daysToPick(plant, i.date), true)}
              </p>
            </div>
          </div>
          <div className="fields">
            <label>
              {plant.indoor ? 'Transplant' : 'Planting'} date
              <input
                type="date"
                value={i.date}
                onChange={(e) => {
                  if (e.target.value) edit({ ...i, date: e.target.value })
                }}
              />
            </label>
            <label>
              Sun hours
              <input
                type="number"
                step=".5"
                min={0}
                max={24}
                placeholder={'Est. ' + place.hours}
                value={i.shade ?? ''}
                onChange={(e) => {
                  if (e.target.validity.valid)
                    edit({ ...i, shade: e.target.value === '' ? undefined : +e.target.value })
                }}
              />
            </label>
          </div>
          <small>
            Sun is estimated for {pretty(day)} from latitude and solid obstacles. Enter observed hours to
            override.
          </small>
          {place.notices.map((s) => (
            <div className="warning" key={s}>
              {s}
            </div>
          ))}
          {place.bed && (
            <button onClick={() => select(place.bed!.id)} className="text">
              <Hammer size={16} />
              Edit {p.catalog.find((a) => a.id === place.bed!.type)?.name.toLowerCase()}
              <ArrowRight size={15} />
            </button>
          )}
          <Facts {...p} plant={plant} />
          <button onClick={() => open('chat')} className="secondary">
            <Sparkles size={17} />
            Ask about this plant
          </button>
        </>
      )}
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault()
          edit(draft)
          p.setNotice('Dimensions and position updated')
        }}
      >
        {i.source && (
          <small>
            {i.source === 'Traced' ? 'Hand-traced' : i.source + ' estimate'} · Check dimensions and height
            against your site.{' '}
            {i.shape ? 'Width and depth describe the east–west and north–south extents.' : ''}
          </small>
        )}
        {plant ? <h3>Position</h3> : <h3>Dimensions and position</h3>}
        <div className="fields">
          {!plant && (
            <>
              {numeric('w', 'Width (ft)', bed ? 1 : 0.2, g.width)}
              {numeric('d', 'Depth (ft)', bed ? 1 : 0.2, g.depth)}
            </>
          )}
          {numeric('x', 'Center east (ft)', 0, g.width)}
          {numeric('y', 'Center south (ft)', 0, g.depth)}
          {!plant &&
            i.h > 0 &&
            (bed ? (
              <>
                <label>
                  Height
                  <select
                    value={Math.round((draft.h * 12) / 5.5)}
                    onChange={(e) => setDraft({ ...draft, h: (+e.target.value * 5.5) / 12 })}
                  >
                    {[1, 2, 3, 4, 5].map((n) => (
                      <option key={n} value={n}>
                        {n * 5.5} inches
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Wood
                  <select
                    value={draft.material ?? 'Cedar'}
                    onChange={(e) => setDraft({ ...draft, material: e.target.value })}
                  >
                    <option>Cedar</option>
                    <option>Redwood</option>
                  </select>
                </label>
              </>
            ) : (
              numeric('h', 'Height (ft)', 0.1, 80)
            ))}
        </div>
        <button className="secondary" disabled={draft === i}>
          Apply changes
        </button>
      </form>
      {bed && (
        <>
          <p className="muted">
            {g.items.filter((a) => a.date && bedAt(g.items, a)?.id === i.id).length} plants in this bed.
            Moving it also moves the plants inside.
          </p>
          <button className="primary" disabled={draft !== i} onClick={() => open('cut')}>
            <Hammer size={18} />
            Generate cut sheet
          </button>
        </>
      )}
    </div>
  )
}
function Cut({ g, item }: { g: Garden; item: Item }) {
  const { parts, soil, height, screws } = cutList(item)
  const material = item.material ?? 'Cedar'
  const csv = [
    'Part,Material,Nominal stock,Quantity,Cut length (in)',
    ...parts.map((t) => [t.label, material, t.stock, t.qty, t.length].join(',')),
    'Exterior 3.5 inch screws,,, ' + screws + ',',
    'Soil (cubic feet),,,' + soil + ',',
  ].join('\n')
  return (
    <div className="stack">
      <div className="wood-plan">
        <div
          style={{
            aspectRatio: Math.max(1, Math.min(4, Math.max(item.w, item.d) / Math.min(item.w, item.d))),
          }}
        >
          <i />
          <i />
          <i />
          <i />
          {Math.max(item.w, item.d)} × {Math.min(item.w, item.d)} ft
        </div>
      </div>
      <div>
        <h3>
          {g.name} · {material} raised bed
        </h3>
        <p>
          {item.w} × {item.d} ft outside · {height}″ high · Open bottom
        </p>
      </div>
      <table>
        <thead>
          <tr>
            <th>Part</th>
            <th>Stock</th>
            <th>Qty</th>
            <th>Cut to</th>
          </tr>
        </thead>
        <tbody>
          {parts.map((t) => (
            <tr key={t.label}>
              <td>{t.label}</td>
              <td>{t.stock}</td>
              <td>{t.qty}</td>
              <td>{t.length}″</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        Allow {screws} exterior-rated 3½″ screws and about {soil} ft³ of soil with 1″ of headspace.
      </p>
      <p className="muted">
        Use actual 1½″ × 5½″ boards and 3½″ square posts. Fit short boards between the long boards. Fasten
        each end into a corner post with two screws. Check stock thickness and allow for saw kerf before
        cutting.
      </p>
      {(Math.max(item.w, item.d) > 6 || height > 16.5) && (
        <p className="warning">
          Long or tall sides may bow. Add intermediate bracing as needed. This list covers the perimeter and
          four corners only.
        </p>
      )}
      <div className="actions">
        <button className="secondary" onClick={() => download('planter-cuts.csv', csv, 'text/csv')}>
          <Download size={17} />
          CSV
        </button>
        <button className="primary" onClick={() => window.print()}>
          <Printer size={17} />
          Print / PDF
        </button>
      </div>
    </div>
  )
}
function WeatherIcon({ code }: { code?: number }) {
  const icon = code ?? -1
  if (icon < 0) return null
  const Icon =
    icon === 0
      ? Sun
      : icon <= 2
        ? CloudSun
        : icon < 50
          ? Cloud
          : (icon >= 71 && icon < 80) || icon === 85 || icon === 86
            ? CloudSnow
            : CloudRain
  return <Icon size={15} />
}
function Calendar({ g, plants, open, info, weather, weatherError }: PanelProps) {
  const groups = plants
    .flatMap((p) => {
      const crop = g.items.filter((i) => i.type === p.id)
      return [...new Set(crop.map((i) => i.date ?? plantingDate(p, g)))].map((date) => ({
        p,
        date,
        count: crop.filter((i) => i.date === date).length,
      }))
    })
    .sort((a, b) => a.date.localeCompare(b.date))
  return (
    <div className="stack">
      <div className="row">
        <h3>
          {g.name} · {g.year}
        </h3>
        <button className="text" onClick={() => open('site')}>
          <Pencil size={14} /> Last frost {pretty(g.frost)}
        </button>
      </div>
      {weather ? (
        <div className="note">
          <strong>
            <CloudSun size={18} />
            {g.site?.name} · Next 10 days
          </strong>
          <div className="forecast">
            {weather.time.map((d, i) => (
              <div key={d}>
                <small>{pretty(d)}</small>
                <WeatherIcon code={weather.weather_code?.[i]} />
                <b>{Math.round(weather.temperature_2m_max[i])}°</b>
                <small>{Math.round(weather.temperature_2m_min[i])}°</small>
              </div>
            ))}
          </div>
          <small>
            Highs and lows in °F from{' '}
            <a href="https://open-meteo.com/" rel="noreferrer" target="_blank">
              Open-Meteo
            </a>
            . Select a plant for weather guidance.
          </small>
        </div>
      ) : (
        <p className="muted">
          {weatherError || (g.site ? 'Fetching weather…' : 'Set a garden location to get weather guidance.')}
        </p>
      )}
      {groups.length ? (
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Plant</th>
                <th>Indoors</th>
                <th>Outdoors</th>
                <th>Harvest / bloom</th>
              </tr>
            </thead>
            <tbody>
              {groups.map(({ p, date, count }) => (
                <tr key={p.id + date}>
                  <td>
                    <button className="text" onClick={() => info(p)}>
                      {p.name} × {count}
                    </button>
                  </td>
                  <td>{p.indoor ? pretty(addDays(date, -7 * p.indoor)) : '—'}</td>
                  <td>{pretty(date)}</td>
                  <td>{pretty(daysToPick(p, date))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p>Add plants to your garden to build a calendar.</p>
      )}
      <p className="muted">
        Dates follow the outdoor planting dates in your garden. Indoor starts can fall in the previous year.
        Check local conditions and seed packets before planting.
      </p>
      <button className="secondary" onClick={() => open('guide')}>
        <BookOpen size={17} />
        Explore plant guides
      </button>
    </div>
  )
}
