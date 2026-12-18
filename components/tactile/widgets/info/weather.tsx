'use client'

import { useEffect, useState } from 'react'
import {
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSun,
  Droplets,
  MapPin,
  RefreshCw,
  Snowflake,
  Sun,
  Wind,
} from 'lucide-react'
import { getApiCandidates } from '@/lib/api'
import { cn } from '@/lib/utils'
import { useDevice } from '../../store'
import { Widget } from '../../ui'

type HourlyPoint = {
  time: string
  temp: number
  pop: number
  code: number
  condition: string
}

type DailyPoint = {
  date: string
  day: string
  high: number
  low: number
  pop: number
  code: number
  condition: string
}

type WeatherPayload = {
  ok: boolean
  place: string
  country?: string
  temp?: number
  feelsLike?: number
  humidity?: number
  windKmh?: number
  code?: number
  condition?: string
  hourly?: HourlyPoint[]
  daily?: DailyPoint[]
}

function WeatherGlyph({ code, className }: { code: number; className?: string }) {
  if (code === 0) return <Sun className={cn('text-[#fbbf24]', className)} />
  if (code <= 3) return <CloudSun className={cn('text-[#7dd3fc]', className)} />
  if (code <= 48) return <CloudFog className={cn('text-white/70', className)} />
  if (code <= 67) return <CloudRain className={cn('text-[#60a5fa]', className)} />
  if (code <= 77) return <Snowflake className={cn('text-[#a5f3fc]', className)} />
  return <CloudLightning className={cn('text-[#c084fc]', className)} />
}

