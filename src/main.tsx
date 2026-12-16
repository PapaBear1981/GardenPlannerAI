import React, { useState, useEffect, useRef, useMemo } from 'react'
import { createRoot } from 'react-dom/client'
import type { User } from '@supabase/supabase-js'
import {
  CalendarDays,
  CloudCheck,
  CloudOff,
  FolderOpen,
  LayoutGrid,
  Settings,
  BookOpen,
  Plus,
  X,
  Check,
  RotateCw,
  Download,
} from 'lucide-react'
import '@fontsource-variable/dm-sans'
import './style.css'
import { Library } from './Library'
import { Timeline } from './Timeline'
import { World } from './World'
import { crops, fixtures, updateItem, uid } from './model'
import type { Garden, Workspace, Item, CatalogItem, Plant } from './model'
import {
  configure,
  db,
  errorText,
  loadWorkspace,
  saveWorkspace,
  download,
  defaultModels,
  request,
} from './client'
import type { AI } from './client'
import { changeYear, type Forecast } from './growing'
import { Account, Panels } from './Panels'
import type { Message } from './Panels'

function Logo() {
  return (
    <div className="logo">
      <img src="/leaf.svg" alt="" />
      GardenPlanner<span>AI</span>
    </div>
  )
}
function Root() {
  const [account, setAccount] = useState<{ user?: User; recovery?: boolean }>()
  const [data, setData] = useState<Awaited<ReturnType<typeof loadWorkspace>> & { owner?: string }>()
  const [error, setError] = useState('')
  useEffect(() => {
    let alive = true
    let stop: (() => void) | undefined
    configure()
      .then((client) => {
        if (!alive) return
        if (!client) {
          setAccount({})
          return
        }
        const { data } = client.auth.onAuthStateChange((event, session) => {
          const user = session?.user
          setAccount((prev) =>
            prev && prev.user?.id === user?.id && event !== 'PASSWORD_RECOVERY'
              ? prev
              : { user, recovery: event === 'PASSWORD_RECOVERY' },
          )
        })
        stop = () => data.subscription.unsubscribe()
      })
      .catch((e) => setError(errorText(e)))
    return () => {
      alive = false
      stop?.()
    }
  }, [])
  useEffect(() => {
    let alive = true
    setData(undefined)
    if (account && (!db || account.user) && !account.recovery) {
      loadWorkspace(account.user)
        .then((ws) => {
          if (alive) setData({ ...ws, owner: account.user?.id })
        })
        .catch((e) => {
          if (alive) setError(errorText(e))
        })
    }
    return () => {
      alive = false
    }
  }, [account])
  if (error)
    return (
      <main className="splash">
        <Logo />
        <p>{error}</p>
        <button className="primary" onClick={() => location.reload()}>
          Reload
        </button>
      </main>
    )
  if (account && db && (!account.user || account.recovery))
    return (
      <main className="splash">
        <Logo />
        <Account recovery={account.recovery} done={() => setAccount({ user: account.user })} />
      </main>
    )
  if (!data || !account || data.owner !== account.user?.id)
    return (
      <main className="splash">
        <Logo />
      </main>
    )
  return <Planner key={account.user?.id} initial={data.data} revision={data.revision} user={account.user} />
}
function Planner({ initial, revision, user }: { initial: Workspace; revision?: string; user?: User }) {
  const [ws, setWs] = useState(initial)
  const [past, setPast] = useState<Workspace[]>([]),
    [future, setFuture] = useState<Workspace[]>([])
  const [panel, setPanel] = useState(''),
    [pending, setPending] = useState<CatalogItem>(),
    [selected, setSelected] = useState<string>()
  const [guide, setGuide] = useState<Plant>(),
    [collapsed, setCollapsed] = useState(() => innerWidth <= 780)
  const [ai, setAI] = useState<AI>({ provider: 'OpenAI', model: defaultModels.OpenAI, key: '' })
  const [chats, setChats] = useState<Record<string, Message[]>>({})
  const [weather, setWeather] = useState<Forecast>(),
    [weatherError, setWeatherError] = useState('')
  const [notice, setNotice] = useState(''),
    [error, setError] = useState(''),
    [saving, setSaving] = useState(false)
  const [retry, setRetry] = useState(0)
  const dragRef = useRef<CatalogItem | undefined>(undefined)
  const g = ws.gardens.find((g) => g.id === ws.active)!
  const plants = useMemo(() => [...crops, ...ws.custom], [ws.custom])
  const catalog = useMemo(() => [...plants, ...fixtures], [plants])
  const [day, setDay] = useState(g.year + '-07-15')
  const item = g.items.find((i) => i.id === selected)
  const edited = useRef(false),
    version = useRef(revision),
    queue = useRef(Promise.resolve())
  useEffect(() => {
    if (!edited.current && ws === initial) return
    edited.current = true
    setSaving(true)
    setError('')
    let alive = true
    const data = ws
    // Serialize writes so a slower request cannot replace a newer edit.
    const save = () => {
      queue.current = queue.current.then(async () => {
        try {
          version.current = await saveWorkspace(data, user, version.current)
        } catch (e) {
          if (alive) setError(errorText(e))
        } finally {
          if (alive) setSaving(false)
        }
      })
    }
    if (!user) save()
    const timer = user ? setTimeout(save, 320) : undefined
    return () => {
      alive = false
      clearTimeout(timer)
    }
  }, [ws, user, retry])
  useEffect(() => {
    if (!saving && !error) return
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = true
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [saving, error])
  useEffect(() => {
    setDay((d) => changeYear(d, g.year))
  }, [g.year])
  useEffect(() => {
    let alive = true
    setWeather(undefined)
    setWeatherError('')
    if (g.site) {
      request<Forecast>('forecast', { lat: g.site.lat, lon: g.site.lon })
        .then((f) => {
          if (alive) setWeather(f)
        })
        .catch((e) => {
          if (alive) setWeatherError(errorText(e))
        })
    }
    return () => {
      alive = false
    }
  }, [g.site?.lat, g.site?.lon])
  useEffect(() => {
    if (!notice) return
    const t = setTimeout(() => setNotice(''), 2700)
    return () => clearTimeout(t)
  }, [notice])
  function open(name: string) {
    setPanel(name)
    setPending(undefined)
    if (innerWidth <= 780) setCollapsed(true)
    if (!['item', 'cut', 'chat', 'settings'].includes(name)) setSelected(undefined)
  }
  function select(id?: string) {
    setSelected(id)
    open(id ? 'item' : '')
  }
  function commit(next: Workspace) {
    setPast((p) => [...p.slice(-49), ws])
    setFuture([])
    setWs(next)
  }
  function change(garden: Garden) {
    commit({ ...ws, gardens: ws.gardens.map((g) => (g.id === garden.id ? garden : g)) })
  }
  function undo() {
    if (past.length) {
      setWs(past.at(-1)!)
      setPast(past.slice(0, -1))
      setFuture([ws, ...future])
      open('')
    }
  }
  function redo() {
    if (future.length) {
      setWs(future[0])
      setPast([...past, ws])
      setFuture(future.slice(1))
      open('')
    }
  }
  function choose(t: CatalogItem) {
    open('')
    setPending(pending?.id === t.id ? undefined : t)
  }
  function place(i: Item, repeat: boolean) {
    change({ ...g, items: [...g.items, i] })
    if (!repeat) {
      setPending(undefined)
      setNotice((catalog.find((t) => t.id === i.type)?.name ?? 'Item') + ' added')
    }
  }
  function remove() {
    if (!selected) return
    change({ ...g, items: g.items.filter((i) => i.id !== selected) })
    open('')
  }
  function info(p: Plant) {
    setGuide(p)
    open('guide')
  }
  useEffect(() => {
    const resize = () => setCollapsed(innerWidth <= 780)
    const size = matchMedia('(max-width:780px)')
    size.addEventListener('change', resize)
    return () => size.removeEventListener('change', resize)
  }, [])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        open('')
        return
      }
      if ((e.target as HTMLElement)?.matches('input,textarea,select')) return
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        e.shiftKey ? redo() : undo()
      }
      if (panel === 'item' && (e.key === 'Delete' || e.key === 'Backspace')) remove()
      if (e.key === 'v' && !e.ctrlKey && !e.metaKey) open('')
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  const nav = [
    ['', 'Planner', LayoutGrid],
    ['gardens', 'My gardens', FolderOpen],
    ['guide', 'Plant library', BookOpen],
    ['calendar', 'Calendar', CalendarDays],
  ] as const
  return (
    <main className="app">
      <header>
        <Logo />
        <nav>
          {nav.map(([name, label, Icon]) => (
            <button
              key={label}
              title={label}
              className={
                panel === name || (!name && !['calendar', 'guide', 'gardens'].includes(panel)) ? 'active' : ''
              }
              onClick={() => {
                if (name === 'guide') setGuide(undefined)
                open(name)
              }}
            >
              <Icon size={18} />
              <span>{label}</span>
            </button>
          ))}
        </nav>
        <div className="account">
          <span className="save-state" title={user ? 'Private cloud storage' : 'Saved on this device'}>
            {error ? <CloudOff size={19} /> : <CloudCheck size={19} />}{' '}
            {error ? 'Unsaved' : saving ? 'Saving…' : 'Saved'}
          </span>
          <i />
          <button className="icon" onClick={() => open('settings')} title="Settings">
            <Settings size={20} />
          </button>
          <button className="avatar" title="Account and AI settings" onClick={() => open('settings')}>
            {user?.email?.slice(0, 2).toUpperCase() ?? 'GP'}
          </button>
        </div>
      </header>
      <div className="body">
        {!collapsed && (
          <Library
            catalog={catalog}
            pending={pending}
            choose={choose}
            custom={() => open('custom')}
            collapse={() => setCollapsed(true)}
            info={info}
            dragRef={dragRef}
          />
        )}
        <div className="workspace">
          <World
            {...{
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
              change,
              place,
              catalog,
              dragRef,
            }}
            canUndo={!!past.length}
            canRedo={!!future.length}
            cancel={() => open('')}
          />
          {collapsed && (
            <button className="mobile-add" onClick={() => setCollapsed(false)}>
              <Plus /> Add
            </button>
          )}
          <Timeline key={g.id} garden={g} plants={plants} year={g.year} day={day} setDay={setDay} />
          {panel && (
            <Panels
              key={panel + g.id + (selected ?? '')}
              {...{
                panel,
                g,
                ws,
                commit,
                change,
                open,
                select,
                choose,
                info,
                guide,
                day,
                item,
                remove,
                catalog,
                plants,
                ai,
                setAI,
                user,
                weather,
                weatherError,
                setNotice,
                saving,
              }}
              edit={(i, rotate) => change(updateItem(g, i, rotate))}
              messages={chats[g.id] ?? []}
              setMessages={(m) => setChats((all) => ({ ...all, [g.id]: m }))}
              addPlant={(p) => {
                const added = { ...p, id: uid() }
                commit({ ...ws, custom: [...ws.custom, added] })
                info(added)
              }}
            />
          )}
          {notice && (
            <div className="toast">
              <Check size={16} />
              {notice}
              <button onClick={() => setNotice('')} title="Dismiss">
                <X size={15} />
              </button>
            </div>
          )}
          {error && (
            <div className="toast error">
              {error}
              <button onClick={() => setRetry(retry + 1)}>
                <RotateCw size={16} />
                Retry
              </button>
              <button onClick={() => download('gardens.json', JSON.stringify(ws), 'application/json')}>
                <Download size={16} />
                Export
              </button>
            </div>
          )}
        </div>
      </div>
    </main>
  )
}
createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <Root />
  </React.StrictMode>,
)
