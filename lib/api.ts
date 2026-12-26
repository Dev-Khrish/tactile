const PAIR_KEY = 'tactile-pair-token'
const STREAM_KEY = 'tactile-stream-token'

/**
 * Returns candidate base URLs for TACTILE server API requests.
 * In normal browser sessions, relative paths (`''`) are used.
 * Inside the Android Kiosk WebView (`appassets.androidplatform.net` or `file:`),
 * it checks any user-configured host in `localStorage` and falls back to `127.0.0.1:3000` (ADB reverse).
 */
export function getApiCandidates(): string[] {
  if (typeof window === 'undefined') return ['']
  if (window.location.hostname === 'appassets.androidplatform.net' || window.location.protocol === 'file:') {
    try {
      const saved = window.localStorage.getItem('tactile-server-url')?.trim().replace(/\/+$/, '')
      if (saved) return [saved, 'http://127.0.0.1:3000']
    } catch {}
    return ['http://127.0.0.1:3000']
  }
  return ['']
}

export function getApiBase(): string {
  return getApiCandidates()[0] ?? ''
}

export function getPairingToken(): string {
  if (typeof window === 'undefined') return ''
  try {
    return window.localStorage.getItem(PAIR_KEY)?.trim() || ''
  } catch {
    return ''
  }
}

export function setPairingToken(token: string) {
  if (typeof window === 'undefined') return
  try {
    const clean = token.trim()
    if (clean) window.localStorage.setItem(PAIR_KEY, clean)
    else window.localStorage.removeItem(PAIR_KEY)
  } catch {}
}

export function getStreamToken(): string {
  if (typeof window === 'undefined') return ''
  try {
    return window.localStorage.getItem(STREAM_KEY)?.trim() || ''
  } catch {
    return ''
  }
}

export function setStreamToken(token: string) {
  if (typeof window === 'undefined') return
  try {
    const clean = token.trim()
    if (clean) window.localStorage.setItem(STREAM_KEY, clean)
    else window.localStorage.removeItem(STREAM_KEY)
  } catch {}
}

export function clearAuthTokens() {
  setPairingToken('')
  setStreamToken('')
}

export function withAuthToken(url: string): string {
  if (!url) return url
  const tok = getStreamToken() || getPairingToken()
  if (!tok) return url
  const sep = url.includes('?') ? '&' : '?'
  return `${url}${sep}token=${encodeURIComponent(tok)}`
}

let fetchInterceptorInstalled = false

export function installApiAuthInterceptor() {
  if (typeof window === 'undefined' || fetchInterceptorInstalled) return
  fetchInterceptorInstalled = true
  const origFetch = window.fetch.bind(window)
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
    const isApi = /(?:^|\/)api\//.test(urlStr)
    const isPair = /(?:^|\/)api\/pair(?:$|\?)/.test(urlStr)
    if (!isApi || isPair) {
      return origFetch(input, init)
    }
    const headers = new Headers(init?.headers || (typeof input !== 'string' && !(input instanceof URL) ? input.headers : undefined))
    const tok = getPairingToken() || getStreamToken()
    if (tok && !headers.has('X-Tactile-Token')) {
      headers.set('X-Tactile-Token', tok)
    }
    const res = await origFetch(input, {
      ...init,
      headers,
      credentials: init?.credentials || 'include',
    })
    if (res.status === 401) {
      window.dispatchEvent(new Event('tactile:unauthorized'))
    }
    return res
  }
}

/**
 * Runs a polling callback at `intervalMs` while:
 * - skipping ticks if the previous call is still in-flight
 * - pausing while `document.hidden` is true
 * - firing once immediately on return from `document.hidden`
 */
export function startVisibilityAwarePoll(
  fn: () => Promise<unknown> | unknown,
  intervalMs: number,
  options: { immediate?: boolean } = {},
): () => void {
  const { immediate = true } = options
  let disposed = false
  let inFlight = false
  let timer: ReturnType<typeof setInterval> | null = null

  const run = async () => {
    if (disposed || inFlight) return
    if (typeof document !== 'undefined' && document.hidden) return
    inFlight = true
    try {
      await fn()
    } finally {
      inFlight = false
    }
  }

  const onVisibility = () => {
    if (!disposed && typeof document !== 'undefined' && !document.hidden) {
      void run()
    }
  }

  if (immediate) void run()
  timer = setInterval(() => void run(), intervalMs)
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisibility)
  }

  return () => {
    disposed = true
    if (timer) clearInterval(timer)
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }
}

