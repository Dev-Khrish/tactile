'use client'

import { type ReactNode, useEffect, useRef, useState } from 'react'
import { Activity, Eye, KeyRound, MessageCircle, Radio, ShieldCheck, Users } from 'lucide-react'
import { Widget, WidgetHeader } from '../../ui'
import { useDevice } from '../../store'
import { TwitchAuthPanel } from './twitch-auth'
import { cn } from '@/lib/utils'
import { getApiCandidates } from '@/lib/api'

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

type LiveInfo = {
  live: boolean
  viewers: number
  followers?: number
  uptime?: string
  game?: string
  title?: string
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
  const tokens = chunk.split(/(\s+)/)
  return tokens.map((tok, idx) => {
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

export function ChatWidget() {
  const d = useDevice()
  const channel = (d.twitchChannel || '').replace(/^#/, '').trim().toLowerCase()
  const token = (d.twitchToken || '').replace(/^oauth:/i, '').trim()
  const nextId = useRef(1)
  const wsRef = useRef<WebSocket | null>(null)
  const pingSentAt = useRef<number>(0)

  const [messages, setMessages] = useState<Msg[]>([])
  const [connected, setConnected] = useState(false)
  const [ircHealth, setIrcHealth] = useState<'connected' | 'connecting' | 'disconnected'>('disconnected')
  const [latencyMs, setLatencyMs] = useState<number | null>(null)
  const [deviceLogin, setDeviceLogin] = useState<string>('')
  const [tokenLogin, setTokenLogin] = useState<string>('')
  const [authError, setAuthError] = useState<string>('')
  const [sendError, setSendError] = useState<string>('')
  const [liveInfo, setLiveInfo] = useState<LiveInfo | null>(null)
  const [thirdPartyEmotes, setThirdPartyEmotes] = useState<Record<string, string>>({})
  const [draft, setDraft] = useState('')
  const [channelInput, setChannelInput] = useState('')
  const [editingChannel, setEditingChannel] = useState(false)
  const [showAuth, setShowAuth] = useState(false)

  const activeLogin = deviceLogin || tokenLogin

  // Auto-detect Twitch channel from backend Device Auth or local OBS config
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
            if (!cancelled && auth?.connected && auth.login) {
              setDeviceLogin(String(auth.login))
              if (!channel) d.set({ twitchChannel: String(auth.login) })
            } else if (!cancelled) {
              setDeviceLogin('')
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
    const id = setInterval(() => void detect(), 10_000)
    return () => {
      cancelled = true
      clearInterval(id)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [channel, showAuth])

  // Validate manual OAuth token if provided
  useEffect(() => {
    if (!token) {
      setTokenLogin('')
      setAuthError('')
      return
    }
    let cancelled = false
    const validate = async () => {
      try {
        const res = await fetch('https://id.twitch.tv/oauth2/validate', {
          headers: { Authorization: `OAuth ${token}` },
          signal: AbortSignal.timeout(4000),
        })
        if (cancelled) return
        if (!res.ok) {
          setTokenLogin('')
          setAuthError('Token invalid or expired')
          return
        }
        const info = await res.json()
        setAuthError('')
        setTokenLogin(String(info?.login || '').toLowerCase())
      } catch {
        if (!cancelled) setTokenLogin('')
      }
    }
    void validate()
    return () => {
      cancelled = true
    }
  }, [token])

  // Load 7TV / BTTV / FFZ emotes for the channel
  useEffect(() => {
    let cancelled = false
    const loadEmotes = async () => {
      for (const base of getApiCandidates()) {
        try {
          const res = await fetch(`${base}/api/twitch/emotes?channel=${encodeURIComponent(channel)}`, {
            cache: 'no-store',
            signal: AbortSignal.timeout(5000),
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

  // Fetch live viewer count, uptime, followers, game & title
  useEffect(() => {
    if (!channel) {
      setLiveInfo(null)
      return
    }
    let cancelled = false
    const load = async () => {
      for (const base of getApiCandidates()) {
        try {
          const res = await fetch(`${base}/api/twitch?channel=${encodeURIComponent(channel)}`, {
            cache: 'no-store',
            signal: AbortSignal.timeout(5000),
          })
          if (!res.ok) continue
          const data = await res.json()
          if (!cancelled && data?.ok) {
            setLiveInfo({
              live: Boolean(data.live),
              viewers: Number(data.viewers || 0),
              followers: Number(data.followers || 0),
              uptime: data.uptime || '',
              game: data.game || '',
              title: data.title || '',
            })
          }
          return
        } catch {}
      }
    }
    void load()
    const id = setInterval(() => void load(), 30_000)
    return () => {
      cancelled = true
      clearInterval(id)
    }
  }, [channel])

  // Hardened Xenon-style Twitch IRC WebSocket connection (watchdog + RECONNECT + backoff)
  useEffect(() => {
    if (!channel) {
      setMessages([])
      setConnected(false)
      setIrcHealth('disconnected')
      setLatencyMs(null)
      return
    }
    let closed = false
    let ws: WebSocket | null = null
    let retryTimer: ReturnType<typeof setTimeout> | null = null
    let watchTimer: ReturnType<typeof setInterval> | null = null
    let fails = 0
    let heardAt = Date.now()
    let probed = false

    const scheduleRetry = (ms?: number) => {
      if (closed || retryTimer) return
      const wait = typeof ms === 'number' ? ms : RETRY_MS[Math.min(fails, RETRY_MS.length - 1)]
      fails += 1
      retryTimer = setTimeout(connect, wait)
    }

    const connect = () => {
      retryTimer = null
      if (closed) return
      setIrcHealth('connecting')
      heardAt = Date.now()
      probed = false
      try {
        ws = new WebSocket('wss://irc-ws.chat.twitch.tv:443')
        wsRef.current = ws
      } catch {
        setIrcHealth('disconnected')
        scheduleRetry()
        return
      }
      ws.addEventListener('open', () => {
        if (!ws || closed) return
        ws.send('CAP REQ :twitch.tv/tags twitch.tv/commands')
        const anon = `justinfan${Math.floor(10000 + Math.random() * 89999)}`
        ws.send('PASS SCHMOOPIIE')
        ws.send(`NICK ${anon}`)
        ws.send(`JOIN #${channel}`)
        setConnected(true)
        setIrcHealth('connected')
        fails = 0
        pingSentAt.current = Date.now()
        ws.send('PING :tactile')
      })
      ws.addEventListener('message', (ev) => {
        heardAt = Date.now()
        probed = false
        fails = 0
        const raw = String(ev.data || '')
        for (const line of raw.split(/\r?\n/)) {
          if (!line) continue
          if (line.startsWith('PING')) {
            ws?.send('PONG :tmi.twitch.tv')
            continue
          }
          if (/\bPONG\b/.test(line)) {
            if (pingSentAt.current > 0) setLatencyMs(Math.max(1, Date.now() - pingSentAt.current))
            continue
          }
          if (line.includes('NOTICE * :Login authentication failed')) {
            setAuthError('Twitch login failed — check your token')
            continue
          }
          let rest = line
          let tags: Record<string, string> = {}
          if (rest.startsWith('@')) {
            const sp = rest.indexOf(' ')
            if (sp > 0) {
              tags = parseTags(rest.slice(1, sp))
              rest = rest.slice(sp + 1)
            }
          }
          if (/^(?::\S+ )?RECONNECT\b/.test(rest)) {
            try { ws?.close() } catch {}
            scheduleRetry(0)
            return
          }
          const priv = rest.match(/^:([^!]+)![^ ]+ PRIVMSG #[^ ]+ :(.*)$/)
          if (priv) {
            const user = tags['display-name'] || priv[1]
            const text = priv[2]
            const emotes = tags.emotes || ''
            const badges = tags.badges || ''
            const mod = badges.includes('moderator/') || badges.includes('broadcaster/')
            const sub = badges.includes('subscriber/') || badges.includes('founder/')
            const color = tags.color || COLORS[user.length % COLORS.length]
            setMessages((prev) => [...prev.slice(-49), { id: nextId.current++, user, color, text, emotes, mod, sub }])
            continue
          }
          const notice = rest.match(/USERNOTICE #[^ ]+(?: :(.*))?$/)
          if (notice) {
            const user = tags['display-name'] || tags.login || 'Subscriber'
            const sysMsg = (tags['system-msg'] || '').replace(/\\s/g, ' ')
            const text = notice[1] || sysMsg || 'subscribed!'
            setMessages((prev) => [...prev.slice(-49), { id: nextId.current++, user, color: '#3fd07a', text, emotes: tags.emotes, sub: true }])
          }
        }
      })
      ws.addEventListener('close', () => {
        setConnected(false)
        setIrcHealth('disconnected')
        scheduleRetry()
      })
      ws.addEventListener('error', () => {
        setConnected(false)
        setIrcHealth('disconnected')
      })
    }

    // Watchdog: ping after 15s quiet for live latency, reconnect if silent > 35s
    watchTimer = setInterval(() => {
      if (!ws || ws.readyState !== WebSocket.OPEN) return
      const quiet = Date.now() - heardAt
      if (quiet >= 35_000) {
        try { ws.close() } catch {}
        scheduleRetry(0)
      } else if (quiet >= 15_000 && !probed) {
        probed = true
        pingSentAt.current = Date.now()
        ws.send('PING :tactile')
      }
    }, 10_000)

    connect()
    return () => {
      closed = true
      wsRef.current = null
      if (watchTimer) clearInterval(watchTimer)
      if (retryTimer) clearTimeout(retryTimer)
      try { ws?.close() } catch {}
    }
  }, [channel])

  const send = async () => {
    const text = draft.trim()
    if (!text) return
    setSendError('')

    if (deviceLogin) {
      for (const base of getApiCandidates()) {
        try {
          const res = await fetch(`${base}/api/twitch/chat`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ channel, message: text }),
            signal: AbortSignal.timeout(5000),
          })
          const data = await res.json().catch(() => null)
          if (data?.ok) {
            setDraft('')
            return
          }
          if (data?.error) setSendError(String(data.error))
          return
        } catch {}
      }
      return
    }

    if (token && !authError && channel) {
      const nick = tokenLogin || channel
      const sendSock = new WebSocket('wss://irc-ws.chat.twitch.tv:443')
      sendSock.addEventListener('open', () => {
        sendSock.send(`PASS oauth:${token}`)
        sendSock.send(`NICK ${nick}`)
        sendSock.send(`PRIVMSG #${channel} :${text}`)
        setTimeout(() => { try { sendSock.close() } catch {} }, 600)
      })
      setMessages((prev) => [
        ...prev.slice(-49),
        { id: nextId.current++, user: nick, color: '#9146ff', text, self: true },
      ])
      setDraft('')
      return
    }

    setShowAuth(true)
  }

  const saveChannel = () => {
    const clean = channelInput.replace(/^#/, '').trim().toLowerCase()
    if (!clean) return
    d.set({ twitchChannel: clean })
    setEditingChannel(false)
  }

  return (
    <Widget className="flex flex-col p-[clamp(14px,2cqw,24px)]">
      <WidgetHeader
        icon={<MessageCircle />}
        label={channel ? `Twitch · #${channel}${liveInfo?.game ? ` · ${liveInfo.game}` : ''}` : 'Twitch chat'}
        dot={connected}
        title={
          !channel
            ? 'Not connected'
            : liveInfo?.live
              ? `${liveInfo.viewers.toLocaleString()} watching`
              : connected
                ? 'Chat Connected'
                : 'Connecting…'
        }
        right={
          channel && (
            <div className="flex shrink-0 items-center gap-[6px]">
              <button
                type="button"
                onClick={() => setShowAuth((v) => !v)}
                className={cn(
                  'flex shrink-0 items-center gap-[5px] rounded-full px-[10px] py-[6px] text-[11px] font-semibold transition-colors',
                  activeLogin && !authError
                    ? 'bg-[#9146ff]/20 text-[#c9a3ff] ring-1 ring-[#9146ff]/40'
                    : 'bg-white/[0.06] text-white/75 hover:bg-white/[0.12]',
                )}
              >
                {activeLogin && !authError ? <ShieldCheck className="size-[12px]" /> : <KeyRound className="size-[12px]" />}
                <span>{activeLogin && !authError ? `@${activeLogin}` : 'Login'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setChannelInput(channel)
                  setEditingChannel((v) => !v)
                }}
                className="flex shrink-0 items-center gap-[5px] rounded-full bg-white/[0.06] px-[10px] py-[6px] text-[11px] font-semibold text-white/75 hover:bg-white/[0.12]"
              >
                <Radio className={connected ? 'size-[12px] text-[#1ed760]' : 'size-[12px] text-white/40'} />
                Switch
              </button>
            </div>
          )
        }
      />

      {/* Stream & Connection Health Bar */}
      {channel && (
        <div className="mt-[8px] flex flex-wrap items-center gap-x-[12px] gap-y-[4px] rounded-[12px] bg-white/[0.04] px-[10px] py-[6px] text-[11px] text-white/65">
          <span className="flex items-center gap-[5px] font-bold">
            <span className={cn('size-[7px] rounded-full', liveInfo?.live ? 'bg-[#f04545]' : 'bg-white/30')} />
            <span className={liveInfo?.live ? 'text-white' : 'text-white/55'}>{liveInfo?.live ? 'LIVE' : 'OFFLINE'}</span>
            {liveInfo?.uptime && <span className="font-medium text-white/45">· {liveInfo.uptime}</span>}
          </span>
          <span className="flex items-center gap-[4px]">
            <Eye className="size-[12px] text-[#9146ff]" />
            <span>{(liveInfo?.viewers ?? 0).toLocaleString()}</span>
          </span>
          {typeof liveInfo?.followers === 'number' && liveInfo.followers > 0 && (
            <span className="flex items-center gap-[4px]">
              <Users className="size-[12px] text-[#46d4bb]" />
              <span>{liveInfo.followers.toLocaleString()}</span>
            </span>
          )}
          <span className="ml-auto flex items-center gap-[4px]">
            <Activity
              className={cn(
                'size-[12px]',
                ircHealth === 'connected' ? 'text-[#3fd07a]' : ircHealth === 'connecting' ? 'text-[#f2b53a]' : 'text-[#f0504f]',
              )}
            />
            <span className={ircHealth === 'connected' ? 'text-[#3fd07a]' : 'text-white/55'}>
              {ircHealth === 'connected'
                ? `IRC OK${latencyMs !== null ? ` · ${latencyMs}ms` : ''}`
                : ircHealth === 'connecting'
                  ? 'Connecting…'
                  : 'Reconnecting'}
            </span>
          </span>
        </div>
      )}

      {(!channel || editingChannel) && (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            saveChannel()
          }}
          className="mt-[10px] flex items-center gap-[8px] rounded-[14px] border border-[#9146ff]/40 bg-[#9146ff]/10 p-[10px]"
        >
          <input
            value={channelInput}
            onChange={(e) => setChannelInput(e.target.value)}
            placeholder="Enter your Twitch username..."
            className="h-[36px] min-w-0 flex-1 rounded-[10px] bg-black/40 px-[12px] text-[13px] text-white outline-none placeholder:text-white/40"
          />
          <button
            type="submit"
            className="h-[36px] shrink-0 rounded-[10px] bg-[#9146ff] px-[14px] text-[12px] font-bold text-white hover:brightness-110"
          >
            Connect
          </button>
        </form>
      )}

      {showAuth && <TwitchAuthPanel />}
      {sendError && <div className="mt-[6px] text-[11px] text-[#ff7b7b]">{sendError}</div>}

      <div
        className="tc-noscroll relative mt-[10px] flex min-h-0 flex-1 flex-col justify-end overflow-y-auto"
        style={{ maskImage: 'linear-gradient(to bottom, transparent 0, #000 28px)' }}
      >
        {messages.length === 0 && channel && (
          <div className="my-auto text-center text-[13px] text-white/35">
            Listening to #{channel} chat…
          </div>
        )}
        {messages.map((m) =>
          m.sub ? (
            <div
              key={m.id}
              className="my-[4px] flex items-center gap-[10px] rounded-[12px] border-l-[3px] border-[#3fd07a] bg-[#3fd07a]/10 px-[12px] py-[7px] text-[clamp(13px,1.5cqw,18px)] leading-[1.35]"
              style={{ animation: 'tc-msg-in 260ms ease' }}
            >
              <span className="min-w-0 break-words">
                <span className="font-semibold text-[#3fd07a]">{m.user}</span>{' '}
                <span className="text-white/90">
                  <Emotes text={m.text} emotes={m.emotes} thirdParty={thirdPartyEmotes} />
                </span>
              </span>
            </div>
          ) : (
            <div
              key={m.id}
              className="py-[4px] text-[clamp(14px,1.6cqw,20px)] leading-[1.38]"
              style={{ animation: 'tc-msg-in 260ms ease' }}
            >
              {m.mod && (
                <span className="mr-[6px] inline-block rounded-[4px] bg-[#3fd07a]/20 px-[5px] py-[1px] align-[1px] text-[10px] font-bold uppercase text-[#3fd07a]">
                  mod
                </span>
              )}
              {m.self && (
                <span className="mr-[6px] inline-block rounded-[4px] bg-[#9146ff]/25 px-[5px] py-[1px] align-[1px] text-[10px] font-bold uppercase text-[#c9a3ff]">
                  you
                </span>
              )}
              <span className="font-semibold" style={{ color: m.color }}>
                {m.user}
              </span>
              <span className="text-white/40">: </span>
              <span className="break-words text-[#e6e7ec]">
                <Emotes text={m.text} emotes={m.emotes} thirdParty={thirdPartyEmotes} />
              </span>
            </div>
          ),
        )}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault()
          void send()
        }}
        className="mt-[10px] flex shrink-0 items-center gap-[8px]"
      >
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={
            !channel
              ? 'Connect a Twitch channel first…'
              : activeLogin && !authError
                ? `Chat as @${activeLogin}…`
                : 'Click Login above to send messages as yourself…'
          }
          className="h-[42px] min-w-0 flex-1 rounded-[14px] bg-white/[0.06] px-[14px] text-[13px] text-white outline-none placeholder:text-white/35 focus:ring-1 focus:ring-white/25"
        />
        <button
          type="submit"
          className="h-[42px] shrink-0 rounded-[14px] bg-[#9146ff] px-[16px] text-[13px] font-bold text-white hover:brightness-110"
        >
          Send
        </button>
      </form>
    </Widget>
  )
}
