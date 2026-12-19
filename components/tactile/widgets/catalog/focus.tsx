'use client'

import { useEffect, useState } from 'react'
import { Pause, Play, Timer } from 'lucide-react'
import { Widget, WidgetHeader } from '../../ui'

export function FocusTimer() {
  const [running, setRunning] = useState(false)
  const [seconds, setSeconds] = useState(25 * 60)

  useEffect(() => {
    if (!running) return
    const interval = window.setInterval(() => {
      setSeconds((value) => {
        if (value <= 1) {
          setRunning(false)
          return 0
        }
        return value - 1
      })
    }, 1000)
    return () => window.clearInterval(interval)
  }, [running])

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
      <div className="mt-[14px] flex gap-[10px]">
        <button
          type="button"
          onClick={() => {
            if (seconds === 0) setSeconds(25 * 60)
            setRunning((value) => !value)
          }}
          className="flex h-[68px] flex-1 items-center justify-center gap-[10px] rounded-[18px] bg-[#46d4bb] text-[20px] font-bold text-[#071c18] transition-transform active:scale-[0.98]"
        >
          {running ? <Pause /> : <Play />} {seconds === 0 ? 'Restart focus' : running ? 'Pause session' : 'Start focus'}
        </button>
        {seconds !== 25 * 60 && (
          <button
            type="button"
            onClick={() => {
              setRunning(false)
              setSeconds(25 * 60)
            }}
            className="flex h-[68px] items-center justify-center rounded-[18px] bg-white/[0.08] px-[20px] text-[16px] font-bold text-white/80 hover:bg-white/[0.14]"
          >
            Reset
          </button>
        )}
      </div>
    </Widget>
  )
}
