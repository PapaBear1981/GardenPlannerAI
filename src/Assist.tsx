import { useEffect, useState, useRef } from 'react'
import { Send, Settings, Sparkles, Search, Plus } from 'lucide-react'
import { categories, crops, round } from './model'
import type { Plant } from './model'
import type { PanelProps, Message } from './Panels'
import { elevation, range, vertices } from './land'
import { localAnswer, sunlight } from './growing'
import { errorText, request } from './client'
import { Art } from './Library'

export function Chat({ g, day, plants, item, ai, open, messages, setMessages, weather }: PanelProps) {
  const [q, setQ] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('')
  const scroll = useRef<HTMLDivElement>(null)
  const selected = plants.find((p) => p.id === item?.type)
  const connected = !!ai.key
  useEffect(() => {
    const el = scroll.current!
    el.scrollTop = el.scrollHeight
  }, [messages, busy])
  async function send(input: string) {
    if (!input.trim() || busy) return
    const question = input.trim()
    setBusy(true)
    setError('')
    setQ('')
    const thread: Message[] = [...messages, { role: 'user', content: question }]
    setMessages(thread)
    try {
      let answer: string
      if (connected) {
        const layout = g.items.slice(0, 350).map((i) => ({
          type: plants.find((p) => p.id === i.type)?.name ?? i.type,
          x: i.x,
          y: i.y,
          width: round(i.w),
          depth: round(i.d),
          height: round(i.h),
          groundFt: g.map?.terrain ? round(elevation(g, i.x, i.y)) : undefined,
          endpoints: i.shape && i.type === 'fence' ? vertices(i).map((p) => p.map(round)) : undefined,
          planted: i.date,
          selected: i.id === item?.id || undefined,
          sunHours: i.date ? (i.shade ?? sunlight(g, i, day)) : undefined,
        }))
        const context = JSON.stringify({
          units: 'feet, degrees F, inches of rain',
          simulationDate: day,
          estimatedReliefFt: g.map?.terrain ? range(g.map.terrain) : undefined,
          width: g.width,
          depth: g.depth,
          hemisphere: (g.site?.lat ?? 40) < 0 ? 'south' : 'north',
          lastFrost: g.frost,
          layout,
          forecast: weather,
        })
        const recent = thread.slice(-13).map((m) => ({ ...m, content: m.content.slice(0, 12000) }))
        if (recent[0].role === 'assistant') recent.shift()
        const data = await request<{ answer: string }>('chat', { ai, context, messages: recent })
        answer = data.answer
      } else answer = localAnswer(question, g, plants, item, day, weather)
      setMessages([...thread, { role: 'assistant', content: answer }])
    } catch (e) {
      setError(errorText(e))
      setQ(question)
      setMessages(messages)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="chat">
      <div className="row">
        <small>{connected ? ai.provider + ' · ' + ai.model : 'Using built-in garden tips'}</small>
        <button className="text" onClick={() => open('settings')}>
          <Settings size={15} />
          {connected ? 'Settings' : 'Connect AI'}
        </button>
      </div>
      <div className="thread" ref={scroll}>
        <div className="bubble assistant">
          <Sparkles size={19} />
          <p>
            {selected
              ? 'Let’s look at your ' + selected.name.toLowerCase() + '.'
              : 'What would you like to grow in ' + g.name + '?'}{' '}
            {connected
              ? 'I can suggest changes using your layout, sunlight estimates and available forecast.'
              : 'I can check spacing, sun and planting dates. Connect your API key for AI chat.'}
          </p>
        </div>
        {!messages.length && (
          <div className="prompts">
            {[
              selected
                ? 'Is my ' + selected.name.toLowerCase() + ' in the right spot?'
                : 'How can I improve this layout?',
              'Where should I plant tomatoes?',
              'Which plants tolerate shade?',
            ].map((s) => (
              <button key={s} onClick={() => send(s)}>
                {s}
              </button>
            ))}
          </div>
        )}
        {messages.map((m, i) => (
          <div key={i} className={'bubble ' + m.role}>
            {m.role === 'assistant' && <Sparkles size={18} />}
            <p>{m.content}</p>
          </div>
        ))}
        {busy && <p className="muted">Reviewing your garden…</p>}
        {error && <p role="alert">{error}</p>}
      </div>
      {messages.length > 0 && !busy && (
        <button className="text" onClick={() => setMessages([])}>
          Clear chat
        </button>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault()
          send(q)
        }}
        className="compose"
      >
        <textarea
          placeholder="Ask about your garden…"
          aria-label="Ask about your garden"
          value={q}
          maxLength={3000}
          rows={2}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              send(q)
            }
          }}
          onChange={(e) => setQ(e.target.value)}
        />
        <button className="primary" disabled={busy || !q.trim()} title="Send">
          <Send size={17} />
        </button>
      </form>
      <small>
        {connected
          ? 'Your provider receives messages, up to 350 layout items and forecast data. Avoid including private details.'
          : 'Chat stays in this tab. Local tips use the plant catalog.'}
      </small>
    </div>
  )
}
type Result = { plant: Plant; sources: { url: string; title: string }[] }
export function Custom({ open, ai, addPlant, plants }: PanelProps) {
  const [draft, setDraft] = useState<Plant>({ ...crops[3], name: '', tip: '', indoor: 0, afterFrost: 0 })
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [sources, setSources] = useState<Result['sources']>([])
  async function lookup() {
    if (!ai.key) {
      open('settings')
      return
    }
    setError('')
    setBusy(true)
    setSources([])
    try {
      const data = await request<Result>('plant', { name: draft.name, ai })
      setDraft(data.plant)
      setSources(data.sources)
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
    }
  }
  const field = (key: keyof Plant, title: string, min: number, max: number, step = 1) => (
    <label>
      {title}
      <input
        type="number"
        min={min}
        max={max}
        step={step}
        required
        value={Number.isNaN(draft[key]) ? '' : draft[key]}
        onChange={(e) => setDraft({ ...draft, [key]: e.target.valueAsNumber })}
      />
    </label>
  )
  const duplicate = plants.some((p) => p.name.toLowerCase() === draft.name.trim().toLowerCase())
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault()
        if (!duplicate) addPlant({ ...draft, name: draft.name.trim() })
      }}
    >
      <label>
        Plant name
        <input
          value={draft.name}
          maxLength={70}
          required
          placeholder="e.g. Lemon cucumber"
          onChange={(e) => setDraft({ ...draft, name: e.target.value })}
        />
      </label>
      <button
        type="button"
        className="secondary"
        onClick={lookup}
        disabled={busy || (!!ai.key && draft.name.trim().length < 2)}
      >
        <Search size={17} />
        {busy ? 'Looking up plant…' : ai.key ? 'Research with ' + ai.provider : 'Connect AI for plant search'}
      </button>
      {error && <p role="alert">{error}</p>}
      {sources.length ? (
        <p className="note">
          Check AI estimates against the seed packet. Search results{' '}
          {sources.map((s) => (
            <a key={s.url} href={s.url} target="_blank" rel="noreferrer">
              {s.title}{' '}
            </a>
          ))}
        </p>
      ) : (
        <p className="muted">
          Enter your own values or use AI to fill them in. A lookup sends the name to GBIF, Wikipedia and your
          provider.
        </p>
      )}
      <div className="fields">
        <label>
          Category
          <select
            value={draft.category}
            onChange={(e) => setDraft({ ...draft, category: e.target.value as Plant['category'] })}
          >
            {categories.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label>
          Closest illustration
          <select value={draft.sprite} onChange={(e) => setDraft({ ...draft, sprite: +e.target.value })}>
            {crops.map((c) => (
              <option key={c.id} value={c.sprite}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        {field('spacing', 'Spacing (in)', 0.5, 120, 0.01)}
        {field('depth', 'Sowing depth (in)', 0, 12, 0.001)}
        {field('height', 'Mature height (ft)', 0.01, 80, 0.01)}
        {field('sun', 'Daily sun (hours)', 1, 20, 0.5)}
        {field('days', 'Days to maturity', 1, 2000)}
        {field('indoor', 'Weeks indoors', 0, 52)}
        {field('afterFrost', 'Weeks after frost', -30, 30)}
        <Art item={draft} />
      </div>
      <small>
        Use 0 weeks indoors for direct sowing and negative weeks before the last frost. The illustration is a
        visual stand-in.
      </small>
      <label>
        Growing notes
        <textarea
          rows={3}
          maxLength={800}
          value={draft.tip}
          onChange={(e) => setDraft({ ...draft, tip: e.target.value })}
        />
      </label>
      {duplicate && <p role="alert">This name is already in your library.</p>}
      <button className="primary" disabled={busy || duplicate || !draft.name.trim()}>
        <Plus size={17} />
        Save to plant library
      </button>
    </form>
  )
}
