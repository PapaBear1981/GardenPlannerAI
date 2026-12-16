import { useEffect, useState } from 'react'
import { Play, Pause, ChevronDown, CalendarDays } from 'lucide-react'
import { addDays, delta, pretty, type Garden, type Plant } from './model'

export function Timeline({
  garden,
  plants,
  year,
  day,
  setDay,
}: {
  garden: Garden
  plants: Plant[]
  year: number
  day: string
  setDay: (d: string) => void
}) {
  const [playing, setPlaying] = useState(false),
    [speed, setSpeed] = useState(1)
  const [scrubbed, setScrubbed] = useState(false)
  const crops = garden.items.filter((i) => i.date)
  const first = crops.map((i) => i.date!).sort()[0]
  const planted = crops.filter((i) => i.date! <= day)
  const ready = planted.filter(
    (i) => delta(day, i.date!) >= (plants.find((p) => p.id === i.type)?.days ?? Infinity),
  ).length
  function jump(date: string) {
    setPlaying(false)
    setScrubbed(true)
    setDay(date)
  }
  const start = year + '-01-01',
    end = year + '-12-31',
    total = delta(end, start),
    position = delta(day, start)
  useEffect(() => {
    if (!playing) return
    const t = setTimeout(() => {
      if (day === end) setPlaying(false)
      else setDay(addDays(day, Math.min(speed, total - position)))
    }, 110)
    return () => clearTimeout(t)
  }, [playing, speed, day, end, position, total, setDay])
  return (
    <section className="timeline">
      {playing && (
        <div className="progress-note" role="status">
          {crops.length
            ? planted.length -
              ready +
              ' growing · ' +
              ready +
              ' mature · ' +
              (crops.length - planted.length) +
              ' planned'
            : 'Add plants to see growth'}
        </div>
      )}
      <button
        className="play"
        title={playing ? 'Pause growth' : 'Simulate growth'}
        onClick={() => {
          if (!playing && (!scrubbed || day === end)) {
            setDay(first && first > start && first <= end ? addDays(first, -1) : start)
            setScrubbed(true)
          }
          setPlaying(!playing)
        }}
      >
        {playing ? <Pause fill="currentColor" size={18} /> : <Play fill="currentColor" size={17} />}
      </button>
      <div className="sim-date">
        <span>Growth simulator</span>
        <label>
          {pretty(day, true)}
          <CalendarDays size={15} />
          <input
            aria-label="Simulation date"
            type="date"
            value={day}
            min={start}
            max={end}
            onChange={(e) => {
              if (e.target.value >= start && e.target.value <= end) jump(e.target.value)
            }}
          />
        </label>
      </div>
      <div className="track">
        <div className="ticks">
          {Array.from({ length: 12 }, (_, i) => (
            <button
              key={i}
              onClick={() => jump(year + '-' + String(i + 1).padStart(2, '0') + '-01')}
              className={+day.slice(5, 7) === i + 1 ? 'active' : ''}
            >
              {'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')[i]}
            </button>
          ))}
        </div>
        <input
          type="range"
          aria-label="Growth timeline"
          min={0}
          max={total}
          value={position}
          onChange={(e) => {
            jump(addDays(start, +e.target.value))
          }}
          style={{
            background:
              'linear-gradient(to right, var(--accent) ' + (100 * position) / total + '%, #e4e9e3 0)',
          }}
        />
      </div>
      <label className="speed">
        {speed}×<ChevronDown size={15} />
        <select aria-label="Growth speed" value={speed} onChange={(e) => setSpeed(+e.target.value)}>
          {[1, 2, 4, 8].map((v) => (
            <option key={v} value={v}>
              {v}×
            </option>
          ))}
        </select>
      </label>
    </section>
  )
}
