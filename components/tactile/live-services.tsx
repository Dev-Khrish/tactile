'use client'

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { getApiCandidates, startVisibilityAwarePoll, withAuthToken } from '@/lib/api'
import { useDevice, type CountdownState, type DeckSyncState } from './store'
import { pushDeckNotification } from './top-bar'
import { loadDeckConfig, type DeckConfig } from './widgets/deck/deck-config'

export type TwitchMsg = {
  id: string | number
  user: string
  color: string
  text: string
  emotes?: string
  mod?: boolean
  sub?: boolean
  self?: boolean
}

const COLORS = ['#46d4bb', '#9146ff', '#4b86ff', '#ff594f', '#f2b53a', '#e86cc8', '#3fd07a', '#64d2ff']
const colorFor = (name: string) => {
  let h = 0
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) | 0
  return COLORS[Math.abs(h) % COLORS.length]
}

function parseTags(raw: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const part of raw.split(';')) {
    const eq = part.indexOf('=')
    if (eq > 0) out[part.slice(0, eq)] = part.slice(eq + 1)
  }
  return out
}

export function parseIrcPrivmsg(line: string, id: string | number, selfLogin: string): TwitchMsg | null {
  const idx = line.indexOf(' PRIVMSG #')
  if (idx === -1) return null
  const tagPart = line.startsWith('@') ? line.slice(1, line.indexOf(' ')) : ''
  const tags = parseTags(tagPart)
  const afterPrivmsg = line.slice(idx + ' PRIVMSG #'.length)
  const spaceIdx = afterPrivmsg.indexOf(' ')
  if (spaceIdx === -1) return null
  const rawText = afterPrivmsg.slice(spaceIdx + 1)
  const text = rawText.startsWith(':') ? rawText.slice(1) : rawText
  const user = tags['display-name'] || line.slice(line.indexOf(' :') + 2, line.indexOf('!')) || 'chatter'
  const color = tags.color || COLORS[user.length % COLORS.length]
  const badges = tags.badges || ''
  return {
    id,
    user,
    color,
    text,
    emotes: tags.emotes,
    mod: tags.mod === '1' || badges.includes('broadcaster/') || badges.includes('moderator/'),
    sub: tags.subscriber === '1' || badges.includes('subscriber/'),
    self: Boolean(selfLogin && user.toLowerCase() === selfLogin.toLowerCase()),
  }
}

export function playCountdownChime() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    if (!AudioCtx) return
    const ctx = new AudioCtx()
    ;[523.25, 659.25, 783.99].forEach((freq, idx) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.value = freq
      const start = ctx.currentTime + idx * 0.14
      gain.gain.setValueAtTime(0.001, start)
      gain.gain.exponentialRampToValueAtTime(0.1, start + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.45)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(start)
      osc.stop(start + 0.5)
    })
    setTimeout(() => void ctx.close(), 1200)
  } catch {}
}

const DEFAULT_CD: CountdownState = {
  title: 'Countdown',
  mode: 'duration',
  durationSec: 300,
  left: 300,
  running: false,
  endAt: null,
  targetDateStr: '',
  muted: false,
}

const MAX_TWITCH_MESSAGES = 150
const FOCUS_DURATION_SEC = 25 * 60

type LiveServicesValue = {
  twitch: {
    messages: TwitchMsg[]
    ircHealth: 'connected' | 'connecting' | 'disconnected'
    latencyMs: number | null
    authLogin: string
    setAuthLogin: (login: string) => void
    appendMessages: (batch: TwitchMsg[]) => void
    clearMessages: () => void
  }
  focus: {
    running: boolean
    seconds: number
    toggle: () => void
    reset: () => void
  }
  setDeckEditing: (editing: boolean) => void
  countdownFinishedSeq: number
}

const LiveServicesContext = createContext<LiveServicesValue | null>(null)