export function WeatherWidget() {
  const { location, set } = useDevice()
  const [data, setData] = useState<WeatherPayload | null>(null)
  const [editingCity, setEditingCity] = useState(false)
  const [cityDraft, setCityDraft] = useState(location === 'auto' ? '' : location || '')
  const [refreshing, setRefreshing] = useState(false)

  const fetchWeather = async (place: string, manual = false) => {
    if (manual) setRefreshing(true)
    for (const base of getApiCandidates()) {
      try {
        const res = await fetch(`${base}/api/weather?place=${encodeURIComponent(place)}`, {
          cache: 'no-store',
          signal: AbortSignal.timeout(4500),
        })
        if (!res.ok) continue
        const json = (await res.json()) as WeatherPayload
        if (json?.ok) setData(json)
        break
      } catch {}
    }
    if (manual) setTimeout(() => setRefreshing(false), 300)
  }

  useEffect(() => {
    const place = (location || 'auto').trim()
    setCityDraft(place.toLowerCase() === 'auto' ? '' : place)
    void fetchWeather(place)
    const id = setInterval(() => void fetchWeather(place), 300000)
    return () => clearInterval(id)
  }, [location])

  const submitCity = () => {
    const next = cityDraft.trim() || 'auto'
    setEditingCity(false)
    if (next !== location) set({ location: next })
  }

  const hourly = data?.hourly || []
  const daily = data?.daily || []
  const weekLow = daily.length ? Math.min(...daily.map((d) => d.low)) : 0
  const weekHigh = daily.length ? Math.max(...daily.map((d) => d.high)) : 40
  const tempSpan = Math.max(1, weekHigh - weekLow)

  const code = data?.code ?? 1
  const glowColor =
    code === 0
      ? 'rgba(251,191,36,0.16)'
      : code <= 3
        ? 'rgba(56,189,248,0.15)'
        : code <= 67
          ? 'rgba(96,165,250,0.16)'
          : 'rgba(192,132,252,0.15)'

  return (
    <Widget
      className="flex flex-col overflow-hidden p-[clamp(14px,1.5cqw,20px)]"
      style={{ backgroundImage: `radial-gradient(circle at 85% 12%, ${glowColor}, transparent 55%)` }}
    >
      {/* Top Location + Current Summary */}
      <div className="flex shrink-0 items-start justify-between gap-[10px]">
        <div className="min-w-0">
          {editingCity ? (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                submitCity()
              }}
              className="flex items-center gap-[6px]"
            >
              <input
                autoFocus
                aria-label="City name"
                value={cityDraft}
                onChange={(e) => setCityDraft(e.target.value)}
                onBlur={submitCity}
                placeholder="City or 'auto'…"
                className="h-[30px] w-[140px] rounded-[9px] border border-[#38bdf8]/40 bg-black/40 px-[10px] text-[13px] text-white"
              />
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault()
                  setCityDraft('')
                  setEditingCity(false)
                  set({ location: 'auto' })
                }}
                className="h-[30px] rounded-[9px] bg-white/[0.08] px-[8px] text-[11px] font-medium text-white/75 hover:bg-white/[0.15] hover:text-white"
              >
                Auto
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setEditingCity(true)}
              className="flex items-center gap-[5px] rounded-full bg-white/[0.06] px-[10px] py-[4px] text-[12px] font-semibold text-white/85 hover:bg-white/[0.12]"
            >
              <MapPin className="size-[12px] text-[#38bdf8]" />
              <span className="truncate">{data?.place || (location && location !== 'auto' ? location : 'Detecting…')}</span>
              {data?.country ? <span className="text-white/40">· {data.country}</span> : null}
            </button>
          )}

          <div className="mt-[8px] flex items-baseline gap-[10px]">
            <span className="font-mono text-[clamp(30px,4cqw,46px)] font-bold leading-none tabular-nums text-white">
              {data?.temp !== undefined ? `${data.temp}°` : '—°'}
            </span>
            <div>
              <div className="text-[13px] font-semibold text-white/90">{data?.condition || 'Loading…'}</div>
              {data?.feelsLike !== undefined && (
                <div className="text-[11px] text-white/45">Feels like {data.feelsLike}°</div>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-col items-end gap-[8px]">
          <div className="flex items-center gap-[6px]">
            <WeatherGlyph code={code} className="size-[32px]" />
            <button
              type="button"
              aria-label="Refresh weather"
              onClick={() => void fetchWeather(location || 'auto', true)}
              className="flex size-[30px] items-center justify-center rounded-full bg-white/[0.06] text-white/60 hover:bg-white/[0.12] hover:text-white"
            >
              <RefreshCw className={cn('size-[13px]', refreshing && 'animate-spin text-[#38bdf8]')} />
            </button>
          </div>
          <div className="flex items-center gap-[10px] font-mono text-[11px] text-white/65">
            <span className="flex items-center gap-[3px]">
              <Droplets className="size-[11px] text-[#60a5fa]" />
              {data?.humidity ?? 0}%
            </span>
            <span className="flex items-center gap-[3px]">
              <Wind className="size-[11px] text-[#7dd3fc]" />
              {data?.windKmh ?? 0} km/h
            </span>
          </div>
        </div>
      </div>

      {/* Responsive Forecast Body: Hourly Strip + 7-Day List */}
      <div className="mt-[12px] flex min-h-0 flex-1 flex-col gap-[10px] overflow-hidden @[680px]:grid @[680px]:grid-cols-12">
        {/* Hourly Forecast Strip */}
        <div className="flex shrink-0 flex-col rounded-[14px] border border-white/[0.07] bg-white/[0.03] p-[10px] @[680px]:col-span-5 @[680px]:min-h-0">
          <div className="mb-[6px] text-[10px] font-bold uppercase tracking-[0.14em] text-white/45">Hourly</div>
          <div className="tc-noscroll flex gap-[8px] overflow-x-auto pb-[2px] @[680px]:grid @[680px]:flex-1 @[680px]:grid-cols-3 @[680px]:overflow-y-auto">
            {hourly.slice(0, 9).map((h, i) => (
              <div
                key={`${h.time}-${i}`}
                className="flex shrink-0 flex-col items-center justify-center gap-[4px] rounded-[11px] bg-white/[0.04] px-[10px] py-[7px]"
              >
                <span className="font-mono text-[10px] text-white/50">{i === 0 ? 'Now' : h.time}</span>
                <WeatherGlyph code={h.code} className="size-[16px]" />
                <span className="font-mono text-[13px] font-bold tabular-nums text-white">{h.temp}°</span>
                {h.pop > 0 && (
                  <span className="font-mono text-[9px] font-semibold text-[#60a5fa]">{h.pop}%</span>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* 7-Day Forecast */}
        <div className="flex min-h-0 flex-1 flex-col rounded-[14px] border border-white/[0.07] bg-white/[0.03] p-[10px] @[680px]:col-span-7">
          <div className="mb-[6px] shrink-0 text-[10px] font-bold uppercase tracking-[0.14em] text-white/45">
            7-Day Forecast
          </div>
          <div className="tc-noscroll flex min-h-0 flex-1 flex-col justify-around gap-[6px] overflow-y-auto">
            {daily.map((d) => {
              const leftPct = Math.round(((d.low - weekLow) / tempSpan) * 100)
              const widthPct = Math.max(10, Math.round(((d.high - d.low) / tempSpan) * 100))
              return (
                <div key={d.date} className="flex items-center gap-[10px] text-[12px]">
                  <span className="w-[46px] shrink-0 font-semibold text-white/85">{d.day}</span>
                  <div className="flex w-[44px] shrink-0 items-center gap-[4px]">
                    <WeatherGlyph code={d.code} className="size-[15px] shrink-0" />
                    {d.pop >= 15 ? (
                      <span className="font-mono text-[10px] text-[#60a5fa]">{d.pop}%</span>
                    ) : null}
                  </div>
                  <span className="w-[28px] shrink-0 text-right font-mono text-[11px] tabular-nums text-white/45">
                    {d.low}°
                  </span>
                  <div className="relative h-[5px] flex-1 overflow-hidden rounded-full bg-white/[0.08]">
                    <div
                      className="absolute inset-y-0 rounded-full bg-gradient-to-r from-[#38bdf8] via-[#fbbf24] to-[#fb923c]"
                      style={{ left: `${leftPct}%`, width: `${Math.min(100 - leftPct, widthPct)}%` }}
                    />
                  </div>
                  <span className="w-[28px] shrink-0 font-mono text-[11px] font-semibold tabular-nums text-white">
                    {d.high}°
                  </span>
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </Widget>
  )
}
