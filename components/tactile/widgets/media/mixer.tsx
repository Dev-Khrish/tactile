'use client'

import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { ChevronDown, Gamepad2, Headphones, Mic, Music, RotateCcw, Volume2, VolumeX } from 'lucide-react'
import { Widget, WidgetHeader, RoundButton } from '../../ui'
import { useDevice } from '../../store'
import { getApiCandidates } from '@/lib/api'

type Channel = {
  key: string
  name: string
  sub: string
  color: string
  icon: React.ComponentType<{ className?: string }>
  volume: number
  muted: boolean
  peak: number
}

type MixerSession = {
  key: string
  name: string
  volume: number
  muted: boolean
  peak: number
}

function iconForSession(key: string) {
  if (key.includes('spotify') || key.includes('music')) return { icon: Music, color: '#1ed760' }
  if (key.includes('discord')) return { icon: Gamepad2, color: '#5865f2' }
  if (key.includes('chrome') || key.includes('brave') || key.includes('msedge') || key.includes('firefox')) {
    return { icon: Headphones, color: '#f2812f' }
  }
  return { icon: Gamepad2, color: '#3fd07a' }
}

const BARS_MASK = 'repeating-linear-gradient(90deg,#000 0 4px,transparent 4px 8px)'

function Meter({
  color,
  value,
  level,
  onChange,
  label,
}: {
  color: string
  value: number
  level: number
  label: string
  onChange: (v: number) => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const dragging = useRef(false)

  const update = (e: PointerEvent<HTMLDivElement>) => {
    const rect = ref.current!.getBoundingClientRect()
    const v = Math.round(Math.min(100, Math.max(0, ((e.clientX - rect.left) / rect.width) * 100)))
    onChange(v)
  }

  return (
    <div
      ref={ref}
      role="slider"
      aria-label={`${label} volume`}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value}
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight' || e.key === 'ArrowUp') onChange(Math.min(100, value + 2))
        if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') onChange(Math.max(0, value - 2))
        if (e.key === 'Home') onChange(0)
        if (e.key === 'End') onChange(100)
      }}
      onPointerDown={(e) => {
        dragging.current = true
        e.currentTarget.setPointerCapture(e.pointerId)
        update(e)
      }}
      onPointerMove={(e) => dragging.current && update(e)}
      onPointerUp={() => (dragging.current = false)}
      className="group relative h-[48px] min-w-[44px] flex-1 cursor-pointer touch-none rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-white/70"
    >
      <div className="absolute inset-x-0 top-[10px] h-[40px]" style={{ WebkitMaskImage: BARS_MASK, maskImage: BARS_MASK }}>
        <div className="absolute inset-0 bg-white/[0.09]" />
        <div className="absolute inset-y-0 left-0" style={{ width: `${value}%`, background: color, opacity: 0.32 }} />
        <div
          className="absolute inset-y-0 left-0 transition-[width] duration-100"
          style={{
            width: `${Math.min(level, value)}%`,
            background: `linear-gradient(90deg, ${color} 0%, ${color} 55%, ${color}99 100%)`,
          }}
        />
      </div>
      <div
        className="absolute top-[2px] h-[56px] w-[4px] -translate-x-1/2 rounded-full bg-white shadow-[0_0_8px_rgba(255,255,255,0.45)]"
        style={{ left: `${value}%` }}
      />
    </div>
  )
}

