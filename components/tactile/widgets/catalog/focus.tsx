'use client'

import { useEffect, useState } from 'react'
import { Pause, Play, Timer } from 'lucide-react'
import { Widget, WidgetHeader } from '../../ui'

export function FocusTimer() {
  const [running, setRunning] = useState(false)
  const [seconds, setSeconds] = useState(25 * 60)

  useEffect(() => {
    if (!running || seconds === 0) return
    const interval = window.setInterval(() => setSeconds((value) => Math.max(0, value - 1)), 1000)
    return () => window.clearInterval(interval)
  }, [running, seconds])

  const minutes = Math.floor(seconds / 60).toString().padStart(2, '0')
  const remainder = (seconds % 60).toString().padStart(2, '0')

  return (
    <Widget className="flex flex-col px-[28px] pb-[26px] pt-[28px]">
      <WidgetHeader icon={<Timer />} label="DEEP WORK" title="Focus session" />
      <div className="mt-[22px] flex flex-1 flex-col items-center justify-center rounded-[22px] bg-[#1b1c22]">
        <div className="text-[170px] font-semibold leading-none tracking-[-0.06em] tabular-nums">
          {minutes}:{remainder}
        </div>
        <div className="mt-[12px] text-[18px] text-white/45">25 min focus · 5 min break</div>
      </div>
      <button
        type="button"
        onClick={() => setRunning((value) => !value)}
        className="mt-[14px] flex h-[68px] items-center justify-center gap-[10px] rounded-[18px] bg-[#46d4bb] text-[20px] font-bold text-[#071c18] transition-transform active:scale-[0.98]"
      >
        {running ? <Pause /> : <Play />} {running ? 'Pause session' : 'Start focus'}
      </button>
    </Widget>
  )
}
