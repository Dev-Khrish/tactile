'use client'

import { useEffect, useRef, useState } from 'react'
import { AlertTriangle, Bell, CheckCircle2, Circle, Home, Info, Mic, MicOff, Radio, Scissors, SlidersHorizontal, Sparkles, X } from 'lucide-react'
import { useDeviceShallow } from './store'
import { useTick } from './ui'
import { cn } from '@/lib/utils'
import { getApiBase, startVisibilityAwarePoll } from '@/lib/api'

export type DeckNotificationTone = 'success' | 'info' | 'twitch' | 'alert'

export type DeckNotificationInput = {
  title: string
  body?: string
  source?: string
  tone?: DeckNotificationTone
  mode?: 'quick' | 'process'
  actionLabel?: string
  onAction?: () => void
}

export type DeckNotificationItem = DeckNotificationInput & {
  id: number
  ts: number
}

export function pushDeckNotification(input: DeckNotificationInput) {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent('tc-notify', { detail: input }))
}

const TONE_STYLE: Record<
  DeckNotificationTone,
  { card: string; badge: string; dot: string; text: string; head: string; pill: string }
> = {
  success: {
    card: 'border-[#3fd07a]/45 bg-[#0f1714] shadow-[0_20px_60px_rgba(0,0,0,0.6),0_0_28px_rgba(63,208,122,0.18)]',
    badge: 'bg-[#3fd07a]/15 text-[#3fd07a] border-[#3fd07a]/35',
    dot: 'bg-[#3fd07a]',
    text: 'text-[#3fd07a]',
    head: 'text-[#5fe394]',
    pill: 'bg-[#3fd07a] text-[#051a0e] hover:bg-[#5fe394]',
  },
  twitch: {
    card: 'border-[#9146ff]/50 bg-[#14101f] shadow-[0_20px_60px_rgba(0,0,0,0.6),0_0_28px_rgba(145,70,255,0.22)]',
    badge: 'bg-[#9146ff]/20 text-[#c9a3ff] border-[#9146ff]/40',
    dot: 'bg-[#9146ff]',
    text: 'text-[#c9a3ff]',
    head: 'text-[#b587ff]',
    pill: 'bg-[#9146ff] text-white hover:bg-[#a366ff]',
  },
  alert: {
    card: 'border-[#f04545]/50 bg-[#1c1013] shadow-[0_20px_60px_rgba(0,0,0,0.6),0_0_28px_rgba(240,69,69,0.22)]',
    badge: 'bg-[#f04545]/18 text-[#ff8585] border-[#f04545]/40',
    dot: 'bg-[#f04545]',
    text: 'text-[#ff8585]',
    head: 'text-[#ff7878]',
    pill: 'bg-[#f04545] text-white hover:bg-[#ff5e5e]',
  },
  info: {
    card: 'border-[#46d4bb]/45 bg-[#10151c] shadow-[0_20px_60px_rgba(0,0,0,0.6),0_0_28px_rgba(70,212,187,0.18)]',
    badge: 'bg-[#46d4bb]/15 text-[#46d4bb] border-[#46d4bb]/35',
    dot: 'bg-[#46d4bb]',
    text: 'text-[#46d4bb]',
    head: 'text-[#66e3cd]',
    pill: 'bg-[#46d4bb] text-[#071c18] hover:bg-[#66e3cd]',
  },
}

function ToneIcon({ tone, className }: { tone: DeckNotificationTone; className?: string }) {
  if (tone === 'success') return <CheckCircle2 className={className} />
  if (tone === 'twitch') return <Sparkles className={className} />
  if (tone === 'alert') return <AlertTriangle className={className} />
  return <Info className={className} />
}

function formatAge(ts: number, nowMs: number) {
  const sec = Math.max(0, Math.floor((nowMs - ts) / 1000))
  if (sec < 60) return 'now'
  const min = Math.floor(sec / 60)
  if (min < 60) return `${min}m`
  return `${Math.floor(min / 60)}h`
}

