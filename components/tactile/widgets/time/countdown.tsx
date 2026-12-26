'use client'

import { useEffect, useRef, useState } from 'react'
import { Pause, Pencil, Play, RotateCcw, Timer, Volume2, VolumeX } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Pressable, Widget, WidgetHeader } from '../../ui'
import { useDevice, type CountdownState } from '../../store'
import { useLiveServices } from '../../live-services'

const COUNTDOWN_PRESETS = [
  { label: '1m', sec: 60 },
  { label: '5m', sec: 300 },
  { label: '10m', sec: 600 },
  { label: '15m', sec: 900 },
  { label: '30m', sec: 1800 },
  { label: '1h', sec: 3600 },
]

function playCountdownChime() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    if (!AudioCtx) return
    const ctx = new AudioCtx()
    ;[523.25, 659.25, 783.99].forEach((freq, idx) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.value = freq
      const start = ctx.currentTime + idx * 0.14
      gain.gain.setValueAtTime(0.001, start)
      gain.gain.exponentialRampToValueAtTime(0.1, start + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.45)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(start)
      osc.stop(start + 0.5)
    })
    setTimeout(() => void ctx.close(), 1200)
  } catch {}
}

const DEFAULT_CD: CountdownState = {
  title: 'Countdown',
  mode: 'duration',
  durationSec: 300,
  left: 300,
  running: false,
  endAt: null,
  targetDateStr: '',
  muted: false,
}

