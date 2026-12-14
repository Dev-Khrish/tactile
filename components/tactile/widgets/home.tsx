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
    { name: 'Calendar', icon: CalendarDays, color: '#8e9cff', widget: 'calendar' as const },
    { name: 'To-do', icon: ListChecks, color: '#46d4bb', widget: 'todo' as const },
    { name: 'Clock', icon: Clock, color: '#b9bcc4', widget: 'clock' as const },
    { name: 'News', icon: AlignLeft, color: '#ff884d', widget: 'hackernews' as const },
  ]

  return (
    <Widget className="relative flex flex-col justify-between !border-white/10 !bg-transparent p-[clamp(18px,2.1cqw,42px)] @max-[1200px]:p-[14px]">
      <div className="absolute inset-0">
        <video
          src={wallpaper === 'aurora' ? '/assets/aurora-loop.mp4' : '/assets/earth-loop.mp4'}
          poster={wallpaper === 'aurora' ? '/assets/aurora-backdrop.png' : '/assets/earth.jpg'}
          autoPlay
          loop
          muted
          playsInline
          preload="auto"
          className="size-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#080b10]/90 via-[#080b10]/65 to-[#080b10]/78" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#080b10]/75 via-transparent to-[#080b10]/55" />
      </div>
      <header className="relative z-10 flex min-h-[52px] items-center justify-between gap-5 border-b border-white/10 pb-[18px] @max-[1200px]:min-h-[36px] @max-[1200px]:gap-[8px] @max-[1200px]:pb-[12px]">
        <div className="flex min-w-0 items-center gap-[12px]">
          <span className="grid size-[34px] shrink-0 place-items-center rounded-[11px] border border-[#46d4bb]/35 bg-[#46d4bb]/10 text-[#46d4bb]"><LayoutGrid className="size-[17px]" /></span>
          <div className="min-w-0">
            <div className="text-[13px] font-bold tracking-[0.15em] text-white">TACTILE</div>
            <div className="mt-[2px] text-[10px] text-white/45">DESKTOP CONTROL</div>
          </div>
        </div>
        <nav aria-label="Home navigation" className="flex items-center gap-[4px] rounded-full border border-white/10 bg-[#090d12]/70 p-[4px] @max-[1200px]:hidden">
          <button type="button" onClick={() => set({ homeScreen: true })} aria-current="page" className="rounded-full bg-[#46d4bb] px-[17px] py-[8px] text-[12px] font-bold text-[#071c18]">Home</button>
          <button type="button" onClick={() => set({ homeScreen: false, controlCentre: false })} className="rounded-full px-[17px] py-[8px] text-[12px] font-semibold text-white/70 transition-colors hover:bg-white/10 hover:text-white">Widgets</button>
          <button type="button" onClick={() => set({ wallpaper: wallpaper === 'aurora' ? 'earth' : 'aurora' })} className="rounded-full px-[17px] py-[8px] text-[12px] font-semibold text-white/70 transition-colors hover:bg-white/10 hover:text-white">Wallpaper</button>
          <button type="button" onClick={() => { set({ controlCentreSection: 'settings' }); openControlCentre() }} className="rounded-full px-[17px] py-[8px] text-[12px] font-semibold text-white/70 transition-colors hover:bg-white/10 hover:text-white">Settings</button>
        </nav>
        <div className="flex shrink-0 items-center gap-[9px] rounded-full border border-white/10 bg-[#090d12]/70 px-[13px] py-[8px] text-[11px] font-semibold text-white/75">
          <span className={`size-[7px] rounded-full ${sys ? 'bg-[#46d4bb]' : 'bg-white/40'}`} />
          <span className="@max-[1200px]:hidden">{sys ? 'PC CONNECTED' : 'WAITING FOR PC'}</span>
          <span className="hidden @max-[1200px]:inline">{sys ? 'ONLINE' : 'OFFLINE'}</span>
        </div>
      </header>

      <div className="tc-noscroll relative z-10 flex min-h-0 flex-1 items-center gap-[clamp(30px,5vw,110px)] px-[clamp(12px,4vw,88px)] py-[clamp(20px,3vw,56px)] @max-[1200px]:flex-col @max-[1200px]:items-stretch @max-[1200px]:justify-start @max-[1200px]:gap-[20px] @max-[1200px]:overflow-y-auto @max-[1200px]:px-0 @max-[1200px]:py-[16px]">
        <section className="flex min-w-0 flex-1 flex-col justify-center">
          <div className="flex items-center gap-[9px] text-[12px] font-semibold uppercase tracking-[0.16em] text-[#78e7cb]">
            <span className="size-[6px] rounded-full bg-[#46d4bb]" /> YOUR DESKTOP, IN SYNC
          </div>
          <p className="mt-[18px] text-[clamp(15px,1.1cqw,22px)] font-medium text-white/75">{date}{sys?.hostname ? ` · ${sys.hostname}` : ''}</p>
          <div className="tc-mono mt-[5px] text-[clamp(70px,11.5cqw,188px)] font-medium leading-[0.92] tracking-[-0.095em] text-white drop-shadow-[0_8px_35px_rgba(0,0,0,0.38)]">{time}</div>
          <div className="mt-[22px] flex flex-wrap items-center gap-[10px] text-[13px] text-white/65">
            <CloudSun className="size-[19px] text-[#46d4bb]" />
            <span>{weather ? `${weather.condition} · ${weather.temp}° · ${weather.place}` : 'Connect your PC to see local weather'}</span>
          </div>
          <div className="mt-[30px] flex flex-wrap items-center gap-[11px] @max-[1200px]:mt-[20px]">
            <button type="button" onClick={openControlCentre} className="rounded-full bg-[#46d4bb] px-[20px] py-[12px] text-[13px] font-bold text-[#071c18] transition hover:bg-[#7aefd2]">Open Control Centre <ArrowUpRight className="ml-2 inline size-4" /></button>
            <button type="button" onClick={() => set({ homeScreen: false, controlCentre: false })} className="rounded-full border border-white/15 bg-white/[0.06] px-[20px] py-[12px] text-[13px] font-semibold text-white/80 backdrop-blur-md transition hover:bg-white/[0.12]">Browse widgets</button>
          </div>
        </section>

        <section aria-label="Desktop status and quick launch" className="flex w-[min(47%,680px)] shrink-0 flex-col gap-[14px] @max-[1200px]:w-full @max-[1200px]:shrink">
          <div className="rounded-[22px] border border-white/12 bg-[#080b10]/75 p-[clamp(16px,1.5cqw,26px)] backdrop-blur-xl">
            <div className="flex items-center justify-between gap-[12px]">
              <div>
                <div className="text-[10px] font-bold tracking-[0.16em] text-white/45">SYSTEM STATUS</div>
                <div className="mt-[5px] text-[17px] font-semibold text-white">{sys ? 'Everything in reach' : 'Your PC is not connected'}</div>
              </div>
              <div className="grid size-[38px] shrink-0 place-items-center rounded-[12px] bg-white/[0.06] text-[#46d4bb]"><Cpu className="size-[18px]" /></div>
            </div>
            {sys ? (
              <div className="mt-[18px] grid grid-cols-3 gap-[10px]">
                {[
                  { label: 'CPU', value: `${sys.cpuPct}%`, icon: Cpu },
                  { label: 'MEMORY', value: `${sys.ramUsedGb}/${sys.ramTotalGb} GB`, icon: MemoryStick },
                  { label: 'STORAGE', value: `${sys.diskPct}%`, icon: HardDrive },
                ].map(({ label, value, icon: Icon }) => (
                  <div key={label} className="rounded-[14px] border border-white/[0.08] bg-white/[0.035] px-[12px] py-[11px]">
                    <div className="flex items-center gap-[6px] text-[9px] font-bold tracking-[0.1em] text-white/45"><Icon className="size-[13px] text-[#46d4bb]" />{label}</div>
                    <div className="tc-mono mt-[8px] text-[14px] font-medium text-white">{value}</div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="mt-[13px] max-w-[44ch] text-[12px] leading-relaxed text-white/55">Connect the Tactile desktop app on your PC to bring live system, audio and creator controls to this screen.</p>
            )}
          </div>

          <div className="rounded-[22px] border border-white/12 bg-[#080b10]/75 p-[clamp(16px,1.5cqw,26px)] backdrop-blur-xl">
            <div className="mb-[13px] flex items-end justify-between gap-[10px]">
              <div>
                <div className="text-[10px] font-bold tracking-[0.16em] text-white/45">QUICK LAUNCH</div>
                <h2 className="mt-[4px] text-[17px] font-semibold text-white">Your essentials</h2>
              </div>
              <button type="button" onClick={() => set({ homeScreen: false, controlCentre: false })} className="text-[11px] font-semibold text-[#78e7cb] hover:text-white">All widgets <ArrowUpRight className="ml-1 inline size-3" /></button>
            </div>
            <div className="grid grid-cols-2 gap-[8px]">
              {shortcuts.map(({ name, icon: Icon, color, widget }) => (
                <button
                  key={name}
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
                  className="group flex min-h-[60px] items-center gap-[10px] rounded-[14px] border border-white/[0.09] bg-white/[0.035] px-[12px] text-left text-white/85 transition-colors hover:border-[#46d4bb]/35 hover:bg-[#46d4bb]/[0.08]"
                >
                  <span className="grid size-[32px] shrink-0 place-items-center rounded-[10px] bg-white/[0.06]"><Icon className="size-[16px]" style={{ color }} /></span>
                  <span className="min-w-0 flex-1 truncate text-[12px] font-semibold">{name}</span>
                  <ArrowUpRight className="size-[13px] shrink-0 text-white/30 transition-colors group-hover:text-[#78e7cb] @max-[1200px]:hidden" />
                </button>
              ))}
            </div>
          </div>
        </section>
      </div>

      <footer className="relative z-10 flex items-center justify-between gap-[14px] border-t border-white/10 pt-[14px] text-[10px] text-white/45 @max-[1200px]:hidden">
        <span>Swipe down anywhere to open Control Centre</span>
        <span className="tc-mono">AMBIENT DISPLAY · {now?.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })}</span>
      </footer>
    </Widget>
  )
}
