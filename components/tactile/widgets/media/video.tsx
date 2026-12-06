'use client'

import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { Maximize, Pause, Play, SkipBack, Volume2 } from 'lucide-react'
import { formatTime, Widget } from '../../ui'

const FRAMES = ['/assets/wing_7.6.png', '/assets/wing_9.6.png']
const DURATION = 237

export function VideoWidget() {
  const [playing, setPlaying] = useState(true)
  const [time, setTime] = useState(90)
  const barRef = useRef<HTMLDivElement>(null)
  const drag = useRef(false)

  useEffect(() => {
    if (!playing) return
    const id = setInterval(() => setTime((t) => (t + 0.5 >= DURATION ? 0 : t + 0.5)), 500)
    return () => clearInterval(id)
  }, [playing])

  const seek = (e: PointerEvent<HTMLDivElement>) => {
    const rect = barRef.current!.getBoundingClientRect()
    setTime(Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)) * DURATION)
  }

  const frame = Math.floor(time / 6) % FRAMES.length

  return (
    <Widget className="bg-black">
      {FRAMES.map((src, i) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={src}
          src={src}
          alt=""
          draggable={false}
          className="absolute inset-0 size-full object-cover transition-opacity duration-[1800ms]"
          style={{
            opacity: frame === i ? 1 : 0,
            animation: playing ? 'tc-kenburns 14s ease-in-out infinite alternate' : undefined,
          }}
        />
      ))}
      <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />
      <div className="absolute inset-x-0 bottom-0 px-[34px] pb-[26px]">
        <div className="text-[36px] font-bold leading-none">Wing It!</div>
        <div className="mt-[8px] text-[17px] text-white/70">Blender Studio · CC BY 4.0</div>
        <div
          ref={barRef}
          role="slider"
          aria-label="Seek video"
          aria-valuemin={0}
          aria-valuemax={DURATION}
          aria-valuenow={Math.round(time)}
          tabIndex={0}
          className="relative mt-[18px] h-[28px] cursor-pointer touch-none"
          onPointerDown={(e) => {
            drag.current = true
            e.currentTarget.setPointerCapture(e.pointerId)
            seek(e)
          }}
          onPointerMove={(e) => drag.current && seek(e)}
          onPointerUp={() => (drag.current = false)}
        >
          <div className="absolute inset-x-0 top-1/2 h-[5px] -translate-y-1/2 rounded-full bg-white/30">
            <div className="h-full rounded-full bg-white" style={{ width: `${(time / DURATION) * 100}%` }} />
          </div>
          <span
            className="absolute top-1/2 size-[20px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow-lg"
            style={{ left: `${(time / DURATION) * 100}%` }}
          />
        </div>
        <div className="mt-[6px] flex items-center gap-[26px] text-[20px] font-medium">
          <button type="button" aria-label={playing ? 'Pause' : 'Play'} onClick={() => setPlaying((p) => !p)}>
            {playing ? <Pause className="size-[24px] fill-current" /> : <Play className="size-[24px] fill-current" />}
          </button>
          <button type="button" aria-label="Restart" onClick={() => setTime(0)}>
            <SkipBack className="size-[22px] fill-current" />
          </button>
          <span className="tabular-nums">
            {formatTime(time)} / {formatTime(DURATION)}
          </span>
          <span className="flex-1" />
          <Volume2 className="size-[24px]" aria-label="Volume" />
          <Maximize className="size-[24px]" aria-label="Fullscreen" />
        </div>
      </div>
    </Widget>
  )
}
