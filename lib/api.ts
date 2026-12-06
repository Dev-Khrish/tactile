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
