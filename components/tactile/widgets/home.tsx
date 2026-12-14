'use client'

import { useEffect, useState } from 'react'
import {
  Activity,
  ArrowDownRight,
  ArrowRight,
  CalendarDays,
  Clock3,
  CloudSun,
  Command,
  Cpu,
  HardDrive,
  Headphones,
  LayoutGrid,
  ListChecks,
  Music2,
  Settings2,
  Video,
  Volume2,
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
  const { set, openControlCentre, wallpaper, slots, layout, location, timezone, timeFormat } = useDevice()
  const tzOpt = timezone && timezone !== 'auto' ? { timeZone: timezone } : {}
  const time = now?.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    hour12: timeFormat === '12h',
    ...tzOpt,
  }) ?? '--:--'
  const date = now?.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric', ...tzOpt }) ?? 'Your desktop, in sync'
  const shortDate = now?.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric', ...tzOpt }) ?? 'Today'

  useEffect(() => setNow(new Date()), [tick])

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
          if (!cancelled && data?.ok) setWeather({ temp: data.temp, condition: data.condition, place: data.place })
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
    const loadSystem = async () => {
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
    void loadSystem()
    const id = setInterval(() => void loadSystem(), 3000)
    return () => {
      cancelled = true
      clearInterval(id)
    }
  }, [])

  const shortcuts = [
    { name: 'OBS Studio', detail: 'Broadcast & scenes', icon: Video, widget: 'obs' as const },
    { name: 'Spotify', detail: 'Music & playback', icon: Music2, widget: 'spotify' as const },
    { name: 'Audio mixer', detail: 'Levels & devices', icon: Volume2, widget: 'mixer' as const },
    { name: 'Calendar', detail: 'Your schedule', icon: CalendarDays, widget: 'calendar' as const },
    { name: 'Tasks', detail: 'Things in progress', icon: ListChecks, widget: 'todo' as const },
    { name: 'Clock', detail: 'Time & timers', icon: Clock3, widget: 'clock' as const },
    { name: 'News', detail: 'The latest stories', icon: LayoutGrid, widget: 'hackernews' as const },
  ]

  const openWidget = (widget: (typeof shortcuts)[number]['widget']) => {
    const existing = slots.indexOf(widget)
    if (layout !== 'full' && existing !== -1) {
      set({ homeScreen: false, activeSlot: existing, displayMode: false })
      return
    }
    const nextSlots = [...slots]
    if (existing > 0) nextSlots[existing] = nextSlots[0] ?? null
    nextSlots[0] = widget
    set({ homeScreen: false, slots: nextSlots, activeSlot: 0, displayMode: false })
  }

  return (
    <Widget className="tc-home relative flex flex-col !rounded-[0px] !border-0 !bg-background p-[clamp(18px,2.8cqw,44px)]">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <video
          src={wallpaper === 'aurora' ? '/assets/aurora-loop.mp4' : '/assets/earth-loop.mp4'}
          poster={wallpaper === 'aurora' ? '/assets/aurora-backdrop.png' : '/assets/earth.jpg'}
          autoPlay
          loop
          muted
          playsInline
          preload="metadata"
          className="size-full object-cover opacity-[0.18]"
        />
        <div className="absolute inset-0 bg-[linear-gradient(110deg,rgba(8,12,15,.97)_6%,rgba(8,12,15,.88)_54%,rgba(8,12,15,.79)_100%)]" />
        <div className="absolute inset-0 opacity-[0.12] [background-image:linear-gradient(rgba(255,255,255,.12)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,.12)_1px,transparent_1px)] [background-size:64px_64px] [mask-image:linear-gradient(to_bottom,black,transparent_75%)]" />
      </div>

      <header className="relative z-10 flex min-h-[62px] shrink-0 items-center justify-between gap-4 border-b border-white/10 pb-4">
        <button type="button" onClick={() => set({ homeScreen: true })} className="group flex items-center gap-3 text-left" aria-label="TACTILE home">
          <span className="grid size-10 place-items-center rounded-[13px] border border-brand/35 bg-brand/10 text-brand transition-colors group-hover:bg-brand/15">
            <Command className="size-[18px]" />
          </span>
          <span>
            <span className="block text-[13px] font-extrabold tracking-[0.2em] text-foreground">TACTILE</span>
            <span className="mt-1 block text-[9px] font-semibold tracking-[0.17em] text-muted-foreground">DESKTOP COMPANION</span>
          </span>
        </button>

        <nav aria-label="Main navigation" className="hidden items-center gap-1 rounded-full border border-white/10 bg-black/20 p-1 md:flex">
          <button type="button" aria-current="page" className="rounded-full bg-brand px-5 py-[9px] text-[12px] font-bold text-brand-foreground">Overview</button>
          <button type="button" onClick={() => set({ homeScreen: false, controlCentre: false, displayMode: false })} className="rounded-full px-5 py-[9px] text-[12px] font-semibold text-muted-foreground transition-colors hover:bg-white/[0.07] hover:text-foreground">Widgets</button>
          <button type="button" onClick={() => set({ wallpaper: wallpaper === 'aurora' ? 'earth' : 'aurora' })} className="rounded-full px-5 py-[9px] text-[12px] font-semibold text-muted-foreground transition-colors hover:bg-white/[0.07] hover:text-foreground">Wallpaper</button>
          <button type="button" onClick={() => { set({ controlCentreSection: 'settings' }); openControlCentre() }} className="rounded-full px-5 py-[9px] text-[12px] font-semibold text-muted-foreground transition-colors hover:bg-white/[0.07] hover:text-foreground">Settings</button>
        </nav>

        <div className="flex shrink-0 items-center gap-3">
          <div className="hidden text-right sm:block">
            <div className="text-[10px] font-semibold uppercase tracking-[0.13em] text-muted-foreground">{shortDate}</div>
            <div className="tc-mono mt-1 text-[13px] font-medium text-foreground">{time}</div>
          </div>
          <span className={`flex items-center gap-2 rounded-full border px-3 py-[9px] text-[10px] font-bold tracking-[0.08em] ${sys ? 'border-brand/35 bg-brand/10 text-brand' : 'border-white/10 bg-white/[0.04] text-muted-foreground'}`}>
            <span className={`size-[7px] rounded-full ${sys ? 'bg-brand' : 'bg-muted-foreground/60'}`} />
            {sys ? 'PC CONNECTED' : 'PC OFFLINE'}
          </span>
        </div>
      </header>

      <main className="relative z-10 flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto py-[clamp(22px,3cqw,44px)] @min-[1050px]:grid @min-[1050px]:grid-cols-[0.88fr_1.12fr] @min-[1050px]:items-center @min-[1050px]:gap-[clamp(28px,5cqw,88px)] @min-[1050px]:overflow-hidden">
        <section className="flex min-w-0 flex-col justify-center">
          <div className="flex items-center gap-3 text-[10px] font-bold uppercase tracking-[0.2em] text-brand">
            <span className="h-px w-8 bg-brand" /> PERSONAL CONTROL SURFACE
          </div>
          <p className="mt-7 text-[15px] font-medium text-muted-foreground">{date}{sys?.hostname ? ` · ${sys.hostname}` : ''}</p>
          <h1 className="mt-1 whitespace-nowrap font-sans text-[clamp(66px,8.8cqw,142px)] font-semibold leading-[0.92] tracking-[-0.095em] text-foreground">{time}</h1>
          <div className="mt-6 flex items-center gap-3 text-[13px] text-muted-foreground">
            <CloudSun className="size-[17px] shrink-0 text-brand" />
            <span>{weather ? `${weather.condition}  ·  ${weather.temp}°  ·  ${weather.place}` : 'Weather appears when your PC is connected'}</span>
          </div>
          <p className="mt-8 max-w-[42ch] text-[clamp(18px,1.7cqw,26px)] font-medium leading-[1.45] tracking-[-0.035em] text-foreground/85">
            Your whole setup, <span className="text-muted-foreground">within reach.</span>
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <button type="button" onClick={openControlCentre} className="group inline-flex h-12 items-center gap-3 rounded-full bg-brand px-5 text-[12px] font-bold text-brand-foreground transition-transform hover:-translate-y-0.5 hover:shadow-[0_8px_28px_color-mix(in_srgb,var(--brand)_24%,transparent)]">
              Open control centre <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
            </button>
            <button type="button" onClick={() => set({ homeScreen: false, controlCentre: false, displayMode: false })} className="inline-flex h-12 items-center gap-2 rounded-full border border-white/15 bg-white/[0.035] px-5 text-[12px] font-semibold text-foreground/80 transition-colors hover:border-white/25 hover:bg-white/[0.08]">
              Explore widgets <ArrowDownRight className="size-4 text-muted-foreground" />
            </button>
          </div>
        </section>

        <section aria-label="Desktop status and quick launch" className="flex min-w-0 flex-col gap-4">
          <article className="relative overflow-hidden rounded-[22px] border border-white/[0.12] bg-[#11171a]/85 p-5 backdrop-blur-xl @min-[1050px]:p-6">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.16em] text-muted-foreground"><Activity className="size-3.5 text-brand" /> SYSTEM / 01</div>
                <h2 className="mt-3 text-[clamp(17px,1.45cqw,22px)] font-semibold tracking-[-0.035em] text-foreground">{sys ? 'All systems in sync' : 'Waiting for your PC'}</h2>
                <p className="mt-1 max-w-[48ch] text-[12px] leading-relaxed text-muted-foreground">
                  {sys ? `Live readings from ${sys.hostname || 'your desktop'}.` : 'Connect the TACTILE desktop client to unlock live audio, system and creator controls.'}
                </p>
              </div>
              <span className={`grid size-10 shrink-0 place-items-center rounded-[13px] border ${sys ? 'border-brand/30 bg-brand/10 text-brand' : 'border-white/10 bg-white/[0.04] text-muted-foreground'}`}>
                <Cpu className="size-[18px]" />
              </span>
            </div>
            {sys ? (
              <div className="mt-5 grid grid-cols-3 divide-x divide-white/10 rounded-[14px] border border-white/[0.08] bg-black/15 py-3">
                {[
                  { label: 'PROCESSOR', value: `${sys.cpuPct}%`, icon: Cpu },
                  { label: 'MEMORY', value: `${sys.ramUsedGb} / ${sys.ramTotalGb} GB`, icon: Activity },
                  { label: 'STORAGE', value: `${sys.diskPct}%`, icon: HardDrive },
                ].map(({ label, value, icon: Icon }) => (
                  <div key={label} className="min-w-0 px-3 @min-[1050px]:px-4">
                    <div className="flex items-center gap-1.5 text-[8px] font-bold tracking-[0.12em] text-muted-foreground"><Icon className="size-3 text-brand" />{label}</div>
                    <div className="tc-mono mt-2 truncate text-[13px] font-medium text-foreground">{value}</div>
                  </div>
                ))}
              </div>
            ) : (
              <button type="button" onClick={openControlCentre} className="mt-5 flex w-full items-center justify-between gap-4 border-t border-white/[0.08] pt-4 text-left group">
                <span className="flex items-center gap-2 text-[11px] font-semibold text-muted-foreground"><span className="size-1.5 rounded-full bg-muted-foreground/70" /> Desktop client not detected</span>
                <span className="flex items-center gap-1 text-[11px] font-bold text-brand transition-transform group-hover:translate-x-1">Connection settings <Settings2 className="size-3.5" /></span>
              </button>
            )}
          </article>

          <article className="rounded-[22px] border border-white/[0.12] bg-[#11171a]/85 p-5 backdrop-blur-xl @min-[1050px]:p-6">
            <div className="mb-4 flex items-end justify-between gap-4">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-muted-foreground">YOUR WORKSPACE</div>
                <h2 className="mt-2 text-[clamp(17px,1.45cqw,22px)] font-semibold tracking-[-0.035em] text-foreground">Jump back in</h2>
              </div>
              <button type="button" onClick={() => set({ homeScreen: false, controlCentre: true, controlCentreSection: 'widgets' })} className="group flex shrink-0 items-center gap-1 text-[11px] font-bold text-brand hover:text-foreground">
                Manage <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-1" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2 @min-[1400px]:grid-cols-3">
              {shortcuts.map(({ name, detail, icon: Icon, widget }, index) => {
                const active = slots.includes(widget)
                return (
                  <button
                    key={widget}
                    type="button"
                    onClick={() => openWidget(widget)}
                    className="group flex min-w-0 items-center gap-3 rounded-[14px] border border-white/[0.08] bg-black/15 px-3 py-3 text-left transition-colors hover:border-brand/40 hover:bg-brand/[0.06]"
                  >
                    <span className="grid size-9 shrink-0 place-items-center rounded-[11px] border border-white/[0.08] bg-white/[0.045] text-foreground/75 transition-colors group-hover:border-brand/25 group-hover:text-brand">
                      <Icon className="size-[16px]" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[11px] font-semibold text-foreground/90">{name}</span>
                      <span className="mt-1 block truncate text-[9px] text-muted-foreground">{active ? 'In your workspace' : detail}</span>
                    </span>
                    {index === 2 ? <Headphones className="size-3.5 shrink-0 text-muted-foreground/50" /> : <ArrowRight className="size-3.5 shrink-0 -translate-x-1 text-muted-foreground/0 transition-all group-hover:translate-x-0 group-hover:text-brand" />}
                  </button>
                )
              })}
            </div>
          </article>
        </section>
      </main>

      <footer className="relative z-10 hidden shrink-0 items-center justify-between border-t border-white/10 pt-3 text-[9px] font-medium tracking-[0.06em] text-muted-foreground/75 sm:flex">
        <span className="flex items-center gap-2"><span className="size-1 rounded-full bg-brand" /> TACTILE · DESKTOP COMPANION</span>
        <span className="tc-mono">{now?.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }) ?? ''} <span className="mx-2 text-white/20">/</span> {wallpaper === 'aurora' ? 'AURORA' : 'EARTH'} WALLPAPER</span>
      </footer>
    </Widget>
  )
}
