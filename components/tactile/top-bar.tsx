'use client'

import { useEffect, useRef, useState } from 'react'
import { Bell, CheckCircle2, Info, MicOff, Radio, Scissors, SlidersHorizontal, Sparkles, X } from 'lucide-react'
import { useDevice } from './store'
import { useTick } from './ui'
import { getApiCandidates } from '@/lib/api'
import { cn } from '@/lib/utils'

export type DeckNotificationTone = 'success' | 'info' | 'twitch' | 'alert'

export type DeckNotificationInput = {
  title: string
  body?: string
  tone?: DeckNotificationTone
  mode?: 'quick' | 'process'
}

export type DeckNotificationItem = DeckNotificationInput & {
  id: number
  ts: number
}

type AnimPhase = 'idle' | 'quick' | 'circle-in' | 'open' | 'circle-out' | 'vanish'

export function pushDeckNotification(input: DeckNotificationInput) {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent('tc-notify', { detail: input }))
}

const TONE_STYLE: Record<DeckNotificationTone, { ring: string; stroke: string; dot: string; text: string }> = {
  success: {
    ring: 'border-[#3fd07a]/60 bg-[#0d1f16]/95 shadow-[0_0_24px_rgba(63,208,122,0.28)]',
    stroke: '#3fd07a',
    dot: 'bg-[#3fd07a]',
    text: 'text-[#3fd07a]',
  },
  twitch: {
    ring: 'border-[#9146ff]/60 bg-[#171126]/95 shadow-[0_0_24px_rgba(145,70,255,0.28)]',
    stroke: '#9146ff',
    dot: 'bg-[#9146ff]',
    text: 'text-[#c9a3ff]',
  },
  alert: {
    ring: 'border-[#f04545]/60 bg-[#241013]/95 shadow-[0_0_24px_rgba(240,69,69,0.28)]',
    stroke: '#f04545',
    dot: 'bg-[#f04545]',
    text: 'text-[#ff8585]',
  },
  info: {
    ring: 'border-[#46d4bb]/55 bg-[#0e1c1f]/95 shadow-[0_0_24px_rgba(70,212,187,0.24)]',
    stroke: '#46d4bb',
    dot: 'bg-[#46d4bb]',
    text: 'text-[#46d4bb]',
  },
}