export function MixerWidget() {
  const { masterVolume, set, micMuted } = useDevice()
  const [live, setLive] = useState(false)
  const [outputName, setOutputName] = useState('Speakers')
  const [masterMuted, setMasterMuted] = useState(false)
  const [masterPeak, setMasterPeak] = useState(0)
  const [hasMic, setHasMic] = useState(true)
  const [micVolume, setMicVolume] = useState(86)
  const [micPeak, setMicPeak] = useState(0)
  const [sessions, setSessions] = useState<MixerSession[]>([])
  const [menu, setMenu] = useState(false)
  const apiBaseRef = useRef('')
  const sendTimerRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map())
  const pendingUntilRef = useRef<Map<string, number>>(new Map())

  const isPending = (key: string) => (pendingUntilRef.current.get(key) ?? 0) > Date.now()

  const fetchMixer = async () => {
    for (const base of getApiCandidates()) {
      try {
        const res = await fetch(`${base}/api/mixer`, {
          cache: 'no-store',
          signal: AbortSignal.timeout(4000),
        })
        if (!res.ok) continue
        const data = await res.json()
        apiBaseRef.current = base
        if (data?.live) {
          setLive(true)
          if (data.outputName) setOutputName(String(data.outputName))
          if (!isPending('master')) {
            if (typeof data.masterVolume === 'number') set({ masterVolume: data.masterVolume })
            setMasterMuted(Boolean(data.masterMuted))
          }
          setMasterPeak(Number(data.masterPeak || 0))
          setHasMic(Boolean(data.hasMic))
          if (!isPending('mic')) {
            if (typeof data.micVolume === 'number') setMicVolume(data.micVolume)
            set({ micMuted: Boolean(data.micMuted) })
          }
          setMicPeak(Number(data.micPeak || 0))
          const incoming: MixerSession[] = Array.isArray(data.sessions) ? data.sessions : []
          setSessions((prev) =>
            incoming.map((item) => {
              if (isPending(item.key)) {
                const existing = prev.find((p) => p.key === item.key)
                if (existing) return { ...item, volume: existing.volume, muted: existing.muted }
              }
              return item
            }),
          )
          return
        } else {
          setLive(false)
          return
        }
      } catch {}
    }
  }

  useEffect(() => {
    void fetchMixer()
    const id = setInterval(() => void fetchMixer(), 1500)
    const onReconnect = () => void fetchMixer()
    window.addEventListener('tactile:reconnect', onReconnect)
    return () => {
      clearInterval(id)
      window.removeEventListener('tactile:reconnect', onReconnect)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const pushMixer = (target: string, patch: { volume?: number; muted?: boolean }) => {
    pendingUntilRef.current.set(target, Date.now() + 1800)
    const timerKey = `${target}:${patch.volume !== undefined ? 'v' : 'm'}`
    const prev = sendTimerRef.current.get(timerKey)
    if (prev) clearTimeout(prev)
    const timer = setTimeout(() => {
      const base = apiBaseRef.current || getApiCandidates()[0]
      void fetch(`${base}/api/mixer/set`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ target, ...patch }),
      }).catch(() => {})
    }, 35)
    sendTimerRef.current.set(timerKey, timer)
  }

  const changeVolume = (key: string, v: number) => {
    if (key === 'master') {
      set({ masterVolume: v })
      pushMixer('master', { volume: v })
    } else if (key === 'mic') {
      setMicVolume(v)
      pushMixer('mic', { volume: v })
    } else {
      setSessions((prev) => prev.map((s) => (s.key === key ? { ...s, volume: v } : s)))
      pushMixer(key, { volume: v })
    }
  }

  const toggleMute = (key: string, nextMuted: boolean) => {
    if (key === 'master') {
      setMasterMuted(nextMuted)
      pushMixer('master', { muted: nextMuted })
    } else if (key === 'mic') {
      set({ micMuted: nextMuted })
      pushMixer('mic', { muted: nextMuted })
    } else {
      setSessions((prev) => prev.map((s) => (s.key === key ? { ...s, muted: nextMuted } : s)))
      pushMixer(key, { muted: nextMuted })
    }
  }

  const channels: Channel[] = [
    {
      key: 'master',
      name: 'Master',
      sub: outputName,
      color: '#e8e9ec',
      icon: Volume2,
      volume: masterVolume,
      muted: masterMuted,
      peak: masterPeak,
    },
    ...sessions.map((s) => {
      const style = iconForSession(s.key)
      return {
        key: s.key,
        name: s.name,
        sub: 'Active app',
        color: style.color,
        icon: style.icon,
        volume: s.volume,
        muted: s.muted,
        peak: s.peak,
      }
    }),
    ...(hasMic
      ? [
          {
            key: 'mic',
            name: 'Mic',
            sub: 'Default input',
            color: '#f2b53a',
            icon: Mic,
            volume: micVolume,
            muted: micMuted,
            peak: micPeak,
          },
        ]
      : []),
  ]

  return (
    <Widget className="flex flex-col p-[clamp(14px,2cqw,26px)]">
      <div className="relative">
        <WidgetHeader
          icon={<Headphones />}
          label={live ? 'Windows Mixer · Live' : 'Speakers'}
          dot={live}
          title={
            <button
              type="button"
              onClick={() => setMenu((m) => !m)}
              className="flex max-w-full items-center gap-[10px] truncate text-left"
              aria-haspopup="listbox"
              aria-expanded={menu}
            >
              <span className="truncate">{outputName}</span>
              <ChevronDown className="size-[18px] shrink-0 text-white/50" />
            </button>
          }
          right={
            <RoundButton label="Refresh mixer" onClick={() => void fetchMixer()} className="bg-transparent">
              <RotateCcw />
            </RoundButton>
          }
        />
        {menu && (
          <div className="absolute left-[70px] top-[70px] z-20 w-[min(380px,calc(100%-80px))] rounded-[20px] border border-white/10 bg-[#1d1e25] p-[14px] text-[14px] text-white/75 shadow-2xl">
            <div className="font-semibold text-white">Active Output</div>
            <div className="mt-[4px] text-white/55">{outputName}</div>
            <button
              type="button"
              onClick={() => setMenu(false)}
              className="mt-[12px] w-full rounded-[12px] bg-white/10 py-[8px] text-[13px] font-semibold text-white"
            >
              Close
            </button>
          </div>
        )}
      </div>

      <div className="tc-noscroll mt-[18px] flex min-h-0 flex-1 flex-col gap-[8px] overflow-y-auto">
        {channels.map((c) => {
          const Icon = c.icon
          const level = c.muted ? 0 : Math.min(c.volume, Math.max(c.peak, c.volume * 0.15))
          return (
            <div key={c.key} className="flex min-h-[60px] min-w-0 items-center gap-[clamp(6px,1.2cqw,12px)] rounded-[16px] border border-white/[0.045] bg-white/[0.025] px-[10px] py-[8px]">
              <span className="flex size-[40px] shrink-0 items-center justify-center rounded-[12px] bg-white/[0.055] @max-[380px]:size-[34px] [&_svg]:size-[18px]" style={{ color: c.color }}>
                <Icon />
              </span>
              <div className="w-[clamp(74px,22cqw,128px)] shrink-0">
                <div className="truncate text-[clamp(14px,2cqw,18px)] font-bold leading-none">{c.name}</div>
                <div className="mt-[4px] truncate text-[11px] leading-none text-white/40">{c.muted ? 'Muted' : c.sub}</div>
              </div>
              <Meter color={c.color} value={c.volume} level={level} label={c.name} onChange={(v) => changeVolume(c.key, v)} />
              <button
                type="button"
                aria-label={`${c.muted ? 'Unmute' : 'Mute'} ${c.name}`}
                aria-pressed={c.muted}
                onClick={() => toggleMute(c.key, !c.muted)}
                className="flex size-[32px] shrink-0 items-center justify-center rounded-full text-white/45 transition-colors hover:bg-white/[0.08] hover:text-white aria-pressed:text-[#f0807a]"
              >
                {c.muted ? <VolumeX className="size-[15px]" /> : <Volume2 className="size-[15px]" />}
              </button>
              <div className="w-[32px] shrink-0 text-right text-[15px] font-semibold tabular-nums text-white/80">{c.volume}</div>
            </div>
          )
        })}
      </div>
    </Widget>
  )
}
