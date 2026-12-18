'use client'

import { useEffect, useState } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight, Plus, X } from 'lucide-react'
import { getApiCandidates } from '@/lib/api'
import { cn } from '@/lib/utils'
import { Widget, WidgetHeader } from '../../ui'
import { useDevice, type CalendarEvent } from '../../store'

const CAL_COLORS = ['#4d7bff', '#2fc4a8', '#f0504f', '#f2b53a', '#be82f5']
type HolidayItem = { date: string; name: string }
const HOLIDAY_MEM_CACHE = new Map<string, { ts: number; label?: string; holidays: HolidayItem[] }>()
const HOLIDAY_TTL_MS = 24 * 60 * 60 * 1000

function readCachedYearHolidays(place: string, year: number): { ts: number; label?: string; holidays: HolidayItem[] } | null {
  const key = `${place.toLowerCase()}:${year}`
  const mem = HOLIDAY_MEM_CACHE.get(key)
  if (mem && Date.now() - mem.ts < HOLIDAY_TTL_MS) return mem
  try {
    const raw = localStorage.getItem(`tactile-holidays-v1:${key}`)
    if (!raw) return null
    const parsed = JSON.parse(raw) as { ts: number; label?: string; holidays: HolidayItem[] }
    if (parsed && Array.isArray(parsed.holidays) && Date.now() - parsed.ts < HOLIDAY_TTL_MS) {
      HOLIDAY_MEM_CACHE.set(key, parsed)
      return parsed
    }
  } catch {}
  return null
}

function writeCachedYearHolidays(place: string, year: number, entry: { ts: number; label?: string; holidays: HolidayItem[] }) {
  const key = `${place.toLowerCase()}:${year}`
  HOLIDAY_MEM_CACHE.set(key, entry)
  try {
    localStorage.setItem(`tactile-holidays-v1:${key}`, JSON.stringify(entry))
  } catch {}
}

