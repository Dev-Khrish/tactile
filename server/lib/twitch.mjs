import fs from 'node:fs'
import path from 'node:path'
import { getTwitchChannelInfo } from './feeds.mjs'

const STORE_PATH = path.resolve('server/data/twitch.json')
const SCOPES = 'user:write:chat chat:read chat:edit clips:edit channel:manage:broadcast moderator:manage:chat_settings'
const DEVICE_URL = 'https://id.twitch.tv/oauth2/device'
const TOKEN_URL = 'https://id.twitch.tv/oauth2/token'
const REVOKE_URL = 'https://id.twitch.tv/oauth2/revoke'
const HELIX = 'https://api.twitch.tv/helix'

const emoteCache = new Map()

function readStore() {
  try {
    if (fs.existsSync(STORE_PATH)) {
      return JSON.parse(fs.readFileSync(STORE_PATH, 'utf8'))
    }
  } catch {}
  return {}
}

function writeStore(patch) {
  fs.mkdirSync(path.dirname(STORE_PATH), { recursive: true })
  const next = { ...readStore(), ...patch }
  fs.writeFileSync(STORE_PATH, JSON.stringify(next, null, 2), 'utf8')
  return next
}

function clearAuthTokens() {
  const cur = readStore()
  delete cur.accessToken
  delete cur.refreshToken
  delete cur.expiresAt
  delete cur.login
  delete cur.userId
  fs.mkdirSync(path.dirname(STORE_PATH), { recursive: true })
  fs.writeFileSync(STORE_PATH, JSON.stringify(cur, null, 2), 'utf8')
}

export function getTwitchAuthStatus() {
  const s = readStore()
  const clientId = String(process.env.TWITCH_CLIENT_ID || s.clientId || '').trim()
  return {
    configured: Boolean(clientId),
    clientId,
    connected: Boolean(s.accessToken),
    login: String(s.login || ''),
    userId: String(s.userId || ''),
  }
}

export function saveTwitchConfig({ clientId, oauthToken }) {
  const patch = {}
  if (typeof clientId === 'string') patch.clientId = clientId.trim()
  if (typeof oauthToken === 'string') {
    const clean = oauthToken.replace(/^oauth:/i, '').trim()
    if (clean) patch.accessToken = clean
  }
  writeStore(patch)
  return getTwitchAuthStatus()
}

async function fetchMe(clientId, token) {
  try {
    const res = await fetch(`${HELIX}/users`, {
      headers: { 'Client-Id': clientId, Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(5000),
    })
    const data = await res.json().catch(() => null)
    const u = data?.data?.[0]
    return u ? { id: String(u.id), login: String(u.login).toLowerCase() } : null
  } catch {
    return null
  }
}

export async function startTwitchDeviceLogin(overrideClientId = '') {
  const s = readStore()
  const clientId = String(overrideClientId || process.env.TWITCH_CLIENT_ID || s.clientId || '').trim()
  if (!clientId) return { ok: false, error: 'Paste your Twitch Client ID first (Public App).' }
  writeStore({ clientId })
  try {
    const res = await fetch(DEVICE_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: clientId, scopes: SCOPES }),
      signal: AbortSignal.timeout(6000),
    })
    const data = await res.json().catch(() => null)
    if (!res.ok || !data?.device_code) {
      return { ok: false, error: data?.message || 'Twitch device login failed — check your Client ID (must be Public).' }
    }
    const rawUri = String(data.verification_uri || data.verification_url || 'https://www.twitch.tv/activate')
    let verificationUri = 'https://www.twitch.tv/activate'
    try {
      const u = new URL(rawUri)
      if (u.protocol === 'https:') verificationUri = u.href
    } catch {}
    return {
      ok: true,
      deviceCode: String(data.device_code),
      userCode: String(data.user_code || ''),
      verificationUri,
      interval: Number(data.interval || 5),
      expiresIn: Number(data.expires_in || 1800),
    }
  } catch {
    return { ok: false, error: 'Network error reaching Twitch' }
  }
}

