'use client'

import { useEffect, useState } from 'react'
import { Widget, useTick } from '../../ui'
import { useDeviceShallow } from '../../store'

export function ClockWidget() {
  const tick = useTick(1000)
  const { timezone, timeFormat } = useDeviceShallow((s) => ({ timezone: s.timezone, timeFormat: s.timeFormat }))
  const [now, setNow] = useState<Date | null>(null)
  useEffect(() => setNow(new Date()), [tick])
  const tzOpt = timezone && timezone !== 'auto' ? { timeZone: timezone } : {}
  const hour12 = timeFormat === '12h'
  let parts: Intl.DateTimeFormatPart[] = []
  if (now) {
    try {
      parts = new Intl.DateTimeFormat('en-US', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12,
        ...tzOpt,
      }).formatToParts(now)
    } catch {
      parts = new Intl.DateTimeFormat('en-US', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12,
      }).formatToParts(now)
    }
  }
  const getPart = (t: string) => parts.find((p) => p.type === t)?.value ?? '00'
  const hh = now ? getPart('hour') : '--'
  const mm = now ? getPart('minute') : '--'
  const ss = now ? getPart('second') : '--'
  const dayPeriod = hour12 && now ? parts.find((p) => p.type === 'dayPeriod')?.value : undefined
  return (
    <Widget className="flex flex-col items-center justify-center px-3.5">
      <div className="max-w-full truncate text-[clamp(10px,1.4cqw,13px)] font-semibold uppercase tracking-[0.24em] text-white/45">
        {now ? new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long', ...tzOpt }).format(now) : ''}
      </div>
      <div className="tc-mono mt-2 max-w-full whitespace-nowrap text-[clamp(44px,18cqw,152px)] font-bold leading-none tracking-[-0.04em] tabular-nums text-white">
        {hh}
        <span style={{ animation: 'tc-blink 1s steps(1) infinite' }} className="text-white/35">
          :
        </span>
        {mm}
      </div>
      <div className="tc-mono mt-1 text-[clamp(18px,4.5cqw,38px)] font-medium tabular-nums text-white/40">
        {ss}
        {dayPeriod && <span className="ml-2.5 text-[clamp(13px,2.8cqw,24px)] uppercase text-white/50">{dayPeriod}</span>}
      </div>
    </Widget>
  )
}
