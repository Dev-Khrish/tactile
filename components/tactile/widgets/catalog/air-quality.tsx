'use client'

import { useEffect, useState } from 'react'
import { MapPin, RotateCcw, Wind } from 'lucide-react'
import { getApiCandidates } from '@/lib/api'
import { cn } from '@/lib/utils'
import { Widget, WidgetHeader } from '../../ui'
import { useDevice } from '../../store'

type AirQualityData = {
  ok: boolean
  place: string
  country?: string
  usAqi: number
  euAqi: number
  status: string
  color: string
  pm25: number
  pm10: number
  o3: number
  no2: number
}

export function AirQualityWidget() {
  const { location, set, openControlCentre } = useDevice()
  const place = location || 'New Delhi'
  const [data, setData] = useState<AirQualityData | null>(null)
  const [loading, setLoading] = useState(true)

  const loadAirQuality = async (force = false) => {
    if (force) setLoading(true)
    for (const base of getApiCandidates()) {
      try {
        const res = await fetch(
          `${base}/api/airquality?place=${encodeURIComponent(place)}${force ? '&refresh=1' : ''}`,
          { cache: 'no-store', signal: AbortSignal.timeout(5500) },
        )
        if (!res.ok) continue
        const json = (await res.json()) as AirQualityData
        if (json?.ok) {
          setData(json)
          setLoading(false)
          return
        }
      } catch {}
    }
    setLoading(false)
  }

  useEffect(() => {
    setLoading(true)
    void loadAirQuality()
    const id = setInterval(() => void loadAirQuality(), 300_000)
    return () => clearInterval(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [place])

  const accent = data?.color || '#37cfa5'
  const cityLabel = data?.place
    ? `${data.place}${data.country ? `, ${data.country}` : ''}`
    : place

  return (
    <Widget className="flex flex-col px-[24px] pb-[22px] pt-[24px]">
      <WidgetHeader
        icon={<Wind style={{ color: accent }} />}
        label="AIR QUALITY"
        title={data ? data.status : loading ? 'Checking air…' : 'Air Quality'}
        dot={Boolean(data?.ok)}
        right={
          <div className="flex items-center gap-[8px]">
            <button
              type="button"
              onClick={() => {
                set({ controlCentreSection: 'settings' })
                openControlCentre()
              }}
              className="flex h-[38px] max-w-[160px] items-center gap-[5px] rounded-full bg-white/[0.06] px-[12px] text-[12px] font-semibold text-white/75 hover:bg-white/[0.12]"
              title="Change city in Settings"
            >
              <MapPin className="size-[13px] shrink-0 text-[#46d4bb]" />
              <span className="truncate">{cityLabel}</span>
            </button>
            <button
              type="button"
              aria-label="Refresh air quality"
              onClick={() => void loadAirQuality(true)}
              className="flex size-[38px] items-center justify-center rounded-full bg-white/[0.06] text-white/65 transition-colors hover:bg-white/[0.12] active:scale-95"
            >
              <RotateCcw className={cn('size-[16px]', loading && 'animate-spin')} />
            </button>
          </div>
        }
      />

      <div className="mt-[16px] flex min-h-0 flex-1 flex-col gap-[12px]">
        <div className="flex flex-1 items-center gap-[22px] rounded-[20px] bg-[#1b1c22] px-[22px]">
          <div
            className="grid size-[108px] shrink-0 place-items-center rounded-full border-[8px] text-[34px] font-bold tabular-nums"
            style={{ borderColor: accent }}
          >
            {data ? data.usAqi : '—'}
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-[13px] font-semibold uppercase tracking-[0.14em] text-white/45">
              US AQI · {cityLabel}
            </div>
            <div className="mt-[6px] truncate text-[28px] font-bold leading-tight" style={{ color: accent }}>
              {data ? data.status : loading ? 'Loading…' : 'Unavailable'}
            </div>
            <div className="mt-[4px] text-[13px] text-white/50">
              {data ? `EU AQI ${data.euAqi} · Auto-synced with Settings` : 'Tap refresh or check city in Settings'}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-4 gap-[10px]">
          {[
            ['PM2.5', data ? `${data.pm25}` : '—', 'µg/m³'],
            ['PM10', data ? `${data.pm10}` : '—', 'µg/m³'],
            ['Ozone', data ? `${data.o3}` : '—', 'µg/m³'],
            ['NO₂', data ? `${data.no2}` : '—', 'µg/m³'],
          ].map(([label, val, unit]) => (
            <div key={label} className="rounded-[16px] bg-white/[0.04] px-[12px] py-[12px]">
              <div className="text-[12px] font-semibold text-white/45">{label}</div>
              <div className="mt-[5px] text-[20px] font-bold tabular-nums leading-none">{val}</div>
              <div className="mt-[3px] text-[11px] text-white/35">{unit}</div>
            </div>
          ))}
        </div>
      </div>
    </Widget>
  )
}
