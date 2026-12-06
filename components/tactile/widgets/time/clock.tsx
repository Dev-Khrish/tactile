'use client'

import { useEffect, useState } from 'react'
import { Widget, useTick } from '../../ui'
import { useDevice } from '../../store'

export function ClockWidget() {
  const tick = useTick(1000)
  const { timezone, timeFormat } = useDevice()
  const [now, setNow] = useState<Date | null>(null)
  useEffect(() => setNow(new Date()), [tick])
  const tzOpt = timezone && timezone !== 'auto' ? { timeZone: timezone } : {}
  const hour12 = timeFormat === '12h'
  const parts = now
    ? new Intl.DateTimeFormat('en-US', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12,
        ...tzOpt,
      }).formatToParts(now)
    : []
  const getPart = (t: string) => parts.find((p) => p.type === t)?.value ?? '00'
  const hh = now ? getPart('hour') : '--'
  const mm = now ? getPart('minute') : '--'
  const ss = now ? getPart('second') : '--'
  const dayPeriod = hour12 && now ? parts.find((p) => p.type === 'dayPeriod')?.value : undefined
  return (
    <Widget className="flex flex-col items-center justify-center bg-[#14151a] px-[14px]">
      <div className="max-w-full truncate text-[clamp(10px,1.4cqw,13px)] font-semibold uppercase tracking-[0.26em] text-white/40">
        {now ? now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', ...tzOpt }) : ''}
      </div>
      <div className="mt-[8px] max-w-full whitespace-nowrap text-[clamp(46px,20cqw,165px)] font-bold leading-none tracking-[-0.04em] tabular-nums">
        {hh}
        <span style={{ animation: 'tc-blink 1s steps(1) infinite' }} className="text-white/35">
          :
        </span>
        {mm}
      </div>
      <div className="mt-[4px] text-[clamp(20px,5cqw,42px)] font-medium tabular-nums text-white/35">
        {ss}
        {dayPeriod && <span className="ml-[10px] text-[clamp(14px,3cqw,26px)] uppercase text-white/45">{dayPeriod}</span>}
      </div>
    </Widget>
  )
}