export function LiveServicesProvider({ children, enabled }: { children: ReactNode; enabled: boolean }) {
  const d = useDevice()

  // ── 1. Always-mounted Countdown Completion & Chime Watcher ─────────────────
  const firedCountdownKeyRef = useRef<string>('')
  const [countdownFinishedSeq, setCountdownFinishedSeq] = useState(0)

  useEffect(() => {
    const cd = d.countdown ?? DEFAULT_CD
    if (!cd.running) return

    const check = () => {
      const target =
        cd.mode === 'date' && cd.targetDateStr
          ? new Date(cd.targetDateStr).getTime()
          : cd.endAt
      if (!target || Number.isNaN(target)) return
      const rem = Math.max(0, Math.ceil((target - Date.now()) / 1000))
      if (rem === 0) {
        const cdKey = `${cd.mode}:${target}:${cd.title}`
        if (firedCountdownKeyRef.current === cdKey) return
        firedCountdownKeyRef.current = cdKey
        d.set({ countdown: { ...cd, running: false, endAt: null, left: 0 } })
        setCountdownFinishedSeq((n) => n + 1)
        pushDeckNotification({
          title: `${cd.title || 'Countdown'} finished`,
          body: 'Timer completed',
          tone: 'success',
          mode: 'process',
        })
        if (!cd.muted) playCountdownChime()
      }
    }

    check()
    const id = window.setInterval(check, 500)
    const onVis = () => {
      if (!document.hidden) check()
    }
    document.addEventListener('visibilitychange', onVis)
    return () => {
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', onVis)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d.countdown?.running, d.countdown?.mode, d.countdown?.endAt, d.countdown?.targetDateStr, d.countdown?.muted, d.countdown?.title])

  // ── 2. Always-mounted Twitch Chat Connection (active only if 'chat' is on some page) ──
  const hasChatWidget = useMemo(
    () => (d.pages ?? []).some((p) => Array.isArray(p.slots) && p.slots.includes('chat')),
    [d.pages],
  )
  const channel = (d.twitchChannel || '').replace(/^#/, '').trim().toLowerCase()
  const nextMsgId = useRef(1)
  const pingSentAt = useRef(0)
  const recentKeysRef = useRef<Map<string, number>>(new Map())

  const [messages, setMessages] = useState<TwitchMsg[]>([])
  const [ircHealth, setIrcHealth] = useState<'connected' | 'connecting' | 'disconnected'>('disconnected')
  const [latencyMs, setLatencyMs] = useState<number | null>(null)
  const [authLogin, setAuthLogin] = useState('')
  const authLoginRef = useRef('')
  authLoginRef.current = authLogin

  const appendMessages = useCallback((batch: TwitchMsg[]) => {
    if (batch.length === 0) return
    const now = Date.now()
    for (const [k, ts] of recentKeysRef.current) {
      if (now - ts > 5000) recentKeysRef.current.delete(k)
    }
    setMessages((prev) => {
      const seen = new Set(prev.map((m) => m.id))
      const fresh: TwitchMsg[] = []
      for (const m of batch) {
        if (seen.has(m.id)) continue
        const dedupeKey = `${m.user.toLowerCase()}:${m.text}`
        const prevTs = recentKeysRef.current.get(dedupeKey)
        if (prevTs && now - prevTs < 3500) continue
        recentKeysRef.current.set(dedupeKey, now)
        seen.add(m.id)
        fresh.push(m)
      }
      if (fresh.length === 0) return prev
      const next = [...prev, ...fresh]
      const bounded = next.length > MAX_TWITCH_MESSAGES ? next.slice(next.length - MAX_TWITCH_MESSAGES) : next
      try {
        if (channel) localStorage.setItem(`tactile-twitch-chat:${channel}`, JSON.stringify(bounded.slice(-60)))
      } catch {}
      return bounded
    })
  }, [channel])

  const clearMessages = useCallback(() => {
    recentKeysRef.current.clear()
    setMessages([])
  }, [])

  // Clear buffered chat only when the target channel changes
  const prevChannelRef = useRef(channel)
  useEffect(() => {
    if (prevChannelRef.current !== channel) {
      prevChannelRef.current = channel
      recentKeysRef.current.clear()
      setMessages([])
    }
  }, [channel])

  // Auto-detect Twitch login/channel when a chat widget exists on any page
  useEffect(() => {
    if (!enabled || !hasChatWidget) return
    let cancelled = false
    const detect = async () => {
      for (const base of getApiCandidates()) {
        try {
          const [authRes, autoRes] = await Promise.all([
            fetch(`${base}/api/twitch/auth`, { cache: 'no-store', signal: AbortSignal.timeout(3000) }),
            fetch(`${base}/api/stream/autoconfig`, { cache: 'no-store', signal: AbortSignal.timeout(3000) }),
          ])
          if (authRes.ok) {
            const auth = await authRes.json()
            if (!cancelled) {
              setAuthLogin(auth?.connected && auth.login ? String(auth.login) : '')
              if (!channel && auth?.connected && auth.login) {
                d.set({ twitchChannel: String(auth.login) })
              }
            }
          }
          if (!channel && autoRes.ok) {
            const data = await autoRes.json()
            if (!cancelled && data?.twitchChannel) {
              d.set({ twitchChannel: String(data.twitchChannel).toLowerCase() })
            }
          }
          return
        } catch {}
      }
    }
    void detect()
    const onAuthChange = () => void detect()
    window.addEventListener('tactile:twitch-auth', onAuthChange)
    return () => {
      cancelled = true
      window.removeEventListener('tactile:twitch-auth', onAuthChange)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, hasChatWidget, channel])

  // Persistent Twitch IRC WebSocket + SSE + initial history
  useEffect(() => {
    if (!enabled || !hasChatWidget || !channel) {
      setIrcHealth('disconnected')
      setLatencyMs(null)
      return
    }

    let closed = false
    let ws: WebSocket | null = null
    let es: EventSource | null = null
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null
    let pingTimer: ReturnType<typeof setInterval> | null = null

    const loadHistory = async () => {
      try {
        const cached = localStorage.getItem(`tactile-twitch-chat:${channel}`)
        if (cached) {
          const parsed = JSON.parse(cached) as TwitchMsg[]
          if (!closed && Array.isArray(parsed) && parsed.length > 0) {
            appendMessages(parsed.slice(-60))
          }
        }
      } catch {}
      for (const base of getApiCandidates()) {
        try {
          const res = await fetch(`${base}/api/twitch/history?channel=${encodeURIComponent(channel)}`, {
            cache: 'no-store',
            signal: AbortSignal.timeout(4000),
          })
          if (!res.ok) continue
          const data = await res.json()
          if (closed) return
          const hist: TwitchMsg[] = []
          for (const line of Array.isArray(data?.messages) ? data.messages : []) {
            if (typeof line !== 'string') continue
            const msg = parseIrcPrivmsg(line, `hist-${nextMsgId.current++}`, authLoginRef.current)
            if (msg) hist.push(msg)
          }
          for (const lm of Array.isArray(data?.localMessages) ? data.localMessages : []) {
            if (!lm?.text || !lm?.user) continue
            const user = String(lm.user)
            hist.push({
              id: `hist-${nextMsgId.current++}`,
              user,
              color: '#9146ff',
              text: String(lm.text),
              self: Boolean(authLoginRef.current && user.toLowerCase() === authLoginRef.current.toLowerCase()),
            })
          }
          if (hist.length > 0) appendMessages(hist.slice(-MAX_TWITCH_MESSAGES))
          return
        } catch {}
      }
    }

    const connectWs = () => {
      if (closed) return
      setIrcHealth('connecting')
      try {
        ws = new WebSocket('wss://irc-ws.chat.twitch.tv:443')
      } catch {
        setIrcHealth('disconnected')
        reconnectTimer = setTimeout(connectWs, 3000)
        return
      }

      ws.onopen = () => {
        if (closed) return
        setIrcHealth('connected')
        ws?.send('CAP REQ :twitch.tv/tags twitch.tv/commands')
        ws?.send('PASS SCHMOOPIIE')
        ws?.send(`NICK justinfan${Math.floor(10000 + Math.random() * 89999)}`)
        ws?.send(`JOIN #${channel}`)
        pingTimer = setInterval(() => {
          if (ws?.readyState === WebSocket.OPEN) {
            pingSentAt.current = performance.now()
            ws.send('PING :tactile')
          }
        }, 20000)
      }

      ws.onmessage = (event) => {
        const lines = String(event.data || '').split('\r\n')
        const batch: TwitchMsg[] = []
        for (const line of lines) {
          if (!line) continue
          if (line.startsWith('PING')) {
            ws?.send('PONG :tactile')
            continue
          }
          if (line.includes('PONG')) {
            if (pingSentAt.current > 0) {
              setLatencyMs(Math.round(performance.now() - pingSentAt.current))
              pingSentAt.current = 0
            }
            continue
          }
          if (line.includes('PRIVMSG')) {
            const msg = parseIrcPrivmsg(line, `irc-${nextMsgId.current++}`, authLoginRef.current)
            if (msg) batch.push(msg)
          }
        }
        appendMessages(batch)
      }

      ws.onclose = () => {
        if (pingTimer) clearInterval(pingTimer)
        if (!closed) {
          setIrcHealth('disconnected')
          reconnectTimer = setTimeout(connectWs, 2500)
        }
      }
      ws.onerror = () => ws?.close()
    }

    const base = getApiCandidates()[0]
    if (base) {
      try {
        es = new EventSource(withAuthToken(`${base}/api/twitch/chat/stream`))
        es.onmessage = (ev) => {
          try {
            const data = JSON.parse(ev.data) as { channel?: string; user?: string; text?: string }
            if (!data?.text || !data?.user) return
            if (data.channel && data.channel.toLowerCase() !== channel) return
            const user = String(data.user)
            appendMessages([
              {
                id: `sse-${nextMsgId.current++}`,
                user,
                color: '#9146ff',
                text: String(data.text),
                self: Boolean(authLoginRef.current && user.toLowerCase() === authLoginRef.current.toLowerCase()),
              },
            ])
          } catch {}
        }
      } catch {}
    }

    void loadHistory()
    connectWs()

    return () => {
      closed = true
      if (pingTimer) clearInterval(pingTimer)
      if (reconnectTimer) clearTimeout(reconnectTimer)
      ws?.close()
      es?.close()
    }
  }, [enabled, hasChatWidget, channel, appendMessages])

  // ── 3. Always-mounted Deck Smart Auto-Profile Watcher ─────────────────────
  const [deckEditing, setDeckEditing] = useState(false)
  const lastFgProcRef = useRef('')
  const autoReturnRef = useRef<number | null>(null)
  const deckStateRef = useRef(d.deckState)
  deckStateRef.current = d.deckState

  const deckConfig = useMemo<DeckConfig>(
    () => (d.deckState?.config as DeckConfig | undefined) ?? loadDeckConfig(),
    [d.deckState?.config],
  )
  const hasLinkedDeckProfile = useMemo(
    () => deckConfig.profiles.some((p) => Boolean(p.linkedApp?.trim())),
    [deckConfig.profiles],
  )

  useEffect(() => {
    if (!enabled || !hasLinkedDeckProfile || deckEditing) return
    let cancelled = false
    const checkFg = async () => {
      for (const base of getApiCandidates()) {
        try {
          const res = await fetch(`${base}/api/active-window`, { cache: 'no-store', signal: AbortSignal.timeout(2000) })
          if (!res.ok) continue
          const data = await res.json()
          const proc = String(data?.processName || '').trim().toLowerCase()
          if (cancelled || !proc || proc === lastFgProcRef.current) break
          lastFgProcRef.current = proc
          const ds: DeckSyncState = {
            profileIndex: 1,
            page: 0,
            brightness: 1,
            activeGame: null,
            pcMuted: false,
            discordMuted: false,
            customActive: {},
            ...(deckStateRef.current || {}),
          }
          const profileIndex = ds.profileIndex ?? 0
          const matchIdx = deckConfig.profiles.findIndex(
            (p) => p.linkedApp && p.linkedApp.trim().toLowerCase() === proc,
          )
          if (matchIdx >= 0) {
            const targetProfileIdx = matchIdx + 1
            if (profileIndex !== targetProfileIdx) {
              if (autoReturnRef.current === null) autoReturnRef.current = profileIndex
              d.set({ deckState: { ...ds, profileIndex: targetProfileIdx, page: 0 } })
            }
          } else if (autoReturnRef.current !== null) {
            const prevIdx = autoReturnRef.current
            autoReturnRef.current = null
            d.set({ deckState: { ...ds, profileIndex: prevIdx, page: 0 } })
          }
          break
        } catch {}
      }
    }
    const stopFgPoll = startVisibilityAwarePoll(checkFg, 1500, { immediate: false })
    return () => {
      cancelled = true
      stopFgPoll()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, hasLinkedDeckProfile, deckEditing, deckConfig.profiles])

  // ── 4. Always-mounted Focus Timer ─────────────────────────────────────────
  const [focusRunning, setFocusRunning] = useState(false)
  const [focusSeconds, setFocusSeconds] = useState(FOCUS_DURATION_SEC)
  const focusEndAtRef = useRef<number | null>(null)

  useEffect(() => {
    if (!focusRunning) return
    if (!focusEndAtRef.current) {
      focusEndAtRef.current = Date.now() + focusSeconds * 1000
    }
    const tick = () => {
      const endAt = focusEndAtRef.current
      if (!endAt) return
      const rem = Math.max(0, Math.ceil((endAt - Date.now()) / 1000))
      setFocusSeconds(rem)
      if (rem === 0) {
        focusEndAtRef.current = null
        setFocusRunning(false)
        pushDeckNotification({
          title: 'Focus session complete',
          body: '25 min deep work finished',
          tone: 'success',
          mode: 'process',
        })
        playCountdownChime()
      }
    }
    tick()
    const id = window.setInterval(tick, 1000)
    const onVis = () => {
      if (!document.hidden) tick()
    }
    document.addEventListener('visibilitychange', onVis)
    return () => {
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', onVis)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusRunning])

  const toggleFocus = useCallback(() => {
    setFocusRunning((prev) => {
      if (prev) {
        focusEndAtRef.current = null
        return false
      }
      const startSec = focusSeconds === 0 ? FOCUS_DURATION_SEC : focusSeconds
      if (focusSeconds === 0) setFocusSeconds(FOCUS_DURATION_SEC)
      focusEndAtRef.current = Date.now() + startSec * 1000
      return true
    })
  }, [focusSeconds])

  const resetFocus = useCallback(() => {
    focusEndAtRef.current = null
    setFocusRunning(false)
    setFocusSeconds(FOCUS_DURATION_SEC)
  }, [])

  const value = useMemo<LiveServicesValue>(
    () => ({
      twitch: {
        messages,
        ircHealth,
        latencyMs,
        authLogin,
        setAuthLogin,
        appendMessages,
        clearMessages,
      },
      focus: {
        running: focusRunning,
        seconds: focusSeconds,
        toggle: toggleFocus,
        reset: resetFocus,
      },
      setDeckEditing,
      countdownFinishedSeq,
    }),
    [
      messages,
      ircHealth,
      latencyMs,
      authLogin,
      appendMessages,
      clearMessages,
      focusRunning,
      focusSeconds,
      toggleFocus,
      resetFocus,
      countdownFinishedSeq,
    ],
  )

  return <LiveServicesContext.Provider value={value}>{children}</LiveServicesContext.Provider>
}

export function useLiveServices() {
  const ctx = useContext(LiveServicesContext)
  if (!ctx) throw new Error('useLiveServices must be used inside LiveServicesProvider')
  return ctx
}

export function useLiveTwitchChat() {
  return useLiveServices().twitch
}

export function useLiveFocus() {
  return useLiveServices().focus
}