function regionTodayIso(timezone?: string): string {
  try {
    const opts: Intl.DateTimeFormatOptions = {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      ...(timezone && timezone !== 'auto' ? { timeZone: timezone } : {}),
    }
    const parts = new Intl.DateTimeFormat('en-CA', opts).formatToParts(new Date())
    const y = parts.find((p) => p.type === 'year')?.value
    const m = parts.find((p) => p.type === 'month')?.value
    const d = parts.find((p) => p.type === 'day')?.value
    if (y && m && d) return `${y}-${m}-${d}`
  } catch {}
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

export function CalendarWidget() {
  const d = useDevice()
  const events = d.calendarEvents ?? []
  const todayStr = regionTodayIso(d.timezone)
  const [todayY, todayM] = todayStr.split('-').map(Number)

  const viewYear = d.calendarView?.viewYear ?? todayY
  const viewMonth = d.calendarView?.viewMonth ?? todayM - 1
  const selectedDate = d.calendarView?.selectedDate ?? todayStr
  const setCalView = (patch: Partial<{ viewYear: number; viewMonth: number; selectedDate: string }>) =>
    d.set({ calendarView: { viewYear, viewMonth, selectedDate, ...patch } })
  const [holidays, setHolidays] = useState<HolidayItem[]>([])
  const [regionLabel, setRegionLabel] = useState(d.location || 'Local')
  const [adding, setAdding] = useState(false)
  const [title, setTitle] = useState('')
  const [time, setTime] = useState('19:00')
  const [color, setColor] = useState(CAL_COLORS[0])

  useEffect(() => {
    const nextToday = regionTodayIso(d.timezone)
    const [y, m] = nextToday.split('-').map(Number)
    if (!d.calendarView) {
      d.set({ calendarView: { viewYear: y, viewMonth: m - 1, selectedDate: nextToday } })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d.timezone, d.location])

  useEffect(() => {
    let cancelled = false
    const place = d.location || 'auto'
    setRegionLabel(place === 'auto' ? 'Auto' : place)
    const years = [viewYear - 1, viewYear, viewYear + 1]

    const syncFromCache = () => {
      const merged = new Map<string, string>()
      let labelFound = ''
      for (const yr of years) {
        const entry = readCachedYearHolidays(place, yr)
        if (!entry) continue
        if (entry.label) labelFound = entry.label
        for (const h of entry.holidays) {
          if (h.date && h.name && !merged.has(h.date)) merged.set(h.date, h.name)
        }
      }
      if (!cancelled) {
        setHolidays(Array.from(merged.entries()).map(([date, name]) => ({ date, name })))
        if (labelFound) setRegionLabel(labelFound)
      }
    }

    syncFromCache()

    const loadMissing = async () => {
      await Promise.all(
        years.map(async (yr) => {
          if (readCachedYearHolidays(place, yr)) return
          for (const base of getApiCandidates()) {
            try {
              const res = await fetch(
                `${base}/api/holidays?place=${encodeURIComponent(place)}&year=${yr}`,
                { cache: 'no-store', signal: AbortSignal.timeout(5000) },
              )
              if (!res.ok) continue
              const data = await res.json()
              if (data?.ok) {
                const label = data.place && data.countryCode ? `${data.place} · ${data.countryCode}` : undefined
                writeCachedYearHolidays(place, yr, {
                  ts: Date.now(),
                  label,
                  holidays: Array.isArray(data.holidays) ? data.holidays : [],
                })
              }
              return
            } catch {}
          }
        }),
      )
      syncFromCache()
    }
    void loadMissing()
    return () => {
      cancelled = true
    }
  }, [d.location, viewYear])

  const shiftMonth = (delta: number) => {
    const next = new Date(viewYear, viewMonth + delta, 1)
    setCalView({ viewYear: next.getFullYear(), viewMonth: next.getMonth() })
  }

  const jumpToToday = () => {
    const nextToday = regionTodayIso(d.timezone)
    const [y, m] = nextToday.split('-').map(Number)
    setCalView({ viewYear: y, viewMonth: m - 1, selectedDate: nextToday })
  }

  const addEvent = () => {
    const clean = title.trim()
    if (!clean) return
    const next: CalendarEvent = {
      id: `ev-${Date.now().toString(36)}`,
      title: clean,
      time: time || '09:00',
      date: selectedDate,
      color,
    }
    d.set({ calendarEvents: [...events, next] })
    setTitle('')
    setAdding(false)
  }

  const removeEvent = (id: string) => {
    d.set({ calendarEvents: events.filter((ev) => ev.id !== id) })
  }

  const firstDay = new Date(viewYear, viewMonth, 1).getDay()
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate()
  const monthLabel = new Date(viewYear, viewMonth, 1).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  })

  const holidayMap = new Map<string, string>()
  for (const h of holidays) {
    if (h.date && h.name) holidayMap.set(h.date, h.name)
  }
  const eventDates = new Set(events.map((e) => e.date))

  const selectedHoliday = holidayMap.get(selectedDate)
  const dayEvents = events
    .filter((ev) => ev.date === selectedDate)
    .sort((a, b) => a.time.localeCompare(b.time))
  const selectedLabel = new Date(`${selectedDate}T00:00:00`).toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  })

  const monthPrefix = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-`
  const upcomingMonthHolidays = holidays.filter((h) => h.date.startsWith(monthPrefix) && h.date >= selectedDate).slice(0, 3)

  return (
    <Widget className="@container flex flex-col p-[clamp(14px,1.8cqw,24px)]">
      <WidgetHeader
        icon={<CalendarDays />}
        label={regionLabel}
        title={monthLabel}
        right={
          <div className="flex items-center gap-[6px]">
            <button
              type="button"
              aria-label="Previous month"
              onClick={() => shiftMonth(-1)}
              className="flex size-[38px] items-center justify-center rounded-full bg-white/[0.06] text-white/75 hover:bg-white/[0.12]"
            >
              <ChevronLeft className="size-[18px]" />
            </button>
            <button
              type="button"
              onClick={jumpToToday}
              className="rounded-full bg-white/[0.06] px-[12px] py-[7px] text-[12px] font-semibold text-white/80 hover:bg-white/[0.12]"
            >
              Today
            </button>
            <button
              type="button"
              aria-label="Next month"
              onClick={() => shiftMonth(1)}
              className="flex size-[38px] items-center justify-center rounded-full bg-white/[0.06] text-white/75 hover:bg-white/[0.12]"
            >
              <ChevronRight className="size-[18px]" />
            </button>
            <button
              type="button"
              aria-label="Add event"
              onClick={() => setAdding((v) => !v)}
              className={cn(
                'ml-[2px] flex size-[38px] items-center justify-center rounded-full transition-colors',
                adding ? 'bg-[#46d4bb] text-[#071c18]' : 'bg-white/[0.06] text-white/75 hover:bg-white/[0.12]',
              )}
            >
              {adding ? <X className="size-[17px]" /> : <Plus className="size-[17px]" />}
            </button>
          </div>
        }
      />

      {adding && (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            addEvent()
          }}
          className="mt-[12px] flex flex-col gap-[8px] rounded-[16px] bg-[#1b1c22] p-[12px]"
        >
          <input
            aria-label="Event title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={`Add event on ${selectedLabel}…`}
            autoFocus
            className="h-9 rounded-xl border border-white/10 bg-black/35 px-3 text-sm text-white placeholder:text-white/35"
          />
          <div className="flex flex-wrap items-center gap-2">
            <input
              aria-label="Event time"
              type="time"
              value={time}
              onChange={(e) => setTime(e.target.value)}
              className="h-8 rounded-lg border border-white/10 bg-black/35 px-2.5 text-xs text-white"
            />
            <div className="flex items-center gap-[6px]">
              {CAL_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  className={cn('size-[20px] rounded-full', color === c && 'ring-2 ring-white ring-offset-2 ring-offset-[#1b1c22]')}
                  style={{ background: c }}
                  aria-label={`Color ${c}`}
                />
              ))}
            </div>
            <button
              type="submit"
              className="ml-auto rounded-[9px] bg-[#46d4bb] px-[14px] py-[6px] text-[12px] font-bold text-[#071c18]"
            >
              Add
            </button>
          </div>
        </form>
      )}

      <div className="mt-[14px] flex min-h-0 flex-1 flex-col">
        <div className="grid grid-cols-7 gap-[6px] text-center text-[11px] font-semibold uppercase tracking-wider text-white/35">
          {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day) => (
            <div key={day}>{day}</div>
          ))}
        </div>
        <div className="mt-[6px] grid min-h-0 flex-1 grid-cols-7 gap-[6px]">
          {Array.from({ length: firstDay }, (_, i) => (
            <div key={`pad-${i}`} />
          ))}
          {Array.from({ length: daysInMonth }, (_, i) => {
            const dayNum = i + 1
            const iso = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`
            const isSelected = iso === selectedDate
            const isToday = iso === todayStr
            const hasEvent = eventDates.has(iso)
            const hasHoliday = holidayMap.has(iso)
            return (
              <button
                key={iso}
                type="button"
                title={holidayMap.get(iso) || undefined}
                onClick={() => setCalView({ selectedDate: iso })}
                className={cn(
                  'relative flex flex-col items-center justify-center rounded-[12px] text-[15px] font-semibold transition-colors',
                  isSelected
                    ? 'bg-[#46d4bb] text-[#071c18]'
                    : isToday
                      ? 'border border-[#46d4bb]/70 bg-[#46d4bb]/12 text-[#46d4bb]'
                      : hasHoliday
                        ? 'bg-[#f2b53a]/10 text-[#f2b53a] hover:bg-[#f2b53a]/18'
                        : 'bg-white/[0.03] text-white/80 hover:bg-white/[0.08]',
                )}
              >
                <span>{dayNum}</span>
                {(hasEvent || hasHoliday) && (
                  <span className="mt-[2px] flex items-center gap-[3px]">
                    {hasHoliday && (
                      <span className={cn('size-[4px] rounded-full', isSelected ? 'bg-[#071c18]' : 'bg-[#f2b53a]')} />
                    )}
                    {hasEvent && (
                      <span className={cn('size-[4px] rounded-full', isSelected ? 'bg-[#071c18]' : 'bg-[#46d4bb]')} />
                    )}
                  </span>
                )}
              </button>
            )
          })}
        </div>
      </div>

      <div className="mt-[10px] flex min-h-[48px] items-center gap-[10px] rounded-[14px] bg-white/[0.035] px-[14px] py-[8px]">
        <span className="shrink-0 text-[12px] font-bold uppercase tracking-wider text-white/45">{selectedLabel}</span>
        <div className="tc-noscroll flex min-w-0 flex-1 items-center gap-[8px] overflow-x-auto">
          {selectedHoliday && (
            <span className="shrink-0 rounded-full bg-[#f2b53a]/15 px-[10px] py-[4px] text-[12px] font-semibold text-[#f2b53a]">
              {selectedHoliday}
            </span>
          )}
          {dayEvents.map((ev) => (
            <span
              key={ev.id}
              className="flex shrink-0 items-center gap-[6px] rounded-full bg-white/[0.07] px-[10px] py-[4px] text-[12px] font-semibold text-white"
            >
              <span className="size-[7px] rounded-full" style={{ background: ev.color }} />
              <span>{ev.time} {ev.title}</span>
              <button
                type="button"
                aria-label={`Remove ${ev.title}`}
                onClick={() => removeEvent(ev.id)}
                className="text-white/40 hover:text-[#f0504f]"
              >
                <X className="size-[12px]" />
              </button>
            </span>
          ))}
          {!selectedHoliday && dayEvents.length === 0 && (
            upcomingMonthHolidays.length > 0 ? (
              upcomingMonthHolidays.map((h) => (
                <button
                  key={h.date}
                  type="button"
                  onClick={() => setCalView({ selectedDate: h.date })}
                  className="shrink-0 rounded-full bg-[#f2b53a]/12 px-[10px] py-[4px] text-[12px] font-semibold text-[#f2b53a] hover:bg-[#f2b53a]/20"
                >
                  {h.date.slice(5)} · {h.name}
                </button>
              ))
            ) : (
              <span className="text-[12px] text-white/35">No holidays or events</span>
            )
          )}
        </div>
      </div>
    </Widget>
  )
}
