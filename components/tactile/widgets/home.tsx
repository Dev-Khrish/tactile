'use client'

import { useEffect, useState } from 'react'
import {
  AlignLeft,
  ArrowUpRight,
  CalendarDays,
  Clock,
  CloudSun,
  Cpu,
  HardDrive,
  LayoutGrid,
  ListChecks,
  MemoryStick,
  Music2,
  Users,
  Video,
} from 'lucide-react'
import { getApiCandidates, startVisibilityAwarePoll } from '@/lib/api'
import { Widget, useTick } from '../ui'
import { LAYOUTS, useDeviceShallow } from '../store'

function HomeClock({ timezone, timeFormat }: { timezone: string; timeFormat: '12h' | '24h' }) {
  const tick = useTick(1000)
  const [now, setNow] = useState<Date | null>(null)
  useEffect(() => setNow(new Date()), [tick])
  const tzOpt = timezone && timezone !== 'auto' ? { timeZone: timezone } : {}
  const hour12 = timeFormat === '12h'
  const time = now?.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12, ...tzOpt }) ?? '--:--'
  const date = now?.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long', ...tzOpt }) ?? 'Welcome home'
  return (
    <>
      <p className="text-balance text-sm font-medium tracking-[0.03em] text-white/75 sm:text-base">{date}</p>
      <h1 className="tc-mono mt-1 text-[clamp(44px,8.5cqw,124px)] font-medium leading-[0.92] tracking-[-0.06em] text-white drop-shadow-[0_8px_32px_rgba(0,0,0,0.45)]">
        {time}
      </h1>
    </>
  )
}

