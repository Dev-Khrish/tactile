'use client'

import { useEffect, useState } from 'react'
import {
  Activity,
  CalendarDays,
  Clock3,
  CloudSun,
  Command,
  Cpu,
  HardDrive,
  LayoutGrid,
  ListChecks,
  Music2,
  Settings2,
  Video,
  Volume2,
  Wallpaper,
  Wifi,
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
  const date = now?.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric', ...tzOpt }) ?? 'Today'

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

  const telemetry = [
    { label: 'PROCESSOR', value: sys ? `${sys.cpuPct}%` : '—', icon: Cpu, level: sys?.cpuPct },
    { label: 'MEMORY', value: sys ? `${sys.ramUsedGb} / ${sys.ramTotalGb} GB` : '—', icon: Activity, level: sys?.ramPct },
    { label: 'STORAGE', value: sys ? `${sys.diskPct}%` : '—', icon: HardDrive, level: sys?.diskPct },
  ]

  return (
    <Widget className="tc-home relative flex flex-col !rounded-none !border-0 !bg-background px-[clamp(16px,2.2cqw,34px)] py-[clamp(14px,1.8cqw,26px)]">
      <header className="relative z-10 flex min-h-12 shrink-0 items-center justify-between gap-4 border-b border-border pb-3">
        <button type="button" onClick={() => set({ homeScreen: true })} className="group flex items-center gap-3 text-left" aria-label="TACTILE home">
          <span className="grid size-9 place-items-center rounded-lg border border-brand/40 bg-brand text-brand-foreground">
            <Command className="size-[17px]" />
          </span>
          <span className="leading-none">
            <span className="block text-[13px] font-black tracking-[0.15em] text-foreground">TACTILE</span>
            <span className="mt-1.5 block text-[9px] font-semibold tracking-[0.14em] text-muted-foreground">CONTROL SURFACE</span>
          </span>
        </button>

        <nav aria-label="Main navigation" className="hidden items-center gap-1 rounded-lg border border-border bg-card p-1 md:flex">
          <span aria-current="page" className="rounded-md bg-brand px-4 py-2 text-[11px] font-bold text-brand-foreground">Dashboard</span>
          <button type="button" onClick={() => set({ homeScreen: false, controlCentre: false, displayMode: false })} className="rounded-md px-4 py-2 text-[11px] font-semibold text-muted-foreground hover:bg-accent hover:text-foreground">Widgets</button>
          <button type="button" onClick={() => set({ wallpaper: wallpaper === 'aurora' ? 'earth' : 'aurora' })} className="rounded-md px-4 py-2 text-[11px] font-semibold text-muted-foreground hover:bg-accent hover:text-foreground">Appearance</button>
        </nav>

        <div className="flex shrink-0 items-center gap-3">
          <div className="hidden text-right sm:block">
            <div className="text-[9px] font-bold uppercase tracking-[0.12em] text-muted-foreground">{date}</div>
            <div className="tc-mono mt-1 text-[13px] font-semibold text-foreground">{time}</div>
          </div>
          <span className={`flex items-center gap-2 rounded-md border px-3 py-2 text-[9px] font-bold tracking-[0.08em] ${sys ? 'border-brand/40 bg-brand/10 text-brand' : 'border-border bg-card text-muted-foreground'}`}>
            {sys ? <Wifi className="size-3.5" /> : <span className="size-1.5 rounded-full bg-muted-foreground" />}
            {sys ? 'DESKTOP ONLINE' : 'DESKTOP OFFLINE'}
          </span>
        </div>
      </header>

      <main className="relative z-10 flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto py-4 lg:overflow-hidden">
        <div className="flex shrink-0 flex-wrap items-end justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-[9px] font-bold uppercase tracking-[0.18em] text-brand">
              <span className="size-1.5 rounded-full bg-brand" /> WORKSPACE / OVERVIEW
            </div>
            <h1 className="mt-1 text-[clamp(20px,2.1cqw,30px)] font-semibold leading-tight tracking-[-0.045em] text-foreground">
              {sys?.hostname || 'Command deck'}
            </h1>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => set({ wallpaper: wallpaper === 'aurora' ? 'earth' : 'aurora' })} className="inline-flex h-9 items-center gap-2 rounded-md border border-border bg-card px-3 text-[10px] font-semibold text-muted-foreground hover:bg-accent hover:text-foreground">
              <Wallpaper className="size-3.5" /> {wallpaper === 'aurora' ? 'Aurora' : 'Earth'}
            </button>
            <button type="button" onClick={openControlCentre} className="inline-flex h-9 items-center gap-2 rounded-md bg-brand px-3.5 text-[10px] font-bold text-brand-foreground hover:brightness-110">
              <Settings2 className="size-3.5" /> Edit layout
            </button>
          </div>
        </div>

        <section aria-label="System monitoring" className="grid shrink-0 grid-cols-1 gap-3 sm:grid-cols-3">
          {telemetry.map(({ label, value, icon: Icon, level }) => (
            <article key={label} className="flex min-w-0 items-center gap-3 rounded-lg border border-border bg-card px-4 py-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-md border border-border bg-background text-brand"><Icon className="size-4" /></span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[9px] font-bold tracking-[0.13em] text-muted-foreground">{label}</span>
                  <span className="tc-mono truncate text-[12px] font-semibold text-foreground">{value}</span>
                </div>
                <div className="mt-2 h-1 overflow-hidden rounded-full bg-muted">
                  {typeof level === 'number' && <div className="h-full rounded-full bg-brand transition-[width] duration-500" style={{ width: `${Math.min(100, Math.max(0, level))}%` }} />}
                </div>
              </div>
            </article>
          ))}
        </section>

        <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[minmax(0,1.7fr)_minmax(270px,0.8fr)]">
          <section aria-label="Quick launch" className="flex min-h-0 flex-col rounded-lg border border-border bg-card p-4">
            <div className="mb-3 flex shrink-0 items-center justify-between gap-3">
              <div>
                <div className="text-[9px] font-bold tracking-[0.15em] text-muted-foreground">PINNED CONTROLS</div>
                <h2 className="mt-1 text-[14px] font-semibold text-foreground">Quick launch</h2>
              </div>
              <button type="button" onClick={openControlCentre} aria-label="Manage pinned controls" className="grid size-8 place-items-center rounded-md border border-border text-muted-foreground hover:bg-accent hover:text-foreground"><Settings2 className="size-4" /></button>
            </div>
            <div className="grid grid-cols-2 auto-rows-[76px] gap-2 sm:grid-cols-3 xl:grid-cols-4">
              {shortcuts.map(({ name, detail, icon: Icon, widget }) => {
                const active = slots.includes(widget)
                return (
                  <button key={widget} type="button" onClick={() => openWidget(widget)} className="group flex min-h-[76px] min-w-0 items-center gap-3 rounded-md border border-border bg-background/70 px-3 py-2.5 text-left hover:border-brand/50 hover:bg-brand/5">
                    <span className="grid size-9 shrink-0 place-items-center rounded-md border border-border bg-card text-muted-foreground group-hover:border-brand/40 group-hover:text-brand"><Icon className="size-4" /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[11px] font-semibold text-foreground">{name}</span>
                      <span className="mt-1 block truncate text-[9px] text-muted-foreground">{active ? 'On your dashboard' : detail}</span>
                    </span>
                  </button>
                )
              })}
              <button type="button" onClick={openControlCentre} className="flex min-h-[76px] items-center justify-center gap-2 rounded-md border border-dashed border-border px-3 text-[10px] font-semibold text-muted-foreground hover:border-brand/50 hover:text-brand">
                <LayoutGrid className="size-4" /> Add control
              </button>
            </div>
          </section>

          <aside className="grid content-start gap-4 sm:grid-cols-2 lg:grid-cols-1 lg:grid-rows-[auto_auto]">
            <section aria-label="Desktop connection" className="flex min-h-[120px] flex-col justify-between rounded-lg border border-border bg-card p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-[9px] font-bold tracking-[0.15em] text-muted-foreground">SYSTEM LINK / 01</div>
                  <h2 className="mt-2 text-[14px] font-semibold text-foreground">{sys ? 'System connected' : 'Waiting for desktop'}</h2>
                  <p className="mt-1 max-w-[38ch] text-[10px] leading-relaxed text-muted-foreground">
                    {sys ? `Live telemetry${sys.hostname ? ` from ${sys.hostname}` : ''}.` : 'Connect the TACTILE desktop client to enable live system and creator controls.'}
                  </p>
                </div>
                <span className={`grid size-9 shrink-0 place-items-center rounded-md border ${sys ? 'border-brand/40 bg-brand/10 text-brand' : 'border-border bg-background text-muted-foreground'}`}><Cpu className="size-4" /></span>
              </div>
              <button type="button" onClick={() => { set({ controlCentreSection: 'settings' }); openControlCentre() }} className="mt-4 flex items-center justify-between border-t border-border pt-3 text-left">
                <span className="flex items-center gap-2 text-[9px] font-semibold text-muted-foreground"><span className={`size-1.5 rounded-full ${sys ? 'bg-brand' : 'bg-muted-foreground'}`} />{sys ? 'Link active' : 'Client not detected'}</span>
                <span className="flex items-center gap-1 text-[9px] font-bold text-brand">Connection settings <Settings2 className="size-3" /></span>
              </button>
            </section>

            <section aria-label="Local time and weather" className="flex items-center justify-between gap-4 rounded-lg border border-border bg-card px-4 py-3">
              <div className="flex items-center gap-3">
                <span className="grid size-9 place-items-center rounded-md border border-border bg-background text-brand"><Clock3 className="size-4" /></span>
                <div>
                  <div className="text-[9px] font-bold tracking-[0.13em] text-muted-foreground">LOCAL TIME</div>
                  <div className="tc-mono mt-1 text-[17px] font-semibold tracking-tight text-foreground">{time}</div>
                </div>
              </div>
              <div className="flex min-w-0 items-center gap-2 text-right">
                <CloudSun className="size-4 shrink-0 text-brand" />
                <span className="max-w-[14ch] truncate text-[9px] text-muted-foreground">{weather ? `${weather.condition} · ${weather.temp}° · ${weather.place}` : 'Weather unavailable'}</span>
              </div>
            </section>
          </aside>
        </div>
      </main>

      <footer className="relative z-10 flex shrink-0 items-center justify-between gap-3 border-t border-border pt-2 text-[8px] font-semibold tracking-[0.1em] text-muted-foreground">
        <span className="flex items-center gap-2"><span className="size-1 rounded-full bg-brand" /> TACTILE / DESKTOP COMPANION</span>
        <span className="tc-mono flex items-center gap-3"><span>{layout.toUpperCase()} LAYOUT</span><span>{wallpaper.toUpperCase()} WALLPAPER</span></span>
      </footer>
    </Widget>
  )
}