export async function pollTwitchDeviceToken(deviceCode) {
  const s = readStore()
  const clientId = String(process.env.TWITCH_CLIENT_ID || s.clientId || '').trim()
  if (!clientId || !deviceCode) return { ok: false, error: 'Missing clientId or deviceCode' }
  try {
    const res = await fetch(TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: clientId,
        scopes: SCOPES,
        device_code: String(deviceCode),
        grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
      }),
      signal: AbortSignal.timeout(6000),
    })
    const data = await res.json().catch(() => null)
    if (res.ok && data?.access_token) {
      const expiresAt = data.expires_in ? Date.now() + Number(data.expires_in) * 1000 : 0
      const me = await fetchMe(clientId, data.access_token)
      writeStore({
        accessToken: data.access_token,
        refreshToken: data.refresh_token || '',
        expiresAt,
        login: me?.login || '',
        userId: me?.id || '',
      })
      return { ok: true, connected: true, login: me?.login || '', userId: me?.id || '' }
    }
    const msg = String(data?.message || data?.error || '').toLowerCase()
    if (msg.includes('authorization_pending') || msg.includes('pending')) return { ok: false, pending: true }
    if (msg.includes('slow_down')) return { ok: false, pending: true, slowDown: true }
    if (msg.includes('expired')) return { ok: false, error: 'expired' }
    return { ok: false, error: data?.message || 'denied' }
  } catch {
    return { ok: false, error: 'network' }
  }
}

async function refreshTwitchToken() {
  const s = readStore()
  const clientId = String(process.env.TWITCH_CLIENT_ID || s.clientId || '').trim()
  if (!clientId || !s.refreshToken) return false
  try {
    const res = await fetch(TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: clientId,
        grant_type: 'refresh_token',
        refresh_token: s.refreshToken,
      }),
      signal: AbortSignal.timeout(6000),
    })
    const data = await res.json().catch(() => null)
    if (res.ok && data?.access_token) {
      writeStore({
        accessToken: data.access_token,
        refreshToken: data.refresh_token || s.refreshToken,
        expiresAt: data.expires_in ? Date.now() + Number(data.expires_in) * 1000 : 0,
      })
      return true
    }
    if (res.status === 401 || (res.status === 400 && /invalid refresh/i.test(String(data?.message || '')))) {
      clearAuthTokens()
    }
    return false
  } catch {
    return false
  }
}

export async function logoutTwitch() {
  const s = readStore()
  const clientId = String(process.env.TWITCH_CLIENT_ID || s.clientId || '').trim()
  if (clientId && s.accessToken) {
    try {
      await fetch(REVOKE_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ client_id: clientId, token: s.accessToken }),
        signal: AbortSignal.timeout(4000),
      })
    } catch {}
  }
  clearAuthTokens()
  return { ok: true, ...getTwitchAuthStatus() }
}

