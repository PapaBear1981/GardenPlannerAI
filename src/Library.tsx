import { useState } from 'react'
import {
  PanelLeftClose,
  Search,
  SlidersHorizontal,
  Plus,
  X,
  Info,
  Check,
  Grid2x2,
  RectangleHorizontal,
  Fence,
  Footprints,
  LandPlot,
  Flower2,
  House,
  Waves,
  Mountain,
  Barrel,
  BrickWall,
} from 'lucide-react'
import type { CatalogItem, Plant } from './model'
import { categories, isPlant } from './model'

const symbols: Record<string, typeof Fence> = {
  bed: RectangleHorizontal,
  plot: LandPlot,
  pot: Flower2,
  fence: Fence,
  path: Footprints,
  gravel: BrickWall,
  trellis: Grid2x2,
  house: House,
  pond: Waves,
  rock: Mountain,
  barrel: Barrel,
}
export function Art({ item }: { item: CatalogItem }) {
  const n = isPlant(item) ? item.sprite : item.art
  if (n == null) {
    const Icon = symbols[item.id] ?? LandPlot
    return (
      <span className={'art symbol ' + item.id}>
        <Icon size={44} strokeWidth={1.45} />
      </span>
    )
  }
  const cols = isPlant(item) ? 4 : 3
  return (
    <span
      className="art"
      style={{
        backgroundImage: 'url(/' + (isPlant(item) ? 'harvest' : 'objects') + '.webp)',
        backgroundSize: cols * 100 + '%',
        backgroundPosition:
          ((n % cols) * 100) / (cols - 1) + '% ' + (Math.floor(n / cols) * 100) / (cols - 1) + '%',
      }}
    />
  )
}
type Props = {
  catalog: CatalogItem[]
  pending?: CatalogItem
  choose: (item: CatalogItem) => void
  collapse: () => void
  custom: () => void
  info: (p: Plant) => void
  dragRef: React.RefObject<CatalogItem | undefined>
}
export function Library({ catalog, pending, choose, collapse, custom, info, dragRef }: Props) {
  const [tab, setTab] = useState('Plants'),
    [search, setSearch] = useState(''),
    [filter, setFilter] = useState('All plants'),
    [filters, setFilters] = useState(false)
  const items = catalog.filter(
    (item) =>
      (isPlant(item)
        ? tab === 'Plants' && (filter === 'All plants' || item.category === filter)
        : tab === item.group) && item.name.toLowerCase().includes(search.trim().toLowerCase()),
  )
  return (
    <aside className="library">
      <div className="library-top">
        <div className="row">
          <h2>Add to garden</h2>
          <button className="icon" onClick={collapse} title="Collapse tools">
            <PanelLeftClose size={19} />
          </button>
        </div>
        <div className="tabs">
          {['Plants', 'Build', 'Decor'].map((t) => (
            <button
              key={t}
              className={tab === t ? 'active' : ''}
              onClick={() => {
                setTab(t)
                setSearch('')
                setFilters(false)
              }}
            >
              {t}
            </button>
          ))}
        </div>
        <div className="search-row">
          <div className="search">
            <Search size={18} />
            <input
              placeholder={
                'Search ' + (tab === 'Plants' ? 'plants' : tab === 'Build' ? 'structures' : 'decor') + '...'
              }
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {search && (
              <button onClick={() => setSearch('')} title="Clear search">
                <X size={16} />
              </button>
            )}
          </div>
          {tab === 'Plants' && (
            <button
              className={'filter icon ' + (filters || filter !== 'All plants' ? 'active' : '')}
              title="Filter plants"
              onClick={() => setFilters(!filters)}
            >
              <SlidersHorizontal size={18} />
            </button>
          )}
          {tab === 'Plants' && filters && (
            <div className="popover floating">
              {['All plants', ...categories].map((t) => (
                <button
                  key={t}
                  onClick={() => {
                    setFilter(t)
                    setFilters(false)
                  }}
                >
                  {t}
                  {filter === t && <Check size={15} />}
                </button>
              ))}
            </div>
          )}
        </div>
        {tab === 'Plants' && filter !== 'All plants' && (
          <button className="chip" onClick={() => setFilter('All plants')}>
            {filter}
            <X size={14} />
          </button>
        )}
      </div>
      <div className="shelf" key={tab + filter + search}>
        <div className="cards">
          {items.map((t) => (
            <div className={'card ' + (pending?.id === t.id ? 'selected' : '')} key={t.id}>
              <button
                className="pick"
                draggable
                onDragStart={(e) => {
                  dragRef.current = t
                  e.dataTransfer.setData('text/plain', t.id)
                }}
                onDragEnd={() => {
                  dragRef.current = undefined
                }}
                onClick={() => choose(t)}
                title={'Place ' + t.name}
              >
                <Art item={t} />
                <span>{t.name}</span>
              </button>
              {isPlant(t) && (
                <button className="info" title={t.name + ' growing guide'} onClick={() => info(t)}>
                  <Info size={15} />
                </button>
              )}
            </div>
          ))}
        </div>
        {!items.length && (
          <p className="muted">
            No matches here.{' '}
            {tab === 'Plants' ? 'Try a different name or add a custom plant.' : 'Try another search.'}
          </p>
        )}
      </div>
      {tab === 'Plants' && (
        <div className="library-foot">
          <button className="secondary" onClick={custom}>
            <Plus size={18} /> Add custom plant
          </button>
        </div>
      )}
    </aside>
  )
}
