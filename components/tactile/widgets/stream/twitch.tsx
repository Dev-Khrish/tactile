'use client'

import { type ReactNode, useEffect, useRef, useState } from 'react'
import {
  Activity,
  Bookmark,
  Clapperboard,
  Eye,
  KeyRound,
  MessageCircle,
  ShieldCheck,
  SlidersHorizontal,
  Smile,
  Trash2,
  Tv,
  Users,
  X,
} from 'lucide-react'
import { getApiCandidates, withAuthToken } from '@/lib/api'
import { cn } from '@/lib/utils'
import { Widget, WidgetHeader } from '../../ui'
import { useDevice } from '../../store'
import { pushDeckNotification } from '../../top-bar'
import { TwitchAuthPanel } from './twitch-auth'

type Msg = {
  id: number
  user: string
  color: string
  text: string
  emotes?: string
  mod?: boolean
  sub?: boolean
  self?: boolean
}

type ChatSettings = {
  slowMode: boolean
  slowModeWait: number
  emoteMode: boolean
  followerMode: boolean
  subscriberMode: boolean
}

type LiveInfo = {
  live: boolean
  viewers: number
  followers?: number
  uptime?: string
  game?: string
  gameId?: string
  title?: string
  chatSettings?: ChatSettings | null
}

type CategoryItem = {
  id: string
  name: string
  boxArtUrl?: string
}

type FollowedStream = {
  login: string
  name: string
  game: string
  title: string
  viewers: number
  uptime?: string
}

const COLORS = ['#3fd07a', '#5b72ff', '#f59a3c', '#e0509a', '#46d4bb', '#f1f2f4']
const EMOTE_ID_RE = /^[A-Za-z0-9_-]{1,64}$/
const EMOTE_CDN = 'https://static-cdn.jtvnw.net/emoticons/v2/'
const RETRY_MS = [4000, 8000, 15000, 30000, 60000]

function parseTags(raw: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const part of raw.split(';')) {
    const eq = part.indexOf('=')
    if (eq > 0) out[part.slice(0, eq)] = part.slice(eq + 1)
  }
  return out
}

function parseIrcPrivmsg(line: string, id: number, selfLogin: string): Msg | null {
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

type EmoteSpan = { start: number; end: number; id: string }

function parseEmoteSpans(emotesTag?: string): EmoteSpan[] {
  if (!emotesTag) return []
  const spans: EmoteSpan[] = []
  for (const group of emotesTag.split('/')) {
    const i = group.indexOf(':')
    if (i <= 0) continue
    const id = group.slice(0, i)
    if (!EMOTE_ID_RE.test(id)) continue
    for (const r of group.slice(i + 1).split(',')) {
      const m = /^(\d+)-(\d+)$/.exec(r)
      if (!m) continue
      const start = Number(m[1])
      const end = Number(m[2])
      if (start >= 0 && end >= start) spans.push({ start, end, id })
    }
  }
  spans.sort((a, b) => a.start - b.start)
  return spans
}

function renderTextWithThirdPartyEmotes(chunk: string, thirdParty: Record<string, string>, keyPrefix: string): ReactNode {
  if (!chunk || Object.keys(thirdParty).length === 0) return chunk
  return chunk.split(/(\s+)/).map((tok, idx) => {
    const url = thirdParty[tok]
    if (!url) return <span key={`${keyPrefix}-${idx}`}>{tok}</span>
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        key={`${keyPrefix}-${idx}`}
        src={url}
        alt={tok}
        title={tok}
        loading="lazy"
        className="mx-[2px] inline-block h-[1.35em] w-auto align-[-0.28em]"
      />
    )
  })
}

function Emotes({ text, emotes, thirdParty }: { text: string; emotes?: string; thirdParty: Record<string, string> }) {
  const cps = Array.from(String(text || '').slice(0, 500))
  const spans = parseEmoteSpans(emotes)
  if (spans.length === 0) return <>{renderTextWithThirdPartyEmotes(cps.join(''), thirdParty, 'tp')}</>

  const nodes: ReactNode[] = []
  let pos = 0
  for (let i = 0; i < spans.length; i++) {
    const { start, end, id } = spans[i]
    if (start < pos || end >= cps.length) continue
    if (start > pos) {
      nodes.push(
        <span key={`t-${i}-${pos}`}>
          {renderTextWithThirdPartyEmotes(cps.slice(pos, start).join(''), thirdParty, `tp-${i}`)}
        </span>,
      )
    }
    const name = cps.slice(start, end + 1).join('')
    nodes.push(
      // eslint-disable-next-line @next/next/no-img-element
      <img
        key={`e-${i}-${id}-${start}`}
        src={`${EMOTE_CDN}${encodeURIComponent(id)}/default/dark/1.0`}
        alt={name}
        title={name}
        loading="lazy"
        className="mx-[2px] inline-block h-[1.35em] w-auto align-[-0.28em]"
      />,
    )
    pos = end + 1
  }
  if (pos < cps.length) {
    nodes.push(
      <span key={`t-end-${pos}`}>
        {renderTextWithThirdPartyEmotes(cps.slice(pos).join(''), thirdParty, 'tp-end')}
      </span>,
    )
  }
  return <>{nodes}</>
}