export function WidgetsTopBar({ compact = false }: { compact?: boolean }) {
  const device = useDevice()
  const tick = useTick(1000)

  const [history, setHistory] = useState<DeckNotificationItem[]>([])
  const [activeNotif, setActiveNotif] = useState<DeckNotificationItem | null>(null)
  const [phase, setPhase] = useState<AnimPhase>('idle')
  const [openHistory, setOpenHistory] = useState(false)
  const [unread, setUnread] = useState(0)
  const [clipBuffering, setClipBuffering] = useState(false)
  const [clipBusy, setClipBusy] = useState(false)
  const nextId = useRef(1)
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([])
  const apiBaseRef = useRef<string | null>(null)

  const requestClipsApi = async (endpoint: string, init?: RequestInit) => {
    const bases = apiBaseRef.current !== null ? [apiBaseRef.current, ...getApiCandidates()] : getApiCandidates()
    for (const base of bases) {
      try {
        const res = await fetch(`${base}${endpoint}`, {
          ...init,
          signal: AbortSignal.timeout(6000),
        })
        if (!res.ok) continue
        apiBaseRef.current = base
        return await res.json()
      } catch {}
    }
    return null
  }

  useEffect(() => {
    let closed = false
    const checkClipStatus = async () => {
      if (document.hidden) return
      const d = await requestClipsApi('/api/clips', { cache: 'no-store' })
      if (!closed && d) setClipBuffering(Boolean(d.buffering))
    }
    void checkClipStatus()
    const id = setInterval(() => void checkClipStatus(), 8000)
    return () => {
      closed = true
      clearInterval(id)
    }
  }, [])

  const toggleClipBuffer = async () => {
    if (clipBusy) return
    setClipBusy(true)
    const action = clipBuffering ? 'stop' : 'start'
    const d = await requestClipsApi('/api/clips/buffer', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action }),
    })
    setClipBusy(false)
    if (d?.ok) {
      const next = Boolean(d.buffering)
      setClipBuffering(next)
      pushDeckNotification({
        title: next ? 'Background Replay ON' : 'Background Replay OFF',
        body: next ? `Recording 90s loop (${d.encoder || 'hardware'})` : 'Buffer stopped',
        tone: next ? 'success' : 'info',
      })
    } else {
      pushDeckNotification({ title: 'Buffer error', body: String(d?.error || 'Could not reach server'), tone: 'alert' })
    }
  }

  const triggerQuickClip = async () => {
    if (clipBusy) return
    setClipBusy(true)
    const d = await requestClipsApi('/api/clips/save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ durationSec: 90, mode: 'auto' }),
    })
    setClipBusy(false)
    if (d?.ok) {
      pushDeckNotification({ title: 'Clipped 1m 30s', body: d.clip?.name || d.message, tone: 'success', mode: 'process' })
    } else {
      pushDeckNotification({ title: 'Clip failed', body: String(d?.error || 'Turn on Background Replay first'), tone: 'alert' })
    }
  }

  const clearAnimTimers = () => {
    for (const t of timersRef.current) clearTimeout(t)
    timersRef.current = []
  }

  const runNotificationSequence = (item: DeckNotificationItem) => {
    clearAnimTimers()
    setActiveNotif(item)

    if (item.mode !== 'process') {
      setPhase('quick')
      const t = setTimeout(() => {
        setPhase('idle')
        setActiveNotif(null)
      }, 2200)
      timersRef.current = [t]
      return
    }

    setPhase('circle-in')

    // Forming = 2.5s total: 1250ms circle draw + 1250ms stretch into pill
    const t1 = setTimeout(() => setPhase('open'), 1250)
    // Stays open for exact 2 seconds (1250ms stretch + 2000ms hold) -> shrink back to circle
    const t2 = setTimeout(() => setPhase('circle-out'), 1250 + 1250 + 2000)
    // Reverting = 2.5s total: 1250ms shrink back to circle + 1250ms circle un-draw
    const t3 = setTimeout(() => setPhase('vanish'), 1250 + 1250 + 2000 + 1250)
    const t4 = setTimeout(() => {
      setPhase('idle')
      setActiveNotif(null)
    }, 1250 + 1250 + 2000 + 1250 + 1250)

    timersRef.current = [t1, t2, t3, t4]
  }

  const dismissNow = () => {
    if (phase === 'idle' || phase === 'circle-out' || phase === 'vanish') return
    clearAnimTimers()
    if (phase === 'quick') {
      setPhase('idle')
      setActiveNotif(null)
      return
    }
    setPhase('circle-out')
    const t1 = setTimeout(() => setPhase('vanish'), 1250)
    const t2 = setTimeout(() => {
      setPhase('idle')
      setActiveNotif(null)
    }, 2500)
    timersRef.current = [t1, t2]
  }

  // Listen to custom tc-notify events
  useEffect(() => {
    const onNotify = (ev: Event) => {
      const detail = (ev as CustomEvent<DeckNotificationInput>).detail
      if (!detail?.title) return
      const item: DeckNotificationItem = {
        id: nextId.current++,
        title: detail.title,
        body: detail.body,
        tone: detail.tone || 'info',
        mode: detail.mode || 'quick',
        ts: Date.now(),
      }
      setHistory((prev) => [item, ...prev].slice(0, 12))
      setUnread((u) => u + 1)
      runNotificationSequence(item)
    }
    window.addEventListener('tc-notify', onNotify)
    return () => {
      window.removeEventListener('tc-notify', onNotify)
      clearAnimTimers()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Auto-fire smooth notifications when live / recording / scene changes
  const prevLiveRef = useRef(device.live)
  const prevRecRef = useRef(device.recording)
  const prevSceneRef = useRef(device.obsScene)
  useEffect(() => {
    if (prevLiveRef.current !== device.live) {
      prevLiveRef.current = device.live
      pushDeckNotification({
        title: device.live ? 'Stream is LIVE' : 'Stream ended',
        body: device.twitchChannel ? `#${device.twitchChannel}` : 'OBS Broadcast',
        tone: device.live ? 'alert' : 'info',
        mode: 'process',
      })
    }
  }, [device.live, device.twitchChannel])

  useEffect(() => {
    if (prevRecRef.current !== device.recording) {
      prevRecRef.current = device.recording
      pushDeckNotification({
        title: device.recording ? 'OBS Recording started' : 'OBS Recording saved',
        tone: device.recording ? 'alert' : 'success',
        mode: 'process',
      })
    }
  }, [device.recording])

  useEffect(() => {
    if (prevSceneRef.current && device.obsScene && prevSceneRef.current !== device.obsScene) {
      pushDeckNotification({
        title: `Scene → ${device.obsScene}`,
        tone: 'info',
      })
    }
    prevSceneRef.current = device.obsScene
  }, [device.obsScene])

  const now = new Date(tick || Date.now())
  const clockStr = now.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    hour12: device.timeFormat === '12h',
  })
  const dateStr = now.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })
  const tone = TONE_STYLE[activeNotif?.tone || 'info']

  return (
    <div
      className={cn(
        'relative z-20 grid shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-[10px] rounded-[16px] border border-white/[0.07] bg-[#101218]/90 px-[12px] backdrop-blur-md',
        compact ? 'mb-[8px] h-[40px]' : 'mb-[12px] h-[44px]',
      )}
    >
      {/* Left: Active Stream Status Badges Only (No Page Bar) */}
      <div className="flex min-w-0 items-center gap-[6px]">
        {device.live && (
          <span className="flex shrink-0 items-center gap-[4px] rounded-full bg-[#f04545]/20 px-[8px] py-[3px] text-[10px] font-bold text-[#ff7b7b]">
            <Radio className="size-[10px] animate-pulse" />
            LIVE
          </span>
        )}
        {device.micMuted && (
          <span className="flex shrink-0 items-center gap-[4px] rounded-full bg-[#f2b53a]/15 px-[8px] py-[3px] text-[10px] font-bold text-[#f2b53a]">
            <MicOff className="size-[10px]" />
            {!compact && 'MIC'}
          </span>
        )}
      </div>

      {/* Center: Properly Centered 4-Stage Notification Pill (2.5s form -> 3s stay -> 2.5s reverse) */}
      <div className="relative flex items-center justify-center">
        {phase !== 'idle' && activeNotif ? (
          phase === 'quick' ? (
            <div
              key={`${activeNotif.id}-quick`}
              onClick={dismissNow}
              className={cn(
                'flex h-[32px] max-w-[360px] cursor-pointer items-center justify-center overflow-hidden rounded-full border px-[14px]',
                tone.ring,
              )}
            >
              <div className="flex items-center gap-[7px] whitespace-nowrap">
                {activeNotif.tone === 'success' ? (
                  <CheckCircle2 className={cn('size-[14px] shrink-0', tone.text)} />
                ) : activeNotif.tone === 'twitch' ? (
                  <Sparkles className={cn('size-[14px] shrink-0', tone.text)} />
                ) : (
                  <Info className={cn('size-[14px] shrink-0', tone.text)} />
                )}
                <span className="truncate text-[12px] font-bold text-white">{activeNotif.title}</span>
                {activeNotif.body && !compact && (
                  <span className="max-w-[140px] truncate text-[11px] text-white/60">· {activeNotif.body}</span>
                )}
              </div>
            </div>
          ) : phase === 'circle-in' || phase === 'vanish' ? (
            <div key={`${activeNotif.id}-${phase}`} className="relative flex size-[32px] items-center justify-center">
              <svg
                viewBox="0 0 36 36"
                className="size-[32px]"
                style={{
                  animation:
                    phase === 'circle-in'
                      ? 'tc-circle-draw 1250ms cubic-bezier(0.22,1,0.36,1) forwards'
                      : 'tc-circle-undraw 1250ms cubic-bezier(0.4,0,0.2,1) forwards',
                }}
              >
                <circle
                  cx="18"
                  cy="18"
                  r="15"
                  fill="rgba(16,18,24,0.95)"
                  stroke={tone.stroke}
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  pathLength={100}
                  strokeDasharray="100"
                />
              </svg>
              <span
                className={cn(
                  'absolute size-[7px] rounded-full transition-opacity duration-500',
                  tone.dot,
                  phase === 'vanish' ? 'opacity-0' : 'opacity-100',
                )}
              />
            </div>
          ) : (
            <div
              key={`${activeNotif.id}-${phase}`}
              onClick={dismissNow}
              className={cn(
                'flex h-[32px] cursor-pointer items-center justify-center overflow-hidden rounded-full border',
                tone.ring,
              )}
              style={{
                animation:
                  phase === 'open'
                    ? 'tc-pill-stretch 1250ms cubic-bezier(0.22,1,0.36,1) forwards'
                    : 'tc-pill-shrink 1250ms cubic-bezier(0.4,0,0.2,1) forwards',
              }}
            >
              <div
                className="flex items-center gap-[7px] whitespace-nowrap"
                style={{
                  animation:
                    phase === 'open'
                      ? 'tc-pill-text-in 1250ms ease forwards'
                      : 'tc-pill-text-out 1250ms ease forwards',
                }}
              >
                {activeNotif.tone === 'success' ? (
                  <CheckCircle2 className={cn('size-[14px] shrink-0', tone.text)} />
                ) : activeNotif.tone === 'twitch' ? (
                  <Sparkles className={cn('size-[14px] shrink-0', tone.text)} />
                ) : (
                  <Info className={cn('size-[14px] shrink-0', tone.text)} />
                )}
                <span className="truncate text-[12px] font-bold text-white">{activeNotif.title}</span>
                {activeNotif.body && !compact && (
                  <span className="max-w-[140px] truncate text-[11px] text-white/60">· {activeNotif.body}</span>
                )}
              </div>
            </div>
          )
        ) : (
          <button
            type="button"
            onClick={() => {
              setUnread(0)
              setOpenHistory((v) => !v)
            }}
            style={{ animation: 'tc-idle-pill-in 340ms cubic-bezier(0.22,1,0.36,1) both' }}
            className="flex items-center gap-[8px] rounded-full border border-white/[0.06] bg-white/[0.04] px-[12px] py-[4px] text-[11px] font-semibold text-white/75 transition-all duration-200 hover:border-white/15 hover:bg-white/[0.08]"
          >
            <Bell className="size-[12px] text-[#46d4bb]" />
            <span>{clockStr}</span>
            {!compact && <span className="text-white/40">· {dateStr}</span>}
            {unread > 0 && (
              <span className="rounded-full bg-[#46d4bb] px-[5px] py-[1px] text-[9px] font-extrabold text-[#071c18]">
                {unread}
              </span>
            )}
          </button>
        )}

        {/* Recent Notifications Dropdown */}
        {openHistory && (
          <div
            className="absolute top-[38px] z-40 w-[min(320px,85vw)] rounded-[16px] border border-white/10 bg-[#12141b]/98 p-[10px] shadow-2xl backdrop-blur-xl"
            style={{ animation: 'tc-msg-in 200ms cubic-bezier(0.22,1,0.36,1)' }}
          >
            <div className="mb-[6px] flex items-center justify-between px-[4px]">
              <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-white/45">
                Notifications
              </span>
              <div className="flex items-center gap-[8px]">
                {history.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setHistory([])}
                    className="text-[10px] font-semibold text-white/45 hover:text-white"
                  >
                    Clear
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setOpenHistory(false)}
                  className="text-white/50 hover:text-white"
                >
                  <X className="size-[13px]" />
                </button>
              </div>
            </div>
            {history.length === 0 ? (
              <div className="py-[14px] text-center text-[12px] text-white/35">No recent notifications</div>
            ) : (
              <div className="flex max-h-[220px] flex-col gap-[6px] overflow-y-auto">
                {history.map((item) => {
                  const st = TONE_STYLE[item.tone || 'info']
                  return (
                    <div
                      key={item.id}
                      className="flex items-start gap-[8px] rounded-[10px] bg-white/[0.04] px-[10px] py-[7px]"
                    >
                      <span className={cn('mt-[4px] size-[6px] shrink-0 rounded-full', st.dot)} />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[12px] font-semibold text-white">{item.title}</div>
                        {item.body && <div className="truncate text-[10px] text-white/50">{item.body}</div>}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Right: Background Replay Toggle + Quick Clip (anywhere) + Control Centre */}
      <div className="flex shrink-0 items-center justify-end gap-[6px]">
        <button
          type="button"
          disabled={clipBusy}
          onClick={() => void toggleClipBuffer()}
          className={cn(
            'flex items-center gap-[5px] rounded-full border px-[9px] py-[5px] text-[11px] font-semibold transition-colors disabled:opacity-50',
            clipBuffering
              ? 'border-[#f04545]/45 bg-[#f04545]/15 text-[#ff7c7c] hover:bg-[#f04545]/25'
              : 'border-white/[0.08] bg-white/[0.06] text-white/75 hover:bg-white/[0.12] hover:text-white',
          )}
          title={clipBuffering ? 'Stop background replay recording' : 'Start lightweight 90s background replay recording'}
        >
          <span className={cn('size-[6px] rounded-full', clipBuffering ? 'bg-[#f04545] animate-pulse' : 'bg-white/40')} />
          <span>{clipBuffering ? 'Rec' : 'Start Rec'}</span>
        </button>
        <button
          type="button"
          disabled={clipBusy}
          onClick={() => void triggerQuickClip()}
          className="flex items-center gap-[5px] rounded-full bg-white/[0.06] px-[10px] py-[5px] text-[11px] font-semibold text-white/85 transition-colors hover:bg-[#3fd07a]/20 hover:text-[#3fd07a] disabled:opacity-50"
          title="Clip last 1m 30s from anywhere"
        >
          <Scissors className="size-[12px]" />
          <span>Clip</span>
        </button>
        <button
          type="button"
          onClick={device.openControlCentre}
          aria-label="Open Control Centre"
          className="flex size-[30px] items-center justify-center rounded-full bg-white/[0.06] text-white/75 transition-colors hover:bg-white/[0.14] hover:text-white"
        >
          <SlidersHorizontal className="size-[13px]" />
        </button>
      </div>
    </div>
  )
}
