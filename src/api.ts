const operation = {
  config: 'Account settings',
  geocode: 'Address search',
  survey: 'Site mapping',
  aerial: 'Aerial imagery',
  climate: 'Frost history',
  forecast: 'Weather forecast',
  plant: 'Plant research',
  layout: 'AI image analysis',
  chat: 'AI chat',
}
export type Service = keyof typeof operation
const lookups = new Set<Service>(['config', 'geocode', 'survey', 'aerial', 'climate', 'forecast'])
const timeouts: Partial<Record<Service, number>> = {
  config: 15000,
  geocode: 17000,
  survey: 20000,
  aerial: 15000,
  climate: 26000,
  forecast: 16000,
}

export class ApiError extends Error {
  kind: 'session' | 'temporary' | 'error'
  constructor(message: string, kind: ApiError['kind'] = 'error') {
    super(message)
    this.kind = kind
  }
}

function sessionError(name: string, status: number) {
  const detail = status >= 400 ? ' (HTTP ' + status + ')' : ''
  return new ApiError(
    name +
      ' needs a new connection' +
      detail +
      '. Reopen the app in another tab, sign in if prompted, then retry here.',
    'session',
  )
}
function rateLimit(name: string, header: string | null) {
  const seconds = header && /^\d+$/.test(header) ? Math.max(1, Number(header)) : 60
  return new ApiError(name + ' reached its request limit (HTTP 429). Try again in ' + seconds + ' seconds.')
}

// A preview gateway can reply with a sign-in page or a text error in place
// of an API response. Never show its response body, URLs or request payload.
async function read(path: Service, init: RequestInit, timeout: number) {
  const name = operation[path]
  const signal = AbortSignal.timeout(timeout)
  try {
    const response = await fetch('/api/' + path, {
      ...init,
      credentials: 'same-origin',
      mode: 'same-origin',
      cache: 'no-store',
      redirect: 'manual',
      signal,
    })
    const { status } = response
    if (response.type === 'opaqueredirect') throw sessionError(name, status)
    if (status === 429) throw rateLimit(name, response.headers.get('retry-after'))
    const isJson = response.headers.get('content-type')?.includes('application/json')
    const data = isJson ? await response.json().catch(() => null) : null
    if (response.ok && data && typeof data === 'object') {
      if (path === 'geocode' && !Array.isArray(data.matches))
        throw new ApiError('Address search returned an incomplete result. Please retry.', 'temporary')
      return data
    }
    if (!response.ok && typeof data?.error === 'string' && data.error.trim())
      throw new ApiError(
        data.error,
        path === 'geocode' && [502, 503, 504].includes(status) ? 'temporary' : 'error',
      )
    if (status === 401 || status === 403) throw sessionError(name, status)
    if (status === 413)
      throw new ApiError(name + ' could not send that much data (HTTP 413). Try a smaller selection.')
    if (status === 404 || status === 405)
      throw new ApiError(
        name +
          ' is missing from this version of the app (HTTP ' +
          status +
          '). Refresh to load the latest version.',
      )
    if (response.ok && response.headers.get('content-type')?.includes('text/html'))
      throw sessionError(name, status)
    if (response.ok) throw new ApiError(name + ' returned an incomplete result. Please retry.', 'temporary')
    if ([408, 500, 502, 503, 504].includes(status)) {
      const reason = status === 408 || status === 504 ? ' timed out' : ' could not reach the server'
      throw new ApiError(name + reason + ' (HTTP ' + status + '). Please retry.', 'temporary')
    }
    throw new ApiError(
      name + ' received an unexpected response (HTTP ' + status + '). Refresh and try again.',
    )
  } catch (e) {
    if (e instanceof ApiError) throw e
    if (signal.aborted) throw new ApiError(name + ' timed out. Please retry.', 'temporary')
    throw new ApiError(name + ' lost its connection. Check your network and retry.', 'temporary')
  }
}

// A fresh GET can bring a sleeping preview back online without resubmitting
// the address while it starts. Coalesce simultaneous aerial and terrain checks.
let connecting: Promise<void> | undefined
async function reconnect() {
  if (!connecting)
    connecting = (async () => {
      await new Promise((resolve) => setTimeout(resolve, 600))
      try {
        const response = await fetch('/healthz', {
          cache: 'no-store',
          redirect: 'manual',
          signal: AbortSignal.timeout(12000),
        })
        if (response.type === 'opaqueredirect' || [401, 403].includes(response.status))
          throw sessionError('GardenPlanner', response.status)
        if (response.status === 429) throw rateLimit('GardenPlanner', response.headers.get('retry-after'))
      } catch (e) {
        if (e instanceof ApiError) throw e
        // The original lookup can still work if the health check was interrupted.
      }
    })().finally(() => {
      connecting = undefined
    })
  return connecting
}

export async function api<T>(path: Service, body?: object, token?: string): Promise<T> {
  const init: RequestInit = {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      Accept: 'application/json',
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  }
  const timeout = timeouts[path] ?? 80000
  try {
    return await read(path, init, timeout)
  } catch (e) {
    // Never repeat a paid AI call, an access denial or a rate-limited request.
    if (!lookups.has(path) || !(e instanceof ApiError) || e.kind !== 'temporary') throw e
    await reconnect()
    return await read(path, init, timeout)
  }
}