export function TwitchWidget() {
  const d = useDevice()
  const channel = (d.twitchChannel || '').replace(/^#/, '').trim().toLowerCase()
  const nextId = useRef(1)
  const wsRef = useRef<WebSocket | null>(null)
  const pingSentAt = useRef<number>(0)
  const recentKeysRef = useRef<Map<string, number>>(new Map())

  const appendMessages = (batch: Msg[]) => {
    if (batch.length === 0) return
    const now = Date.now()
    for (const [k, ts] of recentKeysRef.current) {
      if (now - ts > 5000) recentKeysRef.current.delete(k)
    }
    const fresh: Msg[] = []
    for (const m of batch) {
      const key = `${m.user.toLowerCase()}:${m.text.trim()}`
      const prevTs = recentKeysRef.current.get(key)
      if (prevTs && now - prevTs < 5000) continue
      recentKeysRef.current.set(key, now)
      fresh.push(m)
    }
    if (fresh.length > 0) {
      setMessages((prev) => {
        const next = [...prev, ...fresh].slice(-60)
        if (channel) {
          try {
            localStorage.setItem(`tactile-twitch-chat:${channel}`, JSON.stringify(next))
          } catch {}
        }
        return next
      })
    }
  }

  const [messages, setMessages] = useState<Msg[]>([])
  const [ircHealth, setIrcHealth] = useState<'connected' | 'connecting' | 'disconnected'>('disconnected')
  const [latencyMs, setLatencyMs] = useState<number | null>(null)
  const [authLogin, setAuthLogin] = useState('')
  const authLoginRef = useRef('')
  authLoginRef.current = authLogin
  const [liveInfo, setLiveInfo] = useState<LiveInfo | null>(null)
  const [thirdPartyEmotes, setThirdPartyEmotes] = useState<Record<string, string>>({})

  const [panel, setPanel] = useState<'chat' | 'controls' | 'followed' | 'auth'>('chat')
  const [editingChannel, setEditingChannel] = useState(false)
  const [channelInput, setChannelInput] = useState('')
  const [draft, setDraft] = useState('')
  const [actionMsg, setActionMsg] = useState('')
  const [followedStreams, setFollowedStreams] = useState<FollowedStream[]>([])
  const [loadingFollowed, setLoadingFollowed] = useState(false)
  const [showEmotes, setShowEmotes] = useState(false)
  const [emoteSearch, setEmoteSearch] = useState('')
  const inputRef = useRef<HTMLInputElement | null>(null)

  // Stream metadata editing
  const [titleDraft, setTitleDraft] = useState('')
  const [catQuery, setCatQuery] = useState('')
  const [selectedCat, setSelectedCat] = useState<CategoryItem | null>(null)
  const [catResults, setCatResults] = useState<CategoryItem[]>([])
  const [savingMeta, setSavingMeta] = useState(false)

  const notify = (title: string, tone: 'twitch' | 'success' | 'alert' = 'twitch', mode: 'quick' | 'process' = 'quick') => {
    setActionMsg(title)
    pushDeckNotification({ title, body: 'Twitch', tone, mode })
    setTimeout(() => setActionMsg(''), 3000)
  }

  const postTwitch = async (endpoint: string, body: Record<string, unknown>) => {
    for (const base of getApiCandidates()) {
      try {
        const res = await fetch(`${base}${endpoint}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(6000),
        })
        if (!res.ok) continue
        return await res.json()
      } catch {}
    }
    return { ok: false, error: 'Server unreachable' }
  }

  // Sync auth login & auto-detect channel
  useEffect(() => {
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
              d.set({ twitchChannel: data.twitchChannel })
            }
          }
          return
        } catch {}
      }
    }
    void detect()
    const onAuthChange = () => void detect()
    window.addEventListener('tactile:twitch-auth', onAuthChange)
    const id = setInterval(() => void detect(), 15_000)
    return () => {
      cancelled = true
      window.removeEventListener('tactile:twitch-auth', onAuthChange)
      clearInterval(id)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [channel])

  // Poll live status + chat settings
  const refreshStatus = async (ch: string) => {
    if (!ch) return
    for (const base of getApiCandidates()) {
      try {
        const res = await fetch(`${base}/api/twitch?channel=${encodeURIComponent(ch)}`, {
          cache: 'no-store',
          signal: AbortSignal.timeout(4500),
        })
        if (!res.ok) continue
        const data = (await res.json()) as LiveInfo & { ok?: boolean }
        if (data?.ok) {
          setLiveInfo(data)
          if (!savingMeta) {
            setTitleDraft((prev) => prev || data.title || '')
            if (data.game && !selectedCat) setCatQuery((prev) => prev || data.game || '')
          }
        }
        return
      } catch {}
    }
  }

  useEffect(() => {
    if (!channel) {
      setLiveInfo(null)
      return
    }
    setTitleDraft('')
    setCatQuery('')
    setSelectedCat(null)
    void refreshStatus(channel)
    const id = setInterval(() => void refreshStatus(channel), 20_000)
    return () => clearInterval(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [channel])

  // Fetch 7TV / BTTV / FFZ emotes
  useEffect(() => {
    if (!channel) {
      setThirdPartyEmotes({})
      return
    }
    let cancelled = false
    const loadEmotes = async () => {
      for (const base of getApiCandidates()) {
        try {
          const res = await fetch(`${base}/api/twitch/emotes?channel=${encodeURIComponent(channel)}`, {
            cache: 'no-store',
            signal: AbortSignal.timeout(6000),
          })
          if (!res.ok) continue
          const data = await res.json()
          if (!cancelled && data?.emotes) setThirdPartyEmotes(data.emotes)
          return
        } catch {}
      }
    }
    void loadEmotes()
    return () => {
      cancelled = true
    }
  }, [channel])

  // Category autocomplete search
  useEffect(() => {
    if (panel !== 'controls' || !catQuery.trim() || (selectedCat && catQuery === selectedCat.name)) {
      setCatResults([])
      return
    }
    const timer = setTimeout(async () => {
      for (const base of getApiCandidates()) {
        try {
          const res = await fetch(`${base}/api/twitch/categories?q=${encodeURIComponent(catQuery.trim())}`, {
            cache: 'no-store',
            signal: AbortSignal.timeout(4000),
          })
          if (!res.ok) continue
          const data = await res.json()
          setCatResults(Array.isArray(data?.categories) ? data.categories : [])
          return
        } catch {}
      }
    }, 260)
    return () => clearTimeout(timer)
  }, [catQuery, panel, selectedCat])

  // Anonymous read-only Twitch IRC WebSocket
  useEffect(() => {
    if (!channel) {
      setIrcHealth('disconnected')
      setLatencyMs(null)
      return
    }
    let closed = false
    let retryTimer: ReturnType<typeof setTimeout> | null = null
    let pingTimer: ReturnType<typeof setInterval> | null = null
    let attempt = 0

    setMessages([])

    const connect = () => {
      if (closed) return
      setIrcHealth('connecting')
      const ws = new WebSocket('wss://irc-ws.chat.twitch.tv:443')
      wsRef.current = ws

      ws.onopen = () => {
        attempt = 0
        ws.send('CAP REQ :twitch.tv/tags twitch.tv/commands')
        ws.send('PASS SCHMOOPIIE')
        ws.send(`NICK justinfan${Math.floor(10000 + Math.random() * 80000)}`)
        ws.send(`JOIN #${channel}`)
        setIrcHealth('connected')
        pingSentAt.current = performance.now()
        ws.send('PING :tactile')
        if (pingTimer) clearInterval(pingTimer)
        pingTimer = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            pingSentAt.current = performance.now()
            ws.send('PING :tactile')
          }
        }, 25_000)
      }

      ws.onmessage = (ev) => {
        const lines = String(ev.data).split('\r\n')
        const batch: Msg[] = []
        for (const line of lines) {
          if (!line) continue
          if (line.startsWith('PING')) {
            ws.send(line.replace('PING', 'PONG'))
            continue
          }
          if (line.includes(' PONG ')) {
            if (pingSentAt.current > 0) setLatencyMs(Math.max(1, Math.round(performance.now() - pingSentAt.current)))
            continue
          }
          const parsed = parseIrcPrivmsg(line, nextId.current++, authLoginRef.current)
          if (parsed) batch.push(parsed)
        }
        if (batch.length > 0) {
          appendMessages(batch)
        }
      }

      ws.onerror = () => {
        try { ws.close() } catch {}
      }

      ws.onclose = () => {
        setIrcHealth('disconnected')
        setLatencyMs(null)
        if (pingTimer) {
          clearInterval(pingTimer)
          pingTimer = null
        }
        if (!closed) {
          const delay = RETRY_MS[Math.min(attempt, RETRY_MS.length - 1)]
          attempt++
          retryTimer = setTimeout(connect, delay)
        }
      }
    }

    connect()
    return () => {
      closed = true
      if (retryTimer) clearTimeout(retryTimer)
      if (pingTimer) clearInterval(pingTimer)
      try { wsRef.current?.close() } catch {}
    }
  }, [channel])

  // Sync messages sent from other TACTILE devices via server SSE
  useEffect(() => {
    if (!channel) return
    const base = getApiCandidates()[0] || ''
    const es = new EventSource(withAuthToken(`${base}/api/twitch/chat/stream`))
    es.onmessage = (ev) => {
      try {
        const data = JSON.parse(ev.data) as { channel?: string; user?: string; text?: string }
        if (!data?.text || !data?.user) return
        if (data.channel && data.channel.toLowerCase() !== channel) return
        const user = String(data.user)
        appendMessages([
          {
            id: nextId.current++,
            user,
            color: '#9146ff',
            text: String(data.text),
            self: Boolean(authLoginRef.current && user.toLowerCase() === authLoginRef.current.toLowerCase()),
          },
        ])
      } catch {}
    }
    return () => es.close()
  }, [channel])

  // Load cached + recent chat history on channel join (works for both live and offline channels)
  useEffect(() => {
    if (!channel) return
    let cancelled = false
    try {
      const cached = localStorage.getItem(`tactile-twitch-chat:${channel}`)
      if (cached) {
        const parsed = JSON.parse(cached) as Msg[]
        if (Array.isArray(parsed) && parsed.length > 0) {
          setMessages(parsed.slice(-60))
        }
      }
    } catch {}
    const loadHistory = async () => {
      for (const base of getApiCandidates()) {
        try {
          const res = await fetch(`${base}/api/twitch/history?channel=${encodeURIComponent(channel)}`, {
            cache: 'no-store',
            signal: AbortSignal.timeout(5000),
          })
          if (!res.ok) continue
          const data = await res.json()
          if (cancelled) return
          const hist: Msg[] = []
          for (const line of Array.isArray(data?.messages) ? data.messages : []) {
            if (typeof line !== 'string') continue
            const parsed = parseIrcPrivmsg(line, nextId.current++, authLoginRef.current)
            if (parsed) hist.push(parsed)
          }
          for (const lm of Array.isArray(data?.localMessages) ? data.localMessages : []) {
            if (!lm?.text || !lm?.user) continue
            const user = String(lm.user)
            hist.push({
              id: nextId.current++,
              user,
              color: '#9146ff',
              text: String(lm.text),
              self: Boolean(authLoginRef.current && user.toLowerCase() === authLoginRef.current.toLowerCase()),
            })
          }
          if (hist.length > 0) appendMessages(hist)
          return
        } catch {}
      }
    }
    void loadHistory()
    return () => {
      cancelled = true
    }
  }, [channel])

  const sendMessage = async () => {
    const clean = draft.trim()
    if (!clean || !channel) return
    if (!authLogin) {
      setPanel('auth')
      notify('Connect your Twitch account to send chat', 'alert')
      return
    }
    setDraft('')
    setShowEmotes(false)
    inputRef.current?.blur()
    const r = await postTwitch('/api/twitch/chat', { channel, message: clean })
    if (!r?.ok) {
      setDraft(clean)
      notify(r?.error || 'Failed to send message', 'alert')
    }
  }

  const saveChannelMeta = async () => {
    if (!channel || savingMeta) return
    setSavingMeta(true)
    const r = await postTwitch('/api/twitch/channel', {
      channel,
      title: titleDraft.trim(),
      gameId: selectedCat?.id || '',
    })
    setSavingMeta(false)
    if (r?.ok) {
      notify('Stream info updated', 'success')
      void refreshStatus(channel)
    } else {
      notify(r?.error || 'Could not update stream info', 'alert')
    }
  }

  const toggleChatSetting = async (patch: Partial<ChatSettings>) => {
    if (!channel) return
    const r = await postTwitch('/api/twitch/chat-settings', { channel, ...patch })
    if (r?.ok) {
      notify('Chat mode updated', 'success')
      void refreshStatus(channel)
    } else {
      notify(r?.error || 'Requires broadcaster or moderator permissions', 'alert')
    }
  }

  const handleChannelSubmit = () => {
    const clean = channelInput.replace(/^#/, '').trim().toLowerCase()
    if (clean) d.set({ twitchChannel: clean })
    setEditingChannel(false)
  }

  const cs = liveInfo?.chatSettings

  const loadFollowed = async () => {
    setLoadingFollowed(true)
    for (const base of getApiCandidates()) {
      try {
        const res = await fetch(`${base}/api/twitch/followed`, { cache: 'no-store', signal: AbortSignal.timeout(5000) })
        if (!res.ok) continue
        const data = await res.json()
        setFollowedStreams(Array.isArray(data?.streams) ? data.streams : [])
        setLoadingFollowed(false)
        return
      } catch {}
    }
    setLoadingFollowed(false)
  }

  useEffect(() => {
    if (panel === 'followed') void loadFollowed()
  }, [panel])

  const emoteEntries = Object.entries(thirdPartyEmotes)
    .filter(([name]) => !emoteSearch.trim() || name.toLowerCase().includes(emoteSearch.trim().toLowerCase()))
    .slice(0, 48)

  return (
    <Widget className="flex flex-col px-[22px] pb-[18px] pt-[20px]">
      <WidgetHeader
        icon={<Tv className="text-[#9146ff]" />}
        dot={Boolean(liveInfo?.live)}
        label={
          liveInfo?.live
            ? `LIVE · ${liveInfo.viewers.toLocaleString()}${liveInfo.uptime ? ` · ${liveInfo.uptime}` : ''}${typeof liveInfo.followers === 'number' && liveInfo.followers > 0 ? ` · ${liveInfo.followers.toLocaleString()} followers` : ''}`
            : channel
              ? `Twitch · Offline${typeof liveInfo?.followers === 'number' && liveInfo.followers > 0 ? ` · ${liveInfo.followers.toLocaleString()} followers` : ''}`
              : 'Twitch'
        }
        title={
          editingChannel ? (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                handleChannelSubmit()
              }}
              className="flex items-center gap-[6px]"
            >
              <input
                value={channelInput}
                onChange={(e) => setChannelInput(e.target.value)}
                onBlur={handleChannelSubmit}
                placeholder="channel name"
                autoFocus
                className="h-[30px] w-[160px] rounded-[8px] border border-[#9146ff] bg-black/50 px-[8px] text-[15px] font-bold text-white outline-none"
              />
            </form>
          ) : (
            <button
              type="button"
              onClick={() => {
                setChannelInput(channel)
                setEditingChannel(true)
              }}
              className="truncate text-left hover:text-[#c9a3ff]"
              title="Click to switch Twitch channel"
            >
              {channel ? `#${channel}` : 'Set Twitch channel'}
            </button>
          )
        }
        right={
          <div className="flex items-center gap-[6px]">
            <div
              title={ircHealth === 'connected' ? `Chat connected${latencyMs ? ` (${latencyMs}ms)` : ''}` : ircHealth}
              className={cn(
                'flex h-[34px] items-center gap-[5px] rounded-full border px-[10px] text-[11px] font-semibold',
                ircHealth === 'connected'
                  ? 'border-[#3fd07a]/30 bg-[#3fd07a]/10 text-[#3fd07a]'
                  : ircHealth === 'connecting'
                    ? 'border-[#f2b53a]/30 bg-[#f2b53a]/10 text-[#f2b53a]'
                    : 'border-white/10 bg-white/[0.04] text-white/40',
              )}
            >
              <Activity className="size-[12px]" />
              {latencyMs ? `${latencyMs}ms` : ircHealth === 'connected' ? 'IRC' : 'Off'}
            </div>
            <button
              type="button"
              aria-label="Followed live channels"
              title="Followed live channels"
              onClick={() => setPanel((p) => (p === 'followed' ? 'chat' : 'followed'))}
              className={cn(
                'flex size-[36px] items-center justify-center rounded-full transition-colors',
                panel === 'followed' ? 'bg-[#9146ff] text-white' : 'bg-white/[0.06] text-white/70 hover:bg-white/[0.12]',
              )}
            >
              <Users className="size-[16px]" />
            </button>
            <button
              type="button"
              aria-label="Twitch controls"
              onClick={() => setPanel((p) => (p === 'controls' ? 'chat' : 'controls'))}
              className={cn(
                'flex size-[36px] items-center justify-center rounded-full transition-colors',
                panel === 'controls' ? 'bg-[#9146ff] text-white' : 'bg-white/[0.06] text-white/70 hover:bg-white/[0.12]',
              )}
            >
              <SlidersHorizontal className="size-[16px]" />
            </button>
            <button
              type="button"
              aria-label="Twitch account"
              onClick={() => setPanel((p) => (p === 'auth' ? 'chat' : 'auth'))}
              className={cn(
                'flex size-[36px] items-center justify-center rounded-full transition-colors',
                panel === 'auth' ? 'bg-[#9146ff] text-white' : 'bg-white/[0.06] text-white/70 hover:bg-white/[0.12]',
              )}
            >
              <KeyRound className="size-[16px]" />
            </button>
          </div>
        }
      />

      {actionMsg && (
        <div className="mt-[8px] rounded-[10px] border border-[#9146ff]/35 bg-[#9146ff]/15 px-[10px] py-[5px] text-[12px] font-semibold text-white">
          {actionMsg}
        </div>
      )}

      {panel === 'auth' && (
        <div className="mt-[6px]">
          <TwitchAuthPanel />
        </div>
      )}

      {panel === 'followed' && (
        <div className="tc-noscroll mt-[12px] flex min-h-0 flex-1 flex-col gap-[8px] overflow-y-auto pr-[2px]">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-white/45">
              Live Followed Channels
            </span>
            <button
              type="button"
              onClick={() => void loadFollowed()}
              className="rounded-[8px] bg-white/[0.06] px-[9px] py-[4px] text-[11px] font-semibold text-white/75 hover:bg-white/[0.12]"
            >
              {loadingFollowed ? 'Loading…' : 'Refresh'}
            </button>
          </div>
          {!authLogin ? (
            <button
              type="button"
              onClick={() => setPanel('auth')}
              className="rounded-[12px] border border-[#f2b53a]/40 bg-[#f2b53a]/10 px-[12px] py-[10px] text-left text-[12px] font-semibold text-[#f2b53a]"
            >
              Connect your Twitch account to see live followed channels →
            </button>
          ) : followedStreams.length === 0 ? (
            <div className="flex flex-1 items-center justify-center rounded-[14px] bg-white/[0.03] text-[13px] text-white/40">
              {loadingFollowed ? 'Checking who is live…' : 'No followed channels live right now'}
            </div>
          ) : (
            followedStreams.map((st) => (
              <button
                key={st.login}
                type="button"
                onClick={() => {
                  d.set({ twitchChannel: st.login })
                  setPanel('chat')
                }}
                className={cn(
                  'flex items-center gap-[10px] rounded-[14px] border px-[12px] py-[10px] text-left transition-colors',
                  channel === st.login
                    ? 'border-[#9146ff] bg-[#9146ff]/15'
                    : 'border-white/[0.06] bg-white/[0.03] hover:bg-white/[0.07]',
                )}
              >
                <span className="size-[8px] shrink-0 rounded-full bg-[#f0504f]" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-[6px]">
                    <span className="truncate text-[14px] font-bold text-white">{st.name}</span>
                    {st.game && <span className="truncate text-[11px] font-semibold text-[#c9a3ff]">· {st.game}</span>}
                  </div>
                  {st.title && <div className="truncate text-[12px] text-white/55">{st.title}</div>}
                </div>
                <div className="shrink-0 text-right">
                  <div className="text-[12px] font-bold tabular-nums text-[#ff7b7b]">{st.viewers.toLocaleString()}</div>
                  {st.uptime && <div className="text-[10px] text-white/40">{st.uptime}</div>}
                </div>
              </button>
            ))
          )}
          <button
            type="button"
            onClick={() => setPanel('chat')}
            className="mt-auto flex h-[38px] shrink-0 items-center justify-center gap-[6px] rounded-[12px] bg-white/[0.07] text-[12px] font-bold text-white/80 hover:bg-white/[0.12]"
          >
            <X className="size-[14px]" /> Back to Chat
          </button>
        </div>
      )}

      {panel === 'controls' && (
        <div className="tc-noscroll mt-[12px] flex min-h-0 flex-1 flex-col gap-[12px] overflow-y-auto pr-[2px]">
          {!authLogin && (
            <button
              type="button"
              onClick={() => setPanel('auth')}
              className="rounded-[12px] border border-[#f2b53a]/40 bg-[#f2b53a]/10 px-[12px] py-[8px] text-left text-[12px] font-semibold text-[#f2b53a]"
            >
              Connect your Twitch account to edit title, category, clips, markers, and chat modes →
            </button>
          )}

          {/* Stream Info */}
          <div className="rounded-[16px] border border-white/[0.07] bg-white/[0.03] p-[12px]">
            <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-white/40">Stream Info</div>
            <input
              value={titleDraft}
              onChange={(e) => setTitleDraft(e.target.value)}
              placeholder="Stream title..."
              className="mt-[8px] h-[38px] w-full rounded-[10px] border border-white/10 bg-black/35 px-[12px] text-[13px] font-semibold text-white outline-none focus:border-[#9146ff]"
            />
            <div className="relative mt-[8px] flex gap-[8px]">
              <input
                value={catQuery}
                onChange={(e) => {
                  setCatQuery(e.target.value)
                  setSelectedCat(null)
                }}
                placeholder="Category / Game..."
                className="h-[38px] min-w-0 flex-1 rounded-[10px] border border-white/10 bg-black/35 px-[12px] text-[13px] text-white outline-none focus:border-[#9146ff]"
              />
              <button
                type="button"
                disabled={savingMeta}
                onClick={() => void saveChannelMeta()}
                className="h-[38px] shrink-0 rounded-[10px] bg-[#9146ff] px-[14px] text-[12px] font-bold text-white hover:brightness-110 disabled:opacity-50"
              >
                {savingMeta ? 'Saving…' : 'Update'}
              </button>
            </div>
            {catResults.length > 0 && (
              <div className="mt-[6px] flex max-h-[140px] flex-col gap-[3px] overflow-y-auto rounded-[10px] border border-white/10 bg-[#181922] p-[4px]">
                {catResults.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      setSelectedCat(c)
                      setCatQuery(c.name)
                      setCatResults([])
                    }}
                    className="flex items-center gap-[8px] rounded-[8px] px-[8px] py-[5px] text-left text-[12px] text-white/85 hover:bg-white/10"
                  >
                    {c.boxArtUrl && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={c.boxArtUrl} alt="" className="h-[24px] w-[18px] rounded-[3px] object-cover" />
                    )}
                    <span className="truncate font-medium">{c.name}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Quick Actions */}
          <div className="rounded-[16px] border border-white/[0.07] bg-white/[0.03] p-[12px]">
            <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-white/40">Quick Actions</div>
            <div className="mt-[8px] grid grid-cols-3 gap-[8px]">
              <button
                type="button"
                onClick={async () => {
                  const r = await postTwitch('/api/twitch/clip', { channel })
                  notify(r?.ok ? 'Twitch clip created!' : r?.error || 'Clip failed', r?.ok ? 'success' : 'alert', r?.ok ? 'process' : 'quick')
                }}
                className="flex h-[42px] items-center justify-center gap-[6px] rounded-[12px] bg-[#9146ff]/20 text-[12px] font-bold text-[#d2b5ff] hover:bg-[#9146ff]/30"
              >
                <Clapperboard className="size-[14px]" />
                Clip
              </button>
              <button
                type="button"
                onClick={async () => {
                  const r = await postTwitch('/api/twitch/marker', { channel, description: 'TACTILE marker' })
                  notify(r?.ok ? 'Stream marker added' : r?.error || 'Marker failed', r?.ok ? 'success' : 'alert', r?.ok ? 'process' : 'quick')
                }}
                className="flex h-[42px] items-center justify-center gap-[6px] rounded-[12px] bg-white/[0.06] text-[12px] font-bold text-white/85 hover:bg-white/[0.12]"
              >
                <Bookmark className="size-[14px]" />
                Marker
              </button>
              <button
                type="button"
                onClick={async () => {
                  const r = await postTwitch('/api/twitch/chat/clear', { channel })
                  if (r?.ok) setMessages([])
                  notify(r?.ok ? 'Chat cleared' : r?.error || 'Clear failed', r?.ok ? 'success' : 'alert')
                }}
                className="flex h-[42px] items-center justify-center gap-[6px] rounded-[12px] bg-[#f0504f]/15 text-[12px] font-bold text-[#ff8786] hover:bg-[#f0504f]/25"
              >
                <Trash2 className="size-[14px]" />
                Clear
              </button>
            </div>
            <div className="mt-[8px] flex items-center gap-[6px]">
              <span className="text-[11px] font-semibold text-white/45">Run Ad:</span>
              {[30, 60, 90].map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={async () => {
                    const r = await postTwitch('/api/twitch/commercial', { channel, length: sec })
                    notify(r?.ok ? r.message || `Running ${sec}s ad` : r?.error || 'Ad failed', r?.ok ? 'success' : 'alert', r?.ok ? 'process' : 'quick')
                  }}
                  className="rounded-[9px] bg-white/[0.06] px-[10px] py-[5px] text-[11px] font-bold text-white/80 hover:bg-white/[0.14]"
                >
                  {sec}s
                </button>
              ))}
            </div>
          </div>

          {/* Chat Moderation Modes */}
          <div className="rounded-[16px] border border-white/[0.07] bg-white/[0.03] p-[12px]">
            <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-white/40">Chat Modes</div>
            <div className="mt-[8px] grid grid-cols-2 gap-[8px]">
              <button
                type="button"
                onClick={() => void toggleChatSetting({ slowMode: !cs?.slowMode, slowModeWait: 10 })}
                className={cn(
                  'flex h-[40px] items-center justify-between rounded-[11px] px-[12px] text-[12px] font-bold transition-colors',
                  cs?.slowMode ? 'bg-[#46d4bb] text-[#071c18]' : 'bg-white/[0.06] text-white/75 hover:bg-white/[0.1]',
                )}
              >
                <span>Slow Mode</span>
                <span>{cs?.slowMode ? `${cs.slowModeWait}s` : 'Off'}</span>
              </button>
              <button
                type="button"
                onClick={() => void toggleChatSetting({ emoteMode: !cs?.emoteMode })}
                className={cn(
                  'flex h-[40px] items-center justify-between rounded-[11px] px-[12px] text-[12px] font-bold transition-colors',
                  cs?.emoteMode ? 'bg-[#46d4bb] text-[#071c18]' : 'bg-white/[0.06] text-white/75 hover:bg-white/[0.1]',
                )}
              >
                <span>Emote Only</span>
                <span>{cs?.emoteMode ? 'On' : 'Off'}</span>
              </button>
              <button
                type="button"
                onClick={() => void toggleChatSetting({ followerMode: !cs?.followerMode })}
                className={cn(
                  'flex h-[40px] items-center justify-between rounded-[11px] px-[12px] text-[12px] font-bold transition-colors',
                  cs?.followerMode ? 'bg-[#46d4bb] text-[#071c18]' : 'bg-white/[0.06] text-white/75 hover:bg-white/[0.1]',
                )}
              >
                <span>Followers Only</span>
                <span>{cs?.followerMode ? 'On' : 'Off'}</span>
              </button>
              <button
                type="button"
                onClick={() => void toggleChatSetting({ subscriberMode: !cs?.subscriberMode })}
                className={cn(
                  'flex h-[40px] items-center justify-between rounded-[11px] px-[12px] text-[12px] font-bold transition-colors',
                  cs?.subscriberMode ? 'bg-[#46d4bb] text-[#071c18]' : 'bg-white/[0.06] text-white/75 hover:bg-white/[0.1]',
                )}
              >
                <span>Sub Only</span>
                <span>{cs?.subscriberMode ? 'On' : 'Off'}</span>
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setPanel('chat')}
            className="mt-auto flex h-[38px] items-center justify-center gap-[6px] rounded-[12px] bg-white/[0.07] text-[12px] font-bold text-white/80 hover:bg-white/[0.12]"
          >
            <X className="size-[14px]" /> Back to Chat
          </button>
        </div>
      )}

      {panel !== 'controls' && panel !== 'followed' && (
        <>
          {(liveInfo?.title || liveInfo?.game) && (
            <div className="mt-[8px] flex items-center gap-[8px] rounded-[10px] bg-white/[0.035] px-[10px] py-[6px] text-[12px]">
              {liveInfo?.game && <span className="shrink-0 font-bold text-[#c9a3ff]">{liveInfo.game}</span>}
              {liveInfo?.title && <span className="min-w-0 flex-1 truncate text-white/60">{liveInfo.title}</span>}
            </div>
          )}

          <div className="relative mt-[8px] flex min-h-0 flex-1 flex-col">
            {channel && (
              <div className="mb-[6px] flex shrink-0 justify-end">
                <div className="flex items-center gap-[8px] rounded-[11px] border border-white/15 bg-[#161822]/95 px-[10px] py-[4px] text-[11px] font-semibold">
                <span className="flex items-center gap-[4px] tabular-nums">
                  <span className={cn('size-[6px] rounded-full', liveInfo?.live ? 'animate-pulse bg-[#f0504f]' : 'bg-white/25')} />
                  <Eye className={cn('size-[12px]', liveInfo?.live ? 'text-[#ff7b7b]' : 'text-white/40')} />
                  <span className={liveInfo?.live ? 'text-white' : 'text-white/45'}>
                    {liveInfo?.live ? `${liveInfo.viewers.toLocaleString()} watching` : 'Offline'}
                  </span>
                </span>
                <span className="h-[11px] w-px bg-white/15" />
                <span className="flex items-center gap-[4px] tabular-nums text-white/80">
                  <Users className="size-[12px] text-[#c9a3ff]" />
                  <span>
                    {typeof liveInfo?.followers === 'number' && liveInfo.followers > 0
                      ? `${liveInfo.followers.toLocaleString()} followers`
                      : '—'}
                  </span>
                </span>
              </div>
              </div>
            )}
            <div className="tc-noscroll flex min-h-0 flex-1 flex-col-reverse gap-[6px] overflow-y-auto pr-[2px]">
            {messages.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-[8px] text-center text-[13px] text-white/35">
                <MessageCircle className="size-[24px] opacity-50" />
                <span>{channel ? `Waiting for messages in #${channel}…` : 'Click the header to enter a Twitch channel'}</span>
              </div>
            ) : (
              [...messages].reverse().map((m) => (
                <div
                  key={m.id}
                  className={cn(
                    'rounded-[12px] px-[10px] py-[6px] text-[14px] leading-snug',
                    m.self ? 'bg-[#9146ff]/15' : 'bg-white/[0.03]',
                  )}
                >
                  {m.mod && (
                    <span className="mr-[5px] inline-flex items-center rounded-[5px] bg-[#3fd07a]/20 px-[5px] py-[1px] text-[10px] font-bold text-[#3fd07a]">
                      <ShieldCheck className="mr-[2px] size-[10px]" /> MOD
                    </span>
                  )}
                  {m.sub && !m.mod && (
                    <span className="mr-[5px] inline-flex items-center rounded-[5px] bg-[#9146ff]/25 px-[5px] py-[1px] text-[10px] font-bold text-[#c9a3ff]">
                      SUB
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setDraft((prev) => (prev ? `${prev.trimEnd()} @${m.user} ` : `@${m.user} `))
                      inputRef.current?.focus()
                    }}
                    className="font-bold hover:underline"
                    style={{ color: m.color }}
                    title={`Reply to ${m.user}`}
                  >
                    {m.user}
                  </button>
                  <span className="text-white/40">: </span>
                  <span className="break-words text-white/90">
                    <Emotes text={m.text} emotes={m.emotes} thirdParty={thirdPartyEmotes} />
                  </span>
                </div>
              ))
            )}
            </div>
          </div>

          {showEmotes && (
            <div className="mt-[8px] rounded-[14px] border border-white/10 bg-[#181922] p-[8px]">
              <div className="mb-[6px] flex items-center gap-[6px]">
                <input
                  value={emoteSearch}
                  onChange={(e) => setEmoteSearch(e.target.value)}
                  placeholder="Search channel emotes…"
                  className="h-[30px] min-w-0 flex-1 rounded-[8px] bg-black/40 px-[10px] text-[12px] text-white outline-none placeholder:text-white/35"
                />
                <button
                  type="button"
                  onClick={() => setShowEmotes(false)}
                  className="flex size-[28px] items-center justify-center rounded-[8px] bg-white/[0.06] text-white/60 hover:text-white"
                >
                  <X className="size-[14px]" />
                </button>
              </div>
              {emoteEntries.length === 0 ? (
                <div className="py-[10px] text-center text-[11px] text-white/40">No emotes loaded</div>
              ) : (
                <div className="tc-noscroll grid max-h-[120px] grid-cols-8 gap-[4px] overflow-y-auto">
                  {emoteEntries.map(([name, url]) => (
                    <button
                      key={name}
                      type="button"
                      title={name}
                      onPointerDown={(e) => e.preventDefault()}
                      onClick={() => {
                        setDraft((prev) => (prev ? `${prev.trimEnd()} ${name} ` : `${name} `))
                      }}
                      className="flex h-[32px] items-center justify-center rounded-[8px] bg-white/[0.03] hover:bg-white/[0.12]"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={url} alt={name} className="max-h-[22px] w-auto" loading="lazy" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault()
              void sendMessage()
            }}
            className="mt-[10px] flex items-center gap-[8px]"
          >
            <button
              type="button"
              aria-label="Emote picker"
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => setShowEmotes((v) => !v)}
              className={cn(
                'flex size-[42px] shrink-0 items-center justify-center rounded-[14px] border border-white/10 transition-colors',
                showEmotes ? 'bg-[#9146ff] text-white' : 'bg-black/35 text-white/65 hover:text-white',
              )}
            >
              <Smile className="size-[18px]" />
            </button>
            <input
              ref={inputRef}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={authLogin ? `Message #${channel || 'chat'} as @${authLogin}` : 'Connect Twitch account to chat…'}
              className="h-[42px] min-w-0 flex-1 rounded-[14px] border border-white/10 bg-black/35 px-[14px] text-[14px] text-white outline-none placeholder:text-white/35 focus:border-[#9146ff]"
            />
            <button
              type="button"
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => void sendMessage()}
              className="flex h-[42px] shrink-0 items-center gap-[6px] rounded-[14px] bg-[#9146ff] px-[16px] text-[13px] font-bold text-white hover:brightness-110 active:scale-95"
            >
              Send
            </button>
          </form>
        </>
      )}
    </Widget>
  )
}