async function twitchHelix(method, apiPath, body) {
  let s = readStore()
  const clientId = String(process.env.TWITCH_CLIENT_ID || s.clientId || '').trim()
  if (!clientId || !s.accessToken) return { ok: false, status: 401, error: 'not_connected' }

  const call = (token) =>
    fetch(`${HELIX}${apiPath}`, {
      method,
      headers: {
        'Client-Id': clientId,
        Authorization: `Bearer ${token}`,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(6000),
    })

  let res = await call(s.accessToken)
  if (res.status === 401 && (await refreshTwitchToken())) {
    s = readStore()
    res = await call(s.accessToken)
  }
  const data = await res.json().catch(() => null)
  return { ok: res.ok, status: res.status, data }
}

export async function sendTwitchChatMessage({ channel, message }) {
  const s = readStore()
  const msg = String(message || '').trim().slice(0, 500)
  if (!msg) return { ok: false, error: 'Empty message' }
  if (!s.accessToken || !s.userId) return { ok: false, error: 'not_connected' }

  const cleanChannel = String(channel || s.login || '').replace(/^#/, '').trim().toLowerCase()
  let broadcasterId = s.userId
  if (cleanChannel && cleanChannel !== s.login) {
    const u = await twitchHelix('GET', `/users?login=${encodeURIComponent(cleanChannel)}`)
    const target = u.data?.data?.[0]
    if (target?.id) broadcasterId = String(target.id)
  }

  const r = await twitchHelix('POST', '/chat/messages', {
    broadcaster_id: broadcasterId,
    sender_id: s.userId,
    message: msg,
  })
  if (!r.ok) {
    return { ok: false, error: r.data?.message || `Twitch error (${r.status})` }
  }
  const sent = r.data?.data?.[0]
  if (sent && sent.is_sent === false) {
    return { ok: false, error: sent.drop_reason?.message || 'Message blocked by AutoMod/channel rules' }
  }
  return { ok: true, login: s.login }
}

function formatUptime(startedAt) {
  if (!startedAt) return ''
  const diff = Math.max(0, Math.floor((Date.now() - Date.parse(startedAt)) / 1000))
  const h = Math.floor(diff / 3600)
  const m = Math.floor((diff % 3600) / 60)
  return h > 0 ? `${h}h ${m}m` : `${m}m`
}

export async function getTwitchLiveStatus(channel = '') {
  const ch = String(channel || '').replace(/^#/, '').trim().toLowerCase()
  if (!ch) return { ok: false, live: false, viewers: 0 }

  const s = readStore()
  const clientId = String(process.env.TWITCH_CLIENT_ID || s.clientId || '').trim()
  if (clientId && s.accessToken) {
    try {
      const [uRes, stRes] = await Promise.all([
        twitchHelix('GET', `/users?login=${encodeURIComponent(ch)}`),
        twitchHelix('GET', `/streams?user_login=${encodeURIComponent(ch)}`),
      ])
      const user = uRes.data?.data?.[0]
      const stream = stRes.data?.data?.[0]
      if (user?.id) {
        const [chRes, flRes] = await Promise.all([
          twitchHelix('GET', `/channels?broadcaster_id=${encodeURIComponent(user.id)}`),
          twitchHelix('GET', `/channels/followers?broadcaster_id=${encodeURIComponent(user.id)}&first=1`),
        ])
        const info = chRes.data?.data?.[0]
        return {
          ok: true,
          channel: ch,
          live: Boolean(stream),
          viewers: Number(stream?.viewer_count || 0),
          followers: Number(flRes.data?.total || 0),
          uptime: stream?.started_at ? formatUptime(stream.started_at) : '',
          game: String(stream?.game_name || info?.game_name || ''),
          title: String(stream?.title || info?.title || ''),
        }
      }
    } catch {}
  }

  return getTwitchChannelInfo(ch)
}

export async function getChannelEmoteMap(channel = '') {
  const ch = String(channel || '').replace(/^#/, '').trim().toLowerCase()
  const key = ch || '_global'
  const cached = emoteCache.get(key)
  if (cached && Date.now() - cached.ts < 10 * 60_000) return cached.map

  const map = {}
  const tasks = [
    fetch('https://7tv.io/v3/emote-sets/global', { signal: AbortSignal.timeout(4000) })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        for (const e of d?.emotes || []) {
          if (e?.name && e?.id) map[e.name] = `https://cdn.7tv.app/emote/${e.id}/1x.webp`
        }
      })
      .catch(() => {}),
    fetch('https://api.betterttv.net/3/cached/emotes/global', { signal: AbortSignal.timeout(4000) })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        for (const e of Array.isArray(d) ? d : []) {
          if (e?.code && e?.id) map[e.code] = `https://cdn.betterttv.net/emote/${e.id}/1x`
        }
      })
      .catch(() => {}),
    fetch('https://api.frankerfacez.com/v1/set/global', { signal: AbortSignal.timeout(4000) })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        for (const set of Object.values(d?.sets || {})) {
          for (const e of set?.emoticons || []) {
            const url = e?.urls?.['1'] || e?.urls?.['2']
            if (e?.name && url) map[e.name] = url.startsWith('//') ? `https:${url}` : url
          }
        }
      })
      .catch(() => {}),
  ]

  if (ch) {
    tasks.push(
      fetch(`https://api.frankerfacez.com/v1/room/${encodeURIComponent(ch)}`, { signal: AbortSignal.timeout(4000) })
        .then((r) => (r.ok ? r.json() : null))
        .then(async (d) => {
          for (const set of Object.values(d?.sets || {})) {
            for (const e of set?.emoticons || []) {
              const url = e?.urls?.['1'] || e?.urls?.['2']
              if (e?.name && url) map[e.name] = url.startsWith('//') ? `https:${url}` : url
            }
          }
          const uid = d?.room?.twitch_id
          if (uid) {
            await Promise.all([
              fetch(`https://7tv.io/v3/users/twitch/${uid}`, { signal: AbortSignal.timeout(4000) })
                .then((r) => (r.ok ? r.json() : null))
                .then((u) => {
                  for (const e of u?.emote_set?.emotes || []) {
                    if (e?.name && e?.id) map[e.name] = `https://cdn.7tv.app/emote/${e.id}/1x.webp`
                  }
                })
                .catch(() => {}),
              fetch(`https://api.betterttv.net/3/cached/users/twitch/${uid}`, { signal: AbortSignal.timeout(4000) })
                .then((r) => (r.ok ? r.json() : null))
                .then((u) => {
                  for (const e of [...(u?.channelEmotes || []), ...(u?.sharedEmotes || [])]) {
                    if (e?.code && e?.id) map[e.code] = `https://cdn.betterttv.net/emote/${e.id}/1x`
                  }
                })
                .catch(() => {}),
            ])
          }
        })
        .catch(() => {}),
    )
  }

  await Promise.all(tasks)
  emoteCache.set(key, { ts: Date.now(), map })
  return map
}
