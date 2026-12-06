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
import { getApiCandidates } from '@/lib/api'
import { Widget, useTick } from '../ui'
import { useDevice } from '../store'

export function HomeWidget() {
  const tick = useTick(1000)
  const [now, setNow] = useState<Date | null>(null)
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
  useEffect(() => setNow(new Date()), [tick])
  const { set, openControlCentre, wallpaper, slots, layout, location, timezone, timeFormat } = useDevice()
  const tzOpt = timezone && timezone !== 'auto' ? { timeZone: timezone } : {}
  const hour12 = timeFormat === '12h'
  const time = now?.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12, ...tzOpt }) ?? '--:--'
  const date = now?.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long', ...tzOpt }) ?? 'Welcome home'

  useEffect(() => {
    let cancelled = false
    const loadWeather = async () => {
      for (const base of getApiCandidates()) {
        try {
          const res = await fetch(`${base}/api/weather?place=${encodeURIComponent(location || 'New Delhi')}`, {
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
    void loadWeather()
    const id = setInterval(() => void loadWeather(), 300000)
    return () => {
      cancelled = true
      clearInterval(id)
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
    void loadSys()
    const id = setInterval(() => void loadSys(), 3000)
    return () => {
      cancelled = true
      clearInterval(id)
    }
  }, [])

  const shortcuts = [
    { name: 'OBS Studio', icon: Video, color: '#e8e9ec', widget: 'obs' as const },
    { name: 'Spotify', icon: Music2, color: '#1ed760', widget: 'spotify' as const },
    { name: 'Mixer', icon: LayoutGrid, color: '#f2b53a', widget: 'mixer' as const },
    { name: 'Video', icon: Video, color: '#4d8bff', widget: 'video' as const },
    { name: 'Calendar', icon: CalendarDays, color: '#8e9cff', widget: 'calendar' as const },
    { name: 'To-do', icon: ListChecks, color: '#46d4bb', widget: 'todo' as const },
    { name: 'Friends', icon: Users, color: '#4d8bff', widget: 'friends' as const },
    { name: 'Clock', icon: Clock, color: '#b9bcc4', widget: 'clock' as const },
    { name: 'News', icon: AlignLeft, color: '#ff884d', widget: 'hackernews' as const },
  ]

  return (
    <Widget className="relative flex flex-col justify-between !border-0 !bg-[#11131a] p-[clamp(18px,2.2cqw,48px)] @max-[1200px]:p-[14px]">
      <div className="absolute inset-0">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={wallpaper === 'aurora' ? '/assets/aurora-backdrop.png' : '/assets/earth.jpg'} alt="" className="size-full object-cover" />
        <div className="absolute inset-0 bg-gradient-to-r from-[#090b12]/85 via-[#090b12]/20 to-[#090b12]/70" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#08090d]/75 via-transparent to-black/20" />
      </div>
      <div className="relative z-10 flex items-center justify-between @max-[1200px]:min-h-[28px]">
        <div className="flex items-center gap-[10px] text-[clamp(12px,0.8cqw,18px)] font-semibold tracking-[0.12em] text-white/80 @max-[1200px]:gap-[7px] @max-[1200px]:text-[11px]">
          <span className="size-[9px] rounded-full bg-[#46d4bb] shadow-[0_0_16px_#46d4bb]" /> TACTILE <span className="font-normal tracking-normal text-white/45">· Ambient mode</span>
        </div>
        <div className="flex gap-[6px] rounded-full border border-white/10 bg-[#0d0f16]/85 p-[4px] @max-[1200px]:hidden">
          <button type="button" onClick={() => set({ homeScreen: true })} className="rounded-full bg-[#46d4bb] px-[16px] py-[7px] text-[12px] font-bold text-[#071c18]">Home</button>
          <button type="button" onClick={() => set({ homeScreen: false, controlCentre: false })} className="rounded-full px-[16px] py-[7px] text-[12px] font-semibold text-white/80 transition-colors hover:bg-white/10">Widgets</button>
          <button type="button" onClick={() => set({ wallpaper: wallpaper === 'aurora' ? 'earth' : 'aurora' })} className="rounded-full px-[16px] py-[7px] text-[12px] font-semibold text-white/80 transition-colors hover:bg-white/10">Wallpaper</button>
          <button type="button" onClick={() => { set({ controlCentreSection: 'settings' }); openControlCentre() }} className="rounded-full px-[16px] py-[7px] text-[12px] font-semibold text-white/80 transition-colors hover:bg-white/10">Settings</button>
        </div>
        <div className="flex items-center gap-[8px] rounded-full border border-white/10 bg-[#0d0f16]/85 px-[13px] py-[7px] text-[12px] text-white/70 @max-[1200px]:hidden"><span className="size-[7px] rounded-full bg-[#46d4bb]" /> All systems ready</div>
      </div>
      <div className="tc-noscroll relative z-10 flex min-h-0 flex-1 items-center justify-between gap-8 px-[3%] @max-[1200px]:flex-col @max-[1200px]:items-stretch @max-[1200px]:justify-start @max-[1200px]:gap-[12px] @max-[1200px]:overflow-y-auto @max-[1200px]:px-0 @max-[1200px]:py-[10px]">
        <div className="max-w-[58%] @max-[1200px]:max-w-full @max-[1200px]:shrink-0">
          <div className="text-[clamp(14px,1.1cqw,25px)] font-medium tracking-[0.04em] text-white/80">{date}</div>
          <div className="tc-mono mt-[4px] text-[clamp(48px,13vw,220px)] font-medium leading-[0.88] tracking-[-0.09em] text-white drop-shadow-[0_8px_35px_rgba(0,0,0,0.4)]">{time}</div>
          <div className="mt-[22px] flex items-center gap-[14px] text-[clamp(12px,0.9cqw,20px)] text-white/60">
            <CloudSun className="size-[22px] text-[#f2ca77]" />
            {weather ? `${weather.condition} · ${weather.temp}° · ${weather.place}` : 'Clear skies · 18° · Your space is ready'}
          </div>
          {sys && (
            <div className="mt-[16px] flex flex-wrap items-center gap-[10px]">
              <span className="flex items-center gap-[6px] rounded-full border border-white/10 bg-black/30 px-[12px] py-[6px] text-[12px] font-semibold text-white/85 backdrop-blur-md">
                <Cpu className="size-[14px] text-[#46d4bb]" />
                CPU {sys.cpuPct}%
              </span>
              <span className="flex items-center gap-[6px] rounded-full border border-white/10 bg-black/30 px-[12px] py-[6px] text-[12px] font-semibold text-white/85 backdrop-blur-md">
                <MemoryStick className="size-[14px] text-[#4d8bff]" />
                RAM {sys.ramUsedGb}/{sys.ramTotalGb} GB
              </span>
              <span className="flex items-center gap-[6px] rounded-full border border-white/10 bg-black/30 px-[12px] py-[6px] text-[12px] font-semibold text-white/85 backdrop-blur-md">
                <HardDrive className="size-[14px] text-[#f2b53a]" />
                C: {sys.diskPct}% · {sys.uptimeHours}h up
              </span>
            </div>
          )}
          <button type="button" onClick={openControlCentre} className="mt-[30px] rounded-full border border-white/20 bg-white/10 px-[22px] py-[12px] text-[14px] font-semibold text-white backdrop-blur-lg transition hover:bg-white/20 @max-[1200px]:mt-[12px] @max-[1200px]:px-[16px] @max-[1200px]:py-[9px]">Open control centre <ArrowUpRight className="ml-2 inline size-4" /></button>
        </div>
        <div className="grid w-[min(38%,620px)] grid-cols-4 grid-rows-3 gap-[clamp(8px,0.9cqw,18px)] @max-[1200px]:w-full @max-[1200px]:grid-cols-3 @max-[1200px]:grid-rows-3 @max-[1200px]:gap-[8px]">
          {shortcuts.map(({ name, icon: Icon, color, widget }) => (
            <div key={name} className="group/tile relative aspect-square">
              <button
                type="button"
                onClick={() => {
                  const existing = slots.indexOf(widget)
                  if (layout !== 'full' && existing !== -1) {
                    set({ homeScreen: false, activeSlot: existing })
                  } else {
                    const nextSlots = [...slots]
                    if (existing > 0) nextSlots[existing] = nextSlots[0] ?? null
                    nextSlots[0] = widget
                    set({ homeScreen: false, slots: nextSlots, activeSlot: 0 })
                  }
                }}
                className="flex size-full flex-col items-center justify-center gap-[10px] rounded-[20px] border border-white/10 bg-[#0d0f16]/80 text-white/80 transition-colors duration-200 hover:border-white/25 hover:bg-[#141722]"
              >
                <Icon className="size-[clamp(22px,2.3cqw,48px)]" style={{ color }} />
                <span className="text-[clamp(10px,0.7cqw,16px)] font-semibold">{name}</span>
              </button>
            </div>
          ))}
        </div>
      </div>
      <div className="relative z-10 flex items-center justify-between text-[12px] text-white/45 @max-[1200px]:hidden"><span>Swipe down anywhere to open your control centre</span><span>Ambient display <span className="mx-2 text-white/20">/</span> {now?.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })}</span></div>
    </Widget>
  )
}