export function HomeWidget() {
  const [weather, setWeather] = useState<{ temp: number; condition: string; place: string } | null>(null)
  const [sys, setSys] = useState<{
    cpuPct: number
    ramUsedGb: number
    ramTotalGb: number
    ramPct: number
    diskPct: number
    uptimeHours: number
    hostname?: string
  } | null>(null)
  const { set, openControlCentre, wallpaper, slots, layout, location, timezone, timeFormat } = useDeviceShallow((s) => ({
    set: s.set,
    openControlCentre: s.openControlCentre,
    wallpaper: s.wallpaper,
    slots: s.slots,
    layout: s.layout,
    location: s.location,
    timezone: s.timezone,
    timeFormat: s.timeFormat,
  }))

  useEffect(() => {
    let cancelled = false
    const loadWeather = async () => {
      for (const base of getApiCandidates()) {
        try {
          const res = await fetch(`${base}/api/weather?place=${encodeURIComponent(location || 'auto')}`, {
            cache: 'no-store',
            signal: AbortSignal.timeout(4500),
          })
          if (!res.ok) continue
          const data = await res.json()
          if (!cancelled && data?.ok) {
            setWeather({ temp: data.temp, condition: data.condition, place: data.place })
          }
          break
        } catch {}
      }
    }
    const stopWeatherPoll = startVisibilityAwarePoll(loadWeather, 300000)
    return () => {
      cancelled = true
      stopWeatherPoll()
    }
  }, [location])

  useEffect(() => {
    let cancelled = false
    const loadSys = async () => {
      for (const base of getApiCandidates()) {
        try {
          const res = await fetch(`${base}/api/system`, { cache: 'no-store', signal: AbortSignal.timeout(3500) })
          if (!res.ok) continue
          const data = await res.json()
          if (!cancelled && data?.ok) setSys(data)
          break
        } catch {}
      }
    }
    const stopSysPoll = startVisibilityAwarePoll(loadSys, 3000)
    return () => {
      cancelled = true
      stopSysPoll()
    }
  }, [])

  const shortcuts = [
    { name: 'OBS Studio', icon: Video, color: '#e8e9ec', widget: 'obs' as const },
    { name: 'Spotify', icon: Music2, color: '#1ed760', widget: 'spotify' as const },
    { name: 'Mixer', icon: LayoutGrid, color: '#f2b53a', widget: 'mixer' as const },
    { name: 'Calendar', icon: CalendarDays, color: '#8e9cff', widget: 'calendar' as const },
    { name: 'To-do', icon: ListChecks, color: '#46d4bb', widget: 'todo' as const },
    { name: 'Clock', icon: Clock, color: '#b9bcc4', widget: 'clock' as const },
    { name: 'News', icon: AlignLeft, color: '#ff884d', widget: 'hackernews' as const },
  ]

  return (
    <Widget className="relative flex flex-col justify-between !border-white/[0.08] !bg-[#0b0d13] p-[clamp(16px,2.2cqw,40px)]">
      <div className="absolute inset-0" aria-hidden="true">
        <video
          src={wallpaper === 'aurora' ? '/assets/aurora-loop.mp4' : '/assets/earth-loop.mp4'}
          poster={wallpaper === 'aurora' ? '/assets/aurora-backdrop.webp' : '/assets/earth.jpg'}
          autoPlay
          loop
          muted
          playsInline
          preload="auto"
          className="size-full object-cover motion-reduce:hidden"
        />
        <img
          src={wallpaper === 'aurora' ? '/assets/aurora-backdrop.webp' : '/assets/earth.jpg'}
          alt=""
          className="hidden size-full object-cover motion-reduce:block"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#07090f]/90 via-[#07090f]/45 to-[#07090f]/80" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#07090f]/85 via-transparent to-black/30" />
      </div>

      {/* Top console header */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 text-xs font-semibold tracking-[0.14em] text-white/85">
          <span aria-hidden="true" className="size-2 rounded-full bg-[#46d4bb] shadow-[0_0_12px_#46d4bb]" />
          <span translate="no">TACTILE</span>
          <span className="font-normal tracking-normal text-white/45">· Studio Console</span>
        </div>

        <nav aria-label="Home mode navigation" className="flex items-center gap-1 rounded-full border border-white/10 bg-[#0d1018]/90 p-1 backdrop-blur-md">
          <button
            type="button"
            aria-pressed="true"
            onClick={() => set({ homeScreen: true })}
            className="rounded-full bg-[#46d4bb] px-4 py-1.5 text-xs font-bold text-[#071c18] transition-colors"
          >
            Home
          </button>
          <button
            type="button"
            onClick={() => set({ homeScreen: false, controlCentre: false })}
            className="rounded-full px-4 py-1.5 text-xs font-semibold text-white/75 transition-colors hover:bg-white/10 hover:text-white"
          >
            Widgets
          </button>
          <button
            type="button"
            onClick={() => set({ wallpaper: wallpaper === 'aurora' ? 'earth' : 'aurora' })}
            className="hidden rounded-full px-4 py-1.5 text-xs font-semibold text-white/75 transition-colors hover:bg-white/10 hover:text-white sm:inline-flex"
          >
            Wallpaper
          </button>
          <button
            type="button"
            onClick={() => {
              set({ controlCentreSection: 'settings' })
              openControlCentre()
            }}
            className="rounded-full px-4 py-1.5 text-xs font-semibold text-white/75 transition-colors hover:bg-white/10 hover:text-white"
          >
            Settings
          </button>
        </nav>

        <div aria-live="polite" className="hidden items-center gap-2 rounded-full border border-white/10 bg-[#0d1018]/85 px-3 py-1.5 text-xs text-white/75 lg:flex">
          <span aria-hidden="true" className="size-1.5 rounded-full bg-[#46d4bb]" />
          All systems ready
        </div>
      </div>

      {/* Main studio hero + quick launch */}
      <div className="tc-noscroll relative z-10 my-auto flex min-h-0 flex-col justify-between gap-6 overflow-y-auto py-4 @min-[1050px]:flex-row @min-[1050px]:items-center @min-[1050px]:gap-10 @min-[1050px]:overflow-hidden">
        <div className="min-w-0 flex-1">
          <HomeClock timezone={timezone} timeFormat={timeFormat} />
          <div className="mt-4 flex items-center gap-2.5 text-sm text-white/70">
            <CloudSun aria-hidden="true" className="size-[18px] shrink-0 text-[#f2ca77]" />
            <span className="truncate">
              {weather ? `${weather.condition} · ${weather.temp}° · ${weather.place}` : 'Clear skies · Your space is ready'}
            </span>
          </div>
          {sys && (
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <span className="tc-mono flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#0d1018]/75 px-3 py-1.5 text-xs font-semibold text-white/85 backdrop-blur-md">
                <Cpu aria-hidden="true" className="size-3.5 text-[#46d4bb]" />
                CPU {sys.cpuPct}%
              </span>
              <span className="tc-mono flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#0d1018]/75 px-3 py-1.5 text-xs font-semibold text-white/85 backdrop-blur-md">
                <MemoryStick aria-hidden="true" className="size-3.5 text-[#4d8bff]" />
                RAM {sys.ramUsedGb}/{sys.ramTotalGb}&nbsp;GB
              </span>
              <span className="tc-mono flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#0d1018]/75 px-3 py-1.5 text-xs font-semibold text-white/85 backdrop-blur-md">
                <HardDrive aria-hidden="true" className="size-3.5 text-[#f2b53a]" />
                C: {sys.diskPct}% · {sys.uptimeHours}h up
              </span>
            </div>
          )}
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => set({ homeScreen: false, controlCentre: false })}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#46d4bb] px-5 py-2.5 text-sm font-bold text-[#071c18] transition-[background-color,transform] duration-150 hover:bg-[#5ce0c8] active:scale-[0.98]"
            >
              Open Workspace
              <ArrowUpRight aria-hidden="true" className="size-4" />
            </button>
            <button
              type="button"
              onClick={openControlCentre}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-white/15 bg-white/[0.07] px-5 py-2.5 text-sm font-semibold text-white backdrop-blur-md transition-[background-color,border-color] duration-150 hover:border-white/25 hover:bg-white/[0.13]"
            >
              Control Centre
            </button>
          </div>
        </div>

        <div className="grid w-full shrink-0 grid-cols-3 gap-2.5 sm:grid-cols-4 @min-[1050px]:w-[min(42%,480px)] @min-[1050px]:grid-cols-4 @min-[1050px]:gap-3">
          {shortcuts.map(({ name, icon: Icon, color, widget }) => (
            <button
              key={name}
              type="button"
              aria-label={`Open ${name} widget`}
              onClick={() => {
                const visibleCols = LAYOUTS.find((l) => l.id === layout)?.cols.length ?? 1
                const existing = slots.indexOf(widget)
                if (layout !== 'full' && existing !== -1 && existing < visibleCols) {
                  set({ homeScreen: false, activeSlot: existing })
                } else {
                  const nextSlots = [...slots]
                  if (existing > 0) nextSlots[existing] = nextSlots[0] ?? null
                  nextSlots[0] = widget
                  set({ homeScreen: false, slots: nextSlots, activeSlot: 0 })
                }
              }}
              className="group flex aspect-square min-h-[76px] flex-col items-center justify-center gap-2 rounded-2xl border border-white/10 bg-[#0d1018]/85 p-2 text-white/80 backdrop-blur-md transition-[background-color,border-color,transform] duration-150 hover:border-white/25 hover:bg-[#151a26] hover:text-white active:scale-[0.97]"
            >
              <Icon aria-hidden="true" className="size-6 transition-transform duration-150 group-hover:scale-110 sm:size-7" style={{ color }} />
              <span className="max-w-full truncate text-xs font-semibold">{name}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Footer hint */}
      <div className="relative z-10 hidden items-center justify-between text-xs text-white/45 sm:flex">
        <span>Swipe down from top to open Control Centre</span>
        <span className="tc-mono">
          Ambient Display <span className="mx-1.5 text-white/20">/</span>{' '}
          {new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' }).format(new Date())}
        </span>
      </div>
    </Widget>
  )
}