function TopBarClock({ timeFormat, compact }: { timeFormat: '12h' | '24h'; compact: boolean }) {
  const tick = useTick(1000)
  const [now, setNow] = useState(() => new Date())
  useEffect(() => setNow(new Date()), [tick])
  const clockStr = new Intl.DateTimeFormat(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    hour12: timeFormat === '12h',
  }).format(now)
  const dateStr = new Intl.DateTimeFormat(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(now)
  return (
    <>
      <span className="tc-mono">{clockStr}</span>
      {!compact && <span className="text-white/45">· {dateStr}</span>}
    </>
  )
}

function NotificationAge({ ts }: { ts: number }) {
  const tick = useTick(1000)
  const [nowMs, setNowMs] = useState(() => Date.now())
  useEffect(() => setNowMs(Date.now()), [tick])
  return <>{formatAge(ts, nowMs)}</>
}

function LiveClipLabel({
  buffering,
  startedAt,
  fallbackSec,
  compact,
}: {
  buffering: boolean
  startedAt: number
  fallbackSec: number
  compact: boolean
}) {
  const tick = useTick(1000)
  const [nowMs, setNowMs] = useState(() => Date.now())
  useEffect(() => {
    if (buffering && startedAt > 0) setNowMs(Date.now())
  }, [tick, buffering, startedAt])
  if (!buffering) return <>Rec</>
  const sec = startedAt > 0 ? Math.max(0, Math.floor((nowMs - startedAt) / 1000)) : fallbackSec
  const label = `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`
  return <>{compact ? label : `REC ${label}`}</>
}

