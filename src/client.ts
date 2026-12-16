import type { SupabaseClient, User } from '@supabase/supabase-js'
import type { Workspace } from './model'
import { initial } from './model'

export let db: SupabaseClient | undefined
let config: Promise<SupabaseClient | undefined> | undefined
export function configure() {
  return (config ??= loadConfig())
}
async function loadConfig(): Promise<SupabaseClient | undefined> {
  const res = await fetch('/api/config')
  if (!res.ok) throw Error('Could not load account settings. Refresh to try again.')
  const { url, key } = await res.json()
  if (url && key) {
    const { createClient } = await import('@supabase/supabase-js')
    db = createClient(url, key)
    return db
  }
}
const storageKey = 'gardenPlanner.v1'
export async function loadWorkspace(user?: User): Promise<{ data: Workspace; revision?: string }> {
  if (!user || !db) {
    const local = localStorage.getItem(storageKey)
    return { data: local ? JSON.parse(local) : initial() }
  }
  const { data, error } = await db
    .from('garden_workspaces')
    .select('data,revision')
    .eq('owner_id', user.id)
    .maybeSingle()
  if (error) throw Error('Could not load gardens. Check the database migration and your connection.')
  return data ?? { data: initial() }
}
export async function saveWorkspace(data: Workspace, user?: User, revision?: string) {
  if (!user || !db) {
    const gardens = data.gardens.map((g) => ({
      ...g,
      site:
        g.site?.name === 'Portland, OR' && g.site.lat === 45.52 && g.site.lon === -122.68
          ? g.site
          : undefined,
    }))
    localStorage.setItem(storageKey, JSON.stringify({ ...data, gardens }))
    return
  }
  const row = { data, owner_id: user.id, revision: crypto.randomUUID() }
  const table = db.from('garden_workspaces')
  const result = await (
    revision ? table.update(row).eq('owner_id', user.id).eq('revision', revision) : table.insert(row)
  )
    .select('revision')
    .maybeSingle()
  if (result.error?.code === '23505' || (!result.error && !result.data))
    throw Error('Another tab saved changes. Export this copy before reloading.')
  if (result.error) throw Error('Cloud save failed. Check your connection and try again.')
  return row.revision
}
export type AI = { provider: 'OpenAI' | 'Anthropic' | 'OpenRouter'; model: string; key: string }
export const defaultModels = {
  OpenAI: 'gpt-4.1-mini',
  Anthropic: 'claude-sonnet-4-6',
  OpenRouter: 'openai/gpt-4.1-mini',
}
export async function request<T>(path: string, body: object): Promise<T> {
  const token = db ? (await db.auth.getSession()).data.session?.access_token : undefined
  const res = await fetch('/api/' + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: JSON.stringify(body),
  })
  const data = await res.json().catch(() => null)
  if (!res.ok || !data) throw Error(data?.error || 'The service is unavailable. Please try again later.')
  return data
}
export const errorText = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong. Try again.')
export function download(name: string, content: string, type = 'text/plain') {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}