export function CountdownWidget() {
  const d = useDevice()
  const { countdownFinishedSeq } = useLiveServices()
  const cd = d.countdown ?? DEFAULT_CD
  const setCd = (patch: Partial<typeof DEFAULT_CD>) => d.set({ countdown: { ...cd, ...patch } })

  const [displayLeft, setDisplayLeft] = useState(cd.left)
  const [editing, setEditing] = useState(false)
  const [customMin, setCustomMin] = useState('5')
  const [finishedAlert, setFinishedAlert] = useState(false)
  const seenFinishSeqRef = useRef(countdownFinishedSeq)

  useEffect(() => {
    if (countdownFinishedSeq > seenFinishSeqRef.current) {
      seenFinishSeqRef.current = countdownFinishedSeq
      setFinishedAlert(true)
      const t = setTimeout(() => setFinishedAlert(false), 3500)
      return () => clearTimeout(t)
    }
  }, [countdownFinishedSeq])

  useEffect(() => {
    if (!cd.running) {
      setDisplayLeft(cd.left)
      return
    }
    const tick = () => {
      const target =
        cd.mode === 'date' && cd.targetDateStr
          ? new Date(cd.targetDateStr).getTime()
          : cd.endAt
      if (!target || Number.isNaN(target)) return
      const rem = Math.max(0, Math.ceil((target - Date.now()) / 1000))
      setDisplayLeft(rem)
    }
    tick()
    const id = setInterval(tick, 250)
    return () => clearInterval(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cd.running, cd.mode, cd.endAt, cd.targetDateStr, cd.left])

  const startOrPause = () => {
    if (cd.running) {
      setCd({ running: false, endAt: null, left: displayLeft })
      return
    }
    const base = displayLeft > 0 ? displayLeft : cd.durationSec
    setFinishedAlert(false)
    setCd({
      running: true,
      left: base,
      endAt: cd.mode === 'duration' ? Date.now() + base * 1000 : null,
    })
  }

  const selectPreset = (sec: number) => {
    setFinishedAlert(false)
    setCd({
      mode: 'duration',
      durationSec: sec,
      left: sec,
      endAt: null,
      running: false,
    })
  }

  const reset = () => {
    setFinishedAlert(false)
    if (cd.mode === 'date' && cd.targetDateStr) {
      const diff = Math.max(0, Math.ceil((new Date(cd.targetDateStr).getTime() - Date.now()) / 1000))
      setCd({ running: false, endAt: null, left: diff })
    } else {
      setCd({ running: false, endAt: null, left: cd.durationSec })
    }
  }

  const days = Math.floor(displayLeft / 86400)
  const hrs = Math.floor((displayLeft % 86400) / 3600)
  const mins = Math.floor((displayLeft % 3600) / 60)
  const secs = displayLeft % 60
  const display =
    days > 0
      ? `${days}d ${hrs.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`
      : hrs > 0
        ? `${hrs}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`
        : `${mins}:${secs.toString().padStart(2, '0')}`

  return (
    <Widget className="flex flex-col px-[28px] pb-[24px] pt-[28px]">
      <WidgetHeader
        icon={<Timer />}
        label={cd.mode === 'date' ? 'EVENT COUNTDOWN' : 'TIMER'}
        title={cd.title || 'Countdown'}
        right={
          <div className="flex items-center gap-[8px]">
            <button
              type="button"
              aria-label={cd.muted ? 'Unmute chime' : 'Mute chime'}
              onClick={() => setCd({ muted: !cd.muted })}
              className="flex size-[44px] items-center justify-center rounded-full bg-white/[0.06] text-white/70 hover:bg-white/[0.12]"
            >
              {cd.muted ? <VolumeX className="size-[18px]" /> : <Volume2 className="size-[18px]" />}
            </button>
            <button
              type="button"
              aria-label="Edit countdown"
              onClick={() => setEditing((v) => !v)}
              className={cn(
                'flex size-[44px] items-center justify-center rounded-full transition-colors',
                editing ? 'bg-[#46d4bb] text-[#071c18]' : 'bg-white/[0.06] text-white/70 hover:bg-white/[0.12]',
              )}
            >
              <Pencil className="size-[18px]" />
            </button>
          </div>
        }
      />

      {editing ? (
        <div className="mt-[16px] flex min-h-0 flex-1 flex-col gap-[14px] rounded-[20px] bg-[#1b1c22] p-[18px]">
          <input
            aria-label="Countdown title"
            value={cd.title}
            onChange={(e) => setCd({ title: e.target.value })}
            placeholder="Event or timer name…"
            className="h-10 rounded-xl border border-white/10 bg-black/35 px-3 text-sm font-semibold text-white"
          />
          <div className="flex gap-[8px]">
            <button
              type="button"
              onClick={() => setCd({ mode: 'duration', running: false, endAt: null })}
              className={cn(
                'flex-1 rounded-[12px] py-[9px] text-[14px] font-semibold',
                cd.mode === 'duration' ? 'bg-[#46d4bb] text-[#071c18]' : 'bg-white/[0.06] text-white/65',
              )}
            >
              Duration Timer
            </button>
            <button
              type="button"
              onClick={() => setCd({ mode: 'date', running: false, endAt: null })}
              className={cn(
                'flex-1 rounded-[12px] py-[9px] text-[14px] font-semibold',
                cd.mode === 'date' ? 'bg-[#46d4bb] text-[#071c18]' : 'bg-white/[0.06] text-white/65',
              )}
            >
              Target Date & Time
            </button>
          </div>
          {cd.mode === 'duration' ? (
            <div className="flex flex-col gap-[10px]">
              <div className="flex flex-wrap gap-[8px]">
                {COUNTDOWN_PRESETS.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => selectPreset(p.sec)}
                    className={cn(
                      'rounded-full px-[14px] py-[7px] text-[14px] font-semibold',
                      cd.durationSec === p.sec ? 'bg-white text-black' : 'bg-white/[0.07] text-white/75',
                    )}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  const m = Math.max(1, Math.min(1440, Number(customMin) || 5))
                  selectPreset(Math.round(m * 60))
                }}
                className="flex items-center gap-[8px]"
              >
                <input
                  type="number"
                  aria-label="Custom minutes"
                  min={1}
                  max={1440}
                  value={customMin}
                  onChange={(e) => setCustomMin(e.target.value)}
                  className="h-9 w-24 rounded-xl border border-white/10 bg-black/35 px-3 text-sm text-white"
                />
                <span className="text-[14px] text-white/50">minutes</span>
                <button
                  type="submit"
                  className="ml-auto rounded-[10px] bg-[#46d4bb] px-[14px] py-[8px] text-[13px] font-bold text-[#071c18]"
                >
                  Apply
                </button>
              </form>
            </div>
          ) : (
            <input
              aria-label="Target date and time"
              type="datetime-local"
              value={cd.targetDateStr}
              onChange={(e) => {
                const val = e.target.value
                const diff = val ? Math.max(0, Math.ceil((new Date(val).getTime() - Date.now()) / 1000)) : 0
                setCd({ targetDateStr: val, left: diff, running: Boolean(val), endAt: null })
              }}
              className="h-10 rounded-xl border border-white/10 bg-black/35 px-3 text-sm text-white"
            />
          )}
          <button
            type="button"
            onClick={() => setEditing(false)}
            className="mt-auto rounded-[12px] bg-white/10 py-[10px] text-[14px] font-bold text-white hover:bg-white/20"
          >
            Done
          </button>
        </div>
      ) : (
        <>
          <div
            className={cn(
              'flex flex-1 items-center justify-center font-bold leading-none tabular-nums tracking-[-0.03em] transition-colors',
              days > 0 ? 'text-[clamp(44px,6cqw,86px)]' : hrs > 0 ? 'text-[clamp(64px,8cqw,112px)]' : 'text-[clamp(84px,11cqw,148px)]',
              finishedAlert && 'text-[#46d4bb]',
            )}
          >
            {display}
          </div>
          {cd.mode === 'duration' && (
            <div className="mb-[12px] flex justify-center gap-[8px]">
              {COUNTDOWN_PRESETS.slice(0, 4).map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => selectPreset(p.sec)}
                  className={cn(
                    'rounded-full px-[12px] py-[5px] text-[12px] font-semibold transition-colors',
                    cd.durationSec === p.sec ? 'bg-[#46d4bb]/20 text-[#46d4bb]' : 'bg-white/[0.05] text-white/45 hover:text-white',
                  )}
                >
                  {p.label}
                </button>
              ))}
            </div>
          )}
          <div className="flex gap-[12px]">
            <Pressable
              onPress={startOrPause}
              label={cd.running ? 'Pause' : 'Start'}
              className="flex h-[72px] flex-1 items-center justify-center gap-[10px] rounded-[20px] bg-[#46d4bb] text-[20px] font-bold text-[#071c18]"
            >
              {cd.running ? <Pause className="size-[22px]" /> : <Play className="size-[22px]" />}
              {cd.running ? 'Pause' : displayLeft === 0 ? 'Restart' : 'Start'}
            </Pressable>
            <Pressable
              onPress={reset}
              label="Reset"
              className="flex h-[72px] flex-1 items-center justify-center gap-[10px] rounded-[20px] bg-[#1b1c22] text-[20px] font-bold"
            >
              <RotateCcw className="size-[22px]" />
              Reset
            </Pressable>
          </div>
        </>
      )}
    </Widget>
  )
}