export function WidgetsTopBar({ compact = false }: { compact?: boolean }) {
  const device = useDeviceShallow((s) => ({
    timeFormat: s.timeFormat,
    obsScene: s.obsScene,
    live: s.live,
    recording: s.recording,
    micMuted: s.micMuted,
    twitchChannel: s.twitchChannel,
    set: s.set,
    openControlCentre: s.openControlCentre,
  }))

  const [history, setHistory] = useState<DeckNotificationItem[]>([])
  const [noteCard, setNoteCard] = useState<DeckNotificationItem | null>(null)
  const [noteExtra, setNoteExtra] = useState(0)
  const [toastItem, setToastItem] = useState<DeckNotificationItem | null>(null)
  const [openHistory, setOpenHistory] = useState(false)
  const [unread, setUnread] = useState(0)
  const [clipBuffering, setClipBuffering] = useState(false)
  const [clipSec, setClipSec] = useState(0)
  const [clipStartedAt, setClipStartedAt] = useState(0)
  const [clipDurationSec, setClipDurationSec] = useState(90)
  const [showClipControls, setShowClipControls] = useState(true)
  const [clipMic, setClipMic] = useState(false)
  const [clipBusy, setClipBusy] = useState(false)
  const nextId = useRef(1)
  const notifWrapRef = useRef<HTMLDivElement>(null)
  const noteTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    if (!openHistory) return
    const onPointerDown = (e: PointerEvent) => {
      if (notifWrapRef.current && !notifWrapRef.current.contains(e.target as Node)) {
        setOpenHistory(false)
      }
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenHistory(false)
    }
    window.addEventListener('pointerdown', onPointerDown, true)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [openHistory])

  const dismissNote = () => {
    if (noteTimerRef.current) clearTimeout(noteTimerRef.current)
    noteTimerRef.current = null
    setNoteCard(null)
    setNoteExtra(0)
  }

  const dismissToast = () => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    toastTimerRef.current = null
    setToastItem(null)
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
        source: detail.source,
        tone: detail.tone || 'info',
        mode: detail.mode || 'quick',
        actionLabel: detail.actionLabel,
        onAction: detail.onAction,
        ts: Date.now(),
      }
      setHistory((prev) => [item, ...prev].slice(0, 16))
      setUnread((u) => u + 1)

      if (item.mode === 'process') {
        if (noteTimerRef.current) clearTimeout(noteTimerRef.current)
        setNoteCard((prev) => {
          if (prev) setNoteExtra((n) => n + 1)
          return item
        })
        noteTimerRef.current = setTimeout(() => {
          setNoteCard(null)
          setNoteExtra(0)
        }, 5500)
      } else {
        if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
        setToastItem(item)
        toastTimerRef.current = setTimeout(() => {
          setToastItem(null)
        }, 2400)
      }
    }
    window.addEventListener('tc-notify', onNotify)
    return () => {
      window.removeEventListener('tc-notify', onNotify)
      if (noteTimerRef.current) clearTimeout(noteTimerRef.current)
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    }
  }, [])

  // Auto-fire Xeneon-style notification cards when live / recording / scene changes
  const prevLiveRef = useRef(device.live)
  const prevRecRef = useRef(device.recording)
  const prevSceneRef = useRef(device.obsScene)
  useEffect(() => {
    if (prevLiveRef.current !== device.live) {
      prevLiveRef.current = device.live
      pushDeckNotification({
        source: 'OBS Broadcast',
        title: device.live ? 'Stream is LIVE' : 'Stream ended',
        body: device.twitchChannel ? `Channel #${device.twitchChannel}` : 'Broadcast status updated',
        tone: device.live ? 'alert' : 'info',
        mode: 'process',
      })
    }
  }, [device.live, device.twitchChannel])

  useEffect(() => {
    if (prevRecRef.current !== device.recording) {
      prevRecRef.current = device.recording
      pushDeckNotification({
        source: 'OBS Recorder',
        title: device.recording ? 'OBS Recording started' : 'OBS Recording saved',
        body: device.recording ? 'Capturing desktop & audio' : 'Saved to recordings folder',
        tone: device.recording ? 'alert' : 'success',
        mode: 'process',
      })
    }
  }, [device.recording])

  useEffect(() => {
    if (prevSceneRef.current && device.obsScene && prevSceneRef.current !== device.obsScene) {
      pushDeckNotification({
        source: 'OBS Studio',
        title: `Scene → ${device.obsScene}`,
        tone: 'info',
        mode: 'quick',
      })
    }
    prevSceneRef.current = device.obsScene
  }, [device.obsScene])

  useEffect(() => {
    let active = true
    const syncClips = async () => {
      try {
        const res = await fetch(`${getApiBase()}/api/clips`, { cache: 'no-store', signal: AbortSignal.timeout(2500) })
        if (!res.ok || !active) return
        const d = await res.json()
        if (!active) return
        setClipBuffering(Boolean(d.buffering))
        setClipSec(Number(d.bufferedSec || 0))
        setClipStartedAt(Number(d.startedAt || 0))
        if (typeof d.maxDurationSec === 'number') setClipDurationSec(d.maxDurationSec)
        if (typeof d.showTopBarControls === 'boolean') setShowClipControls(d.showTopBarControls)
        if (typeof d.includeMic === 'boolean') setClipMic(d.includeMic)
      } catch {}
    }
    const onClipsUpdated = () => void syncClips()
    window.addEventListener('tactile:clips-updated', onClipsUpdated)
    const stopPoll = startVisibilityAwarePoll(syncClips, 3000)
    return () => {
      active = false
      window.removeEventListener('tactile:clips-updated', onClipsUpdated)
      stopPoll()
    }
  }, [])

  const [clipSaveBusy, setClipSaveBusy] = useState(false)

  const toggleTopRecording = async () => {
    if (clipBusy) return
    setClipBusy(true)
    try {
      const res = await fetch(`${getApiBase()}/api/clips/buffer`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: clipBuffering ? 'stop' : 'start', includeMic: clipMic }),
        signal: AbortSignal.timeout(15000),
      })
      const d = await res.json().catch(() => null)
      if (!res.ok || !d || d.ok === false) {
        pushDeckNotification({
          source: 'Replay Buffer',
          title: 'Recorder error',
          body: String(d?.error || `HTTP ${res.status}`),
          tone: 'alert',
        })
        return
      }
      setClipBuffering(Boolean(d.buffering))
      setClipStartedAt(Number(d.startedAt || 0))
      if (typeof d.includeMic === 'boolean') setClipMic(d.includeMic)
      window.dispatchEvent(new Event('tactile:clips-updated'))
      pushDeckNotification({
        source: 'Replay Buffer',
        title: d.buffering ? 'Recording started' : 'Recording stopped',
        tone: d.buffering ? 'success' : 'info',
      })
    } catch (err) {
      pushDeckNotification({
        source: 'Replay Buffer',
        title: 'Recorder unreachable',
        body: err instanceof Error ? err.message : 'Request failed',
        tone: 'alert',
      })
    } finally {
      setClipBusy(false)
    }
  }

  const toggleTopMic = async () => {
    const prev = clipMic
    const next = !prev
    setClipMic(next)
    try {
      const res = await fetch(`${getApiBase()}/api/clips/mic`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ includeMic: next }),
        signal: AbortSignal.timeout(12000),
      })
      const d = await res.json().catch(() => null)
      if (!res.ok || !d || d.ok === false) {
        setClipMic(prev)
        pushDeckNotification({
          source: 'Replay Mic',
          title: 'Mic toggle failed',
          body: String(d?.error || `HTTP ${res.status}`),
          tone: 'alert',
        })
        return
      }
      if (typeof d.includeMic === 'boolean') setClipMic(d.includeMic)
      if (typeof d.startedAt === 'number') setClipStartedAt(d.startedAt)
      window.dispatchEvent(new Event('tactile:clips-updated'))
      pushDeckNotification({
        source: 'Replay Mic',
        title: next ? 'Recording Mic ON' : 'Recording Mic OFF',
        tone: 'info',
      })
    } catch {
      setClipMic(prev)
      pushDeckNotification({
        source: 'Replay Mic',
        title: 'Mic toggle failed',
        body: 'Server unreachable',
        tone: 'alert',
      })
    }
  }

  const noteTone = TONE_STYLE[noteCard?.tone || 'info']
  const toastTone = TONE_STYLE[toastItem?.tone || 'info']

  return (
    <>
      <div
        className={cn(
          'relative z-20 grid shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-2.5 rounded-2xl border px-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]',
          compact ? 'mb-2 h-[44px]' : 'mb-3 h-[48px]',
        )}
        style={{
          background: 'var(--tc-topbar-bg, rgba(14,17,24,0.96))',
          borderColor: 'var(--tc-topbar-border, rgba(255,255,255,0.08))',
        }}
      >
        {/* Left: Home + Active Stream / Recording / Mic Status Badges */}
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            aria-label="Return to Home"
            onClick={() => device.set({ homeScreen: true, displayMode: false })}
            className="flex h-8 shrink-0 items-center gap-1.5 rounded-xl border border-white/[0.08] bg-white/[0.04] px-2.5 text-xs font-semibold text-white/85 transition-[background-color,border-color,color] duration-150 hover:border-white/20 hover:bg-white/[0.1] hover:text-white"
          >
            <Home aria-hidden="true" className="size-3.5 text-[var(--tc-accent,#46d4bb)]" />
            <span translate="no" className={compact ? 'text-[11px]' : 'hidden sm:inline'}>Home</span>
          </button>
          {device.live && (
            <span className="flex shrink-0 items-center gap-1 rounded-full bg-[#f04545]/20 px-2 py-0.5 text-[10px] font-bold text-[#ff7b7b]">
              <Radio aria-hidden="true" className="size-2.5" />
              LIVE
            </span>
          )}
          {device.recording && (
            <span className="flex shrink-0 items-center gap-1 rounded-full bg-[#f04545]/18 px-2 py-0.5 text-[10px] font-bold text-[#ff8a8a]">
              <span aria-hidden="true" className="size-1.5 rounded-full bg-[#f04545]" />
              REC
            </span>
          )}
          {device.micMuted && (
            <span className="flex shrink-0 items-center gap-1 rounded-full bg-[#f2b53a]/15 px-2 py-0.5 text-[10px] font-bold text-[#f2b53a]">
              <MicOff aria-hidden="true" className="size-2.5" />
              {!compact && 'MIC'}
            </span>
          )}
        </div>

        {/* Center: Clock & Notification Bell Pill */}
        <div ref={notifWrapRef} className="relative flex items-center justify-center">
          <button
            type="button"
            aria-expanded={openHistory}
            aria-label="Toggle notifications"
            onClick={() => {
              setUnread(0)
              setOpenHistory((v) => !v)
            }}
            className="flex h-8 items-center gap-2 rounded-full border border-white/[0.09] bg-white/[0.05] px-3 text-xs font-semibold text-white/90 transition-[background-color,border-color] duration-150 hover:border-white/20 hover:bg-white/[0.1]"
          >
            <Bell aria-hidden="true" className="size-3.5" style={{ color: 'var(--tc-accent, #46d4bb)' }} />
            <TopBarClock timeFormat={device.timeFormat} compact={compact} />
            {unread > 0 && (
              <span
                className="rounded-full px-1.5 py-0.5 text-[10px] font-extrabold leading-none text-[#071c18]"
                style={{ backgroundColor: 'var(--tc-accent, #46d4bb)' }}
              >
                {unread}
              </span>
            )}
          </button>

          {/* Notification Center Drawer */}
          {openHistory && (
            <div
              role="region"
              aria-label="Notifications"
              className="tc-note-in overscroll-contain absolute top-11 z-40 w-[min(360px,88vw)] rounded-2xl border border-white/12 bg-[#10131b] p-3 shadow-[0_24px_60px_rgba(0,0,0,0.72)]"
            >
              <div className="mb-[8px] flex items-center justify-between px-[4px]">
                <div className="flex items-center gap-[6px]">
                  <Bell className="size-[12px]" style={{ color: 'var(--tc-accent, #46d4bb)' }} />
                  <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-white/60">
                    Notifications
                  </span>
                  {history.length > 0 && (
                    <span className="rounded-full bg-white/[0.08] px-[6px] py-[1px] text-[10px] font-semibold text-white/60">
                      {history.length}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-[10px]">
                  {history.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setHistory([])}
                      className="text-[11px] font-semibold text-white/50 hover:text-white"
                    >
                      Clear all
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setOpenHistory(false)}
                    aria-label="Close notifications"
                    className="rounded-full p-[3px] text-white/50 hover:bg-white/10 hover:text-white"
                  >
                    <X className="size-[13px]" />
                  </button>
                </div>
              </div>
              {history.length === 0 ? (
                <div className="py-[18px] text-center text-[12px] text-white/40">No recent notifications</div>
              ) : (
                <div className="flex max-h-[260px] flex-col gap-[6px] overflow-y-auto pr-[2px]">
                  {history.map((item) => {
                    const st = TONE_STYLE[item.tone || 'info']
                    return (
                      <div
                        key={item.id}
                        className="flex items-start gap-[10px] rounded-[12px] border border-white/[0.05] bg-white/[0.04] px-[10px] py-[8px]"
                      >
                        <div className={cn('mt-[1px] flex size-[26px] shrink-0 items-center justify-center rounded-full border', st.badge)}>
                          <ToneIcon tone={item.tone || 'info'} className="size-[13px]" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-[6px]">
                            <span className="truncate text-[12px] font-bold text-white">{item.title}</span>
                            <span className="shrink-0 text-[10px] tabular-nums text-white/40">
                              <NotificationAge ts={item.ts} />
                            </span>
                          </div>
                          {item.body && <div className="mt-[1px] truncate text-[11px] text-white/55">{item.body}</div>}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right: Fast Rec (+ Mic & Quick Clip when recording) + Control Centre */}
        <div className="flex shrink-0 items-center justify-end gap-1.5">
          {showClipControls && (
            <>
              <button
                type="button"
                disabled={clipBusy}
                aria-pressed={clipBuffering}
                aria-label={clipBuffering ? 'Stop replay recording' : 'Start replay recording'}
                onClick={() => void toggleTopRecording()}
                className={cn(
                  'flex h-8 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-semibold transition-colors disabled:opacity-60',
                  clipBuffering
                    ? 'border-[#f04545]/50 bg-[#f04545]/20 text-[#ff8a8a] hover:bg-[#f04545]/30'
                    : 'border-white/[0.08] bg-white/[0.05] text-white/85 hover:border-[#46d4bb]/40 hover:text-[#46d4bb]',
                )}
                title={clipBuffering ? 'Stop recording' : 'Start instant replay recording'}
              >
                <Circle aria-hidden="true" className={cn('size-2.5 fill-current', clipBuffering ? 'text-[#f04545]' : 'text-white/55')} />
                <span className="tc-mono">
                  <LiveClipLabel buffering={clipBuffering} startedAt={clipStartedAt} fallbackSec={clipSec} compact={compact} />
                </span>
              </button>
              {clipBuffering && (
                <>
                  <button
                    type="button"
                    aria-pressed={clipMic}
                    aria-label={clipMic ? 'Mute recording microphone' : 'Enable recording microphone'}
                    onClick={() => void toggleTopMic()}
                    className={cn(
                      'flex h-8 items-center gap-1 rounded-xl border px-2 text-xs font-semibold transition-colors',
                      clipMic
                        ? 'border-[#46d4bb]/35 bg-[#46d4bb]/15 text-[#46d4bb] hover:bg-[#46d4bb]/25'
                        : 'border-white/[0.08] bg-white/[0.05] text-white/55 hover:text-white',
                    )}
                    title={clipMic ? 'Mic included in recording (click to mute)' : 'Mic muted in recording (click to enable)'}
                  >
                    {clipMic ? <Mic aria-hidden="true" className="size-3.5" /> : <MicOff aria-hidden="true" className="size-3.5" />}
                    {!compact && <span>{clipMic ? 'Mic' : 'Muted'}</span>}
                  </button>
                  {!compact && (
                    <button
                      type="button"
                      disabled={clipSaveBusy}
                      onClick={() => {
                        if (clipSaveBusy) return
                        setClipSaveBusy(true)
                        void fetch(`${getApiBase()}/api/clips/save`, {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ durationSec: clipDurationSec, mode: 'auto' }),
                          signal: AbortSignal.timeout(18000),
                        })
                          .then(async (r) => {
                            const d = await r.json().catch(() => null)
                            return { ok: r.ok, status: r.status, d }
                          })
                          .then(({ ok, status, d }) => {
                            window.dispatchEvent(new Event('tactile:clips-updated'))
                            const durLabel = clipDurationSec >= 60
                              ? `${Math.floor(clipDurationSec / 60)}m${clipDurationSec % 60 ? ` ${clipDurationSec % 60}s` : ''}`
                              : `${clipDurationSec}s`
                            if (ok && d?.ok) {
                              pushDeckNotification({
                                source: 'Replay Buffer',
                                title: `Clipped ${durLabel}`,
                                body: d.clip?.name || 'Saved to clips library',
                                tone: 'success',
                                mode: 'process',
                              })
                            } else {
                              pushDeckNotification({
                                source: 'Replay Buffer',
                                title: 'Clip failed',
                                body: String(d?.error || `HTTP ${status}`),
                                tone: 'alert',
                              })
                            }
                          })
                          .catch(() => {
                            pushDeckNotification({
                              source: 'Replay Buffer',
                              title: 'Clip failed',
                              body: 'Server unreachable or timed out',
                              tone: 'alert',
                            })
                          })
                          .finally(() => setClipSaveBusy(false))
                      }}
                      className="flex h-8 items-center gap-1.5 rounded-xl border border-white/[0.08] bg-white/[0.05] px-3 text-xs font-semibold text-white/85 transition-colors hover:border-[#3fd07a]/40 hover:bg-[#3fd07a]/15 hover:text-[#3fd07a] disabled:opacity-60"
                      title={`Quick Clip (${clipDurationSec}s)`}
                    >
                      <Scissors aria-hidden="true" className="size-3.5" />
                      <span>{clipSaveBusy ? 'Saving…' : 'Clip'}</span>
                    </button>
                  )}
                </>
              )}
            </>
          )}
          <button
            type="button"
            onClick={device.openControlCentre}
            aria-label="Open Control Centre"
            className="flex size-8 items-center justify-center rounded-xl border border-white/[0.08] bg-white/[0.05] text-white/80 transition-colors hover:border-white/20 hover:bg-white/[0.14] hover:text-white"
          >
            <SlidersHorizontal aria-hidden="true" className="size-3.5" />
          </button>
        </div>
      </div>

      {/* Xeneon-style #note Overlay Card for process/high-priority notifications */}
      {noteCard && (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-[16px]"
          onClick={dismissNote}
        >
          <div
            role="alertdialog"
            aria-label={noteCard.title}
            onClick={(e) => e.stopPropagation()}
            className={cn(
              'tc-note-in flex w-[min(560px,92%)] flex-col gap-[14px] rounded-[20px] border p-[20px_24px] text-left text-white',
              noteTone.card,
            )}
          >
            <div className={cn('flex items-center gap-[8px] text-[12px] font-bold uppercase tracking-[0.08em]', noteTone.head)}>
              <ToneIcon tone={noteCard.tone || 'info'} className="size-[15px]" />
              <span>{noteCard.source || 'TACTILE'}</span>
              {noteExtra > 0 && (
                <span className="ml-auto rounded-full bg-white/10 px-[8px] py-[2px] text-[11px] font-semibold text-white/75">
                  +{noteExtra} more
                </span>
              )}
            </div>
            <div className="flex items-start gap-[16px]">
              <div className={cn('flex size-[52px] shrink-0 items-center justify-center rounded-full border', noteTone.badge)}>
                <ToneIcon tone={noteCard.tone || 'info'} className="size-[24px]" />
              </div>
              <div className="min-w-0 flex-1">
                <b className="block text-[18px] font-bold leading-tight text-white">{noteCard.title}</b>
                {noteCard.body && (
                  <p className="mt-[4px] line-clamp-3 text-[14px] leading-snug text-white/75">{noteCard.body}</p>
                )}
              </div>
            </div>
            <div className="flex items-center gap-[10px]">
              {noteCard.actionLabel && noteCard.onAction && (
                <button
                  type="button"
                  onClick={() => {
                    noteCard.onAction?.()
                    dismissNote()
                  }}
                  className={cn('rounded-full px-[18px] py-[8px] text-[13px] font-bold transition-colors', noteTone.pill)}
                >
                  {noteCard.actionLabel}
                </button>
              )}
              <button
                type="button"
                onClick={dismissNote}
                className="rounded-full bg-white/10 px-[18px] py-[8px] text-[13px] font-semibold text-white/85 transition-colors hover:bg-white/18"
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Xeneon-style #toast Pill for quick notifications */}
      {toastItem && !noteCard && (
        <button
          type="button"
          aria-live="polite"
          onClick={dismissToast}
          className={cn(
            'tc-toast-in fixed bottom-5 left-1/2 z-50 flex max-w-[90%] items-center gap-2 rounded-full border px-4 py-2.5 text-xs font-semibold text-white shadow-[0_12px_32px_rgba(0,0,0,0.5)]',
            toastTone.card,
          )}
        >
          <ToneIcon tone={toastItem.tone || 'info'} className={cn('size-4 shrink-0', toastTone.text)} />
          <span className="truncate">{toastItem.title}</span>
          {toastItem.body && <span className="truncate text-xs text-white/60">· {toastItem.body}</span>}
        </button>
      )}
    </>
  )
}
