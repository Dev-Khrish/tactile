'use client'

import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { Music2, Pause, Play, Repeat, Shuffle, SkipBack, SkipForward, Subtitles } from 'lucide-react'
import { useDevice, useMusic } from '../../store'
import { formatTime, Widget } from '../../ui'
import { cn } from '@/lib/utils'

export function SpotifyWidget() {
  const d = useDevice()
  const m = useMusic()
  const lyricsVisible = d.lyricsVisible
  const setLyricsVisible = (v: boolean) => d.set({ lyricsVisible: v })
  const [containerWidth, setContainerWidth] = useState(0)
  const sizeRef = useRef<HTMLDivElement>(null)
  const barRef = useRef<HTMLDivElement>(null)
  const drag = useRef(false)

  useEffect(() => {
    const element = sizeRef.current
    if (!element) return
    const observer = new ResizeObserver(([entry]) => setContainerWidth(entry.contentRect.width))
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const seekFrom = (e: PointerEvent<HTMLDivElement>) => {
    if (!m.track || !barRef.current) return
    const rect = barRef.current.getBoundingClientRect()
    if (rect.width <= 0) return
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width))
    m.seek(ratio * m.track.duration)
  }

  const track = m.track
  const synced = track?.syncedLyrics
  const lines = track?.lyrics ?? ['Nothing playing']
  let active = 0
  if (track && synced && synced.length > 0) {
    for (let i = 0; i < synced.length; i++) {
      if (synced[i].time <= m.position + 0.2) active = i
      else break
    }
  } else if (track && track.duration > 0) {
    const per = track.duration / Math.max(1, lines.length)
    active = per > 0 ? Math.max(0, Math.min(lines.length - 1, Math.floor(m.position / per))) : 0
  }
  const wide = containerWidth >= 820
  const lyricRowHeight = wide ? Math.max(54, Math.min(78, containerWidth * 0.05)) : Math.max(42, Math.min(56, containerWidth * 0.07))
  const lyricFontSize = wide ? Math.max(24, Math.min(40, containerWidth * 0.025)) : Math.max(18, Math.min(26, containerWidth * 0.042))

  return (
    <Widget className="shadow-[inset_0_0_0_1px_rgba(70,110,255,0.22),inset_0_0_60px_rgba(40,80,255,0.12)]">
      <div
        ref={sizeRef}
        style={{ containerType: 'size' }}
        className={cn(
          'tc-noscroll mx-auto flex h-full w-full max-w-[1280px] flex-col items-center justify-center gap-[min(18px,2.5cqh)] overflow-y-auto px-[clamp(14px,2.4cqw,36px)] py-[min(20px,3cqh)] @min-[820px]:flex-row @min-[820px]:items-center @min-[820px]:justify-center @min-[820px]:gap-[clamp(24px,4cqw,56px)]',
        )}
      >
        <div
          className={cn(
            'flex w-full min-w-0 shrink-0 flex-col items-center justify-center text-center @min-[820px]:w-[clamp(240px,34cqw,400px)]',
          )}
        >
          <div className="flex w-full items-center justify-between gap-[clamp(6px,1cqw,12px)]">
            <div className="flex items-center gap-[clamp(6px,1cqw,10px)] text-[clamp(9px,0.8cqw,12px)] font-semibold uppercase tracking-[0.2em] text-white/45">
              <span className={cn('size-[8px] rounded-full', track ? 'bg-[#1ed760] shadow-[0_0_10px_#1ed760]' : 'bg-white/25')} />
              {track ? 'Live · Spotify' : 'Spotify · Idle'}
            </div>
            <div className="flex items-center gap-[8px]">
              <button type="button" aria-label={lyricsVisible ? 'Hide lyrics' : 'Show lyrics'} aria-pressed={lyricsVisible} onClick={() => setLyricsVisible(!lyricsVisible)} className="rounded-full p-[7px] text-white/35 transition-colors hover:bg-white/10 hover:text-white/75">
                <Subtitles className="size-[15px]" />
              </button>
            </div>
          </div>

          <div className="mt-[min(14px,2cqh)] flex w-full min-w-0 flex-col items-center gap-[min(12px,1.8cqh)]">
            <div className="flex size-[min(150px,34cqh)] shrink-0 items-center justify-center overflow-hidden rounded-[14px] bg-white/[0.04] shadow-xl @min-[820px]:size-[min(220px,36cqh)] @min-[820px]:rounded-[18px]">
              {track ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={track.coverUrl || '/assets/aurora.jpg'}
                  alt={`${track.title} cover art`}
                  className="size-full object-cover"
                  draggable={false}
                />
              ) : (
                <Music2 className="size-[clamp(34px,6cqw,68px)] text-white/20" />
              )}
            </div>
            <div className="w-full min-w-0 text-center">
              <div className="line-clamp-2 break-words text-[clamp(20px,2.4cqw,34px)] font-bold leading-tight">
                {track ? track.title : 'Nothing playing'}
              </div>
              <div className="mt-[4px] truncate text-[clamp(11px,1.2cqw,17px)] font-medium uppercase tracking-[0.04em] text-white/40">
                {track ? track.artist : 'Play a track on Spotify'}
              </div>
            </div>
          </div>

          <div className="mt-[min(16px,2.2cqh)] w-full">
            <div className="hidden" />
            <div className="mt-[min(10px,1.5cqh)] flex items-center gap-[clamp(6px,1.2cqw,14px)] text-[clamp(10px,0.9cqw,13px)] tabular-nums text-white/40">
              <span>{track ? formatTime(m.position) : '0:00'}</span>
              <div
                ref={barRef}
                role="slider"
                aria-label="Seek"
                aria-valuemin={0}
                aria-valuemax={track?.duration ?? 0}
                aria-valuenow={Math.round(m.position)}
                tabIndex={0}
                className="relative h-[24px] flex-1 cursor-pointer touch-none"
                onPointerDown={(e) => {
                  drag.current = true
                  e.currentTarget.setPointerCapture(e.pointerId)
                  seekFrom(e)
                }}
                onPointerMove={(e) => drag.current && seekFrom(e)}
                onPointerUp={() => (drag.current = false)}
              >
                <div className="absolute inset-x-0 top-1/2 h-[4px] -translate-y-1/2 rounded-full bg-white/15">
                  <div
                    className="h-full rounded-full bg-white/75"
                    style={{ width: `${track ? Math.min(100, (m.position / track.duration) * 100) : 0}%` }}
                  />
                </div>
              </div>
              <span>{track ? formatTime(track.duration) : '0:00'}</span>
            </div>
            <div className="mt-[clamp(6px,1cqw,12px)] flex items-center justify-between px-[clamp(4px,1.2cqw,20px)]">
              <button
                type="button"
                aria-label="Shuffle"
                aria-pressed={m.shuffle}
                onClick={() => m.setShuffle(!m.shuffle)}
                className={cn('p-[clamp(5px,0.8cqw,8px)] text-white/45', m.shuffle && 'text-[#3fd07a]')}
              >
                <Shuffle className="size-[clamp(16px,1.8cqw,24px)]" />
              </button>
              <button type="button" aria-label="Previous track" onClick={m.prev} className="p-[clamp(5px,0.8cqw,8px)] text-white/70 active:scale-90">
                <SkipBack className="size-[clamp(16px,1.8cqw,24px)] fill-current" />
              </button>
              <button
                type="button"
                aria-label={m.playing ? 'Pause' : 'Play'}
                onClick={m.toggle}
                className="flex size-[min(64px,15cqh)] items-center justify-center rounded-full bg-white text-black transition-transform active:scale-90"
              >
                {m.playing ? <Pause className="size-[clamp(20px,2.4cqw,30px)] fill-current" /> : <Play className="size-[clamp(20px,2.4cqw,30px)] translate-x-[2px] fill-current" />}
              </button>
              <button type="button" aria-label="Next track" onClick={m.next} className="p-[clamp(5px,0.8cqw,8px)] text-white/70 active:scale-90">
                <SkipForward className="size-[clamp(16px,1.8cqw,24px)] fill-current" />
              </button>
              <button
                type="button"
                aria-label="Repeat"
                aria-pressed={m.repeat}
                onClick={() => m.setRepeat(!m.repeat)}
                className={cn('p-[clamp(5px,0.8cqw,8px)] text-white/45', m.repeat && 'text-[#3fd07a]')}
              >
                <Repeat className="size-[clamp(16px,1.8cqw,24px)]" />
              </button>
            </div>
          </div>
        </div>

        {lyricsVisible && track && (
          <div
            className="relative min-h-[140px] w-full min-w-0 flex-1 overflow-hidden @min-[820px]:h-full @min-[820px]:max-h-[760px]"
            style={{ maskImage: 'linear-gradient(to bottom, transparent, #000 22%, #000 78%, transparent)' }}
          >
            <div
              className="absolute inset-x-0 top-1/2 transition-transform duration-500 ease-out"
              style={{ transform: `translateY(${-active * lyricRowHeight - lyricRowHeight / 2}px)` }}
            >
              {lines.map((line, i) => {
                const seekTime = synced?.[i]?.time
                return (
                  <button
                    key={`${i}-${line}`}
                    type="button"
                    onClick={() => {
                      if (typeof seekTime === 'number') m.seek(seekTime)
                    }}
                    className={cn(
                      'block w-full truncate text-center font-bold tracking-[-0.01em] transition-colors duration-500 @min-[820px]:text-left',
                      i === active ? 'text-white' : i < active ? 'text-white/25 hover:text-white/50' : 'text-white/40 hover:text-white/65',
                    )}
                    style={{ height: lyricRowHeight, lineHeight: `${lyricRowHeight}px`, fontSize: lyricFontSize }}
                  >
                    {line}
                  </button>
                )
              })}
            </div>
          </div>
        )}
      </div>
    </Widget>
  )
}
