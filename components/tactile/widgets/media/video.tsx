'use client'

import { useEffect, useRef, useState, type ChangeEvent, type PointerEvent } from 'react'
import { FolderOpen, Link2, Maximize, Pause, Play, SkipBack, Volume2, VolumeX } from 'lucide-react'
import { formatTime, TideLoader, Widget } from '../../ui'

export function VideoWidget() {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const barRef = useRef<HTMLDivElement>(null)
  const drag = useRef(false)
  const objectUrlRef = useRef<string | null>(null)

  const [src, setSrc] = useState('')
  const [title, setTitle] = useState('')
  const [urlInput, setUrlInput] = useState('')
  const [playing, setPlaying] = useState(false)
  const [muted, setMuted] = useState(false)
  const [buffering, setBuffering] = useState(false)
  const [time, setTime] = useState(0)
  const [duration, setDuration] = useState(0)

  useEffect(() => {
    return () => {
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current)
    }
  }, [])

  const onFileSelect = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current)
    const objUrl = URL.createObjectURL(file)
    objectUrlRef.current = objUrl
    setSrc(objUrl)
    setTitle(file.name.replace(/\.[^.]+$/, ''))
    setTime(0)
    setDuration(0)
    setBuffering(true)
    e.target.value = ''
  }

  const loadUrl = () => {
    const clean = urlInput.trim()
    if (!clean) return
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current)
      objectUrlRef.current = null
    }
    setSrc(clean)
    try {
      const u = new URL(clean)
      setTitle(decodeURIComponent(u.pathname.split('/').pop() || u.hostname))
    } catch {
      setTitle('Video Stream')
    }
    setTime(0)
    setDuration(0)
    setBuffering(true)
  }

  const togglePlay = () => {
    const v = videoRef.current
    if (!v) return
    if (v.paused) void v.play().catch(() => {})
    else v.pause()
  }

  const seek = (e: PointerEvent<HTMLDivElement>) => {
    const v = videoRef.current
    const bar = barRef.current
    if (!v || !bar || !duration) return
    const rect = bar.getBoundingClientRect()
    const next = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)) * duration
    v.currentTime = next
    setTime(next)
  }

  const toggleFullscreen = () => {
    const v = videoRef.current
    if (!v) return
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
    else void v.requestFullscreen?.().catch(() => {})
  }

  return (
    <Widget className="relative flex flex-col bg-black">
      <input
        ref={fileInputRef}
        type="file"
        accept="video/*"
        onChange={onFileSelect}
        className="hidden"
      />

      {!src ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-[16px] p-[24px] text-center">
          <div className="flex size-[56px] items-center justify-center rounded-full bg-[#4d8bff]/15 text-[#4d8bff]">
            <Play className="size-[26px] fill-current" />
          </div>
          <div>
            <div className="text-[20px] font-bold text-white">Video Player</div>
            <div className="mt-[4px] text-[13px] text-white/45">
              Select a video file from your device or paste a direct video URL
            </div>
          </div>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex h-[44px] items-center gap-[8px] rounded-[14px] bg-[#46d4bb] px-[20px] text-[14px] font-bold text-[#071c18] transition-transform active:scale-95"
          >
            <FolderOpen className="size-[18px]" />
            Select Video
          </button>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              loadUrl()
            }}
            className="flex w-full max-w-[360px] items-center gap-[8px]"
          >
            <div className="relative min-w-0 flex-1">
              <Link2 className="pointer-events-none absolute left-[12px] top-1/2 size-[14px] -translate-y-1/2 text-white/35" />
              <input
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="Paste .mp4 / video URL…"
                className="h-[38px] w-full rounded-[12px] border border-white/10 bg-white/[0.05] pl-[34px] pr-[12px] text-[13px] text-white outline-none placeholder:text-white/35 focus:border-[#4d8bff]"
              />
            </div>
            <button
              type="submit"
              className="h-[38px] shrink-0 rounded-[12px] bg-white/[0.1] px-[14px] text-[12px] font-bold text-white hover:bg-white/[0.2]"
            >
              Load
            </button>
          </form>
        </div>
      ) : (
        <>
          <video
            ref={videoRef}
            src={src}
            autoPlay
            muted={muted}
            playsInline
            onClick={togglePlay}
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onWaiting={() => setBuffering(true)}
            onCanPlay={() => setBuffering(false)}
            onPlaying={() => setBuffering(false)}
            onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
            onTimeUpdate={(e) => {
              if (!drag.current) setTime(e.currentTarget.currentTime)
            }}
            className="size-full cursor-pointer object-contain"
          />

          {buffering && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/50 backdrop-blur-[2px]">
              <TideLoader size={64} color="#4d8bff" />
            </div>
          )}

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="absolute right-[14px] top-[14px] flex h-[32px] items-center gap-[6px] rounded-full border border-white/15 bg-black/65 px-[12px] text-[11px] font-semibold text-white/85 backdrop-blur-md hover:bg-black/85"
          >
            <FolderOpen className="size-[13px]" />
            Change Video
          </button>

          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[140px] bg-gradient-to-t from-black/85 via-black/40 to-transparent" />

          <div className="absolute inset-x-0 bottom-0 px-[24px] pb-[18px]">
            <div className="truncate text-[18px] font-bold leading-tight text-white">{title || 'Selected Video'}</div>

            <div
              ref={barRef}
              role="slider"
              aria-label="Seek video"
              aria-valuemin={0}
              aria-valuemax={Math.round(duration)}
              aria-valuenow={Math.round(time)}
              tabIndex={0}
              className="relative mt-[10px] h-[24px] cursor-pointer touch-none"
              onPointerDown={(e) => {
                drag.current = true
                e.currentTarget.setPointerCapture(e.pointerId)
                seek(e)
              }}
              onPointerMove={(e) => drag.current && seek(e)}
              onPointerUp={() => (drag.current = false)}
            >
              <div className="absolute inset-x-0 top-1/2 h-[5px] -translate-y-1/2 rounded-full bg-white/30">
                <div
                  className="h-full rounded-full bg-white"
                  style={{ width: `${duration ? (time / duration) * 100 : 0}%` }}
                />
              </div>
              <span
                className="absolute top-1/2 size-[16px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow-lg"
                style={{ left: `${duration ? (time / duration) * 100 : 0}%` }}
              />
            </div>

            <div className="mt-[4px] flex items-center gap-[18px] text-[15px] font-medium">
              <button type="button" aria-label={playing ? 'Pause' : 'Play'} onClick={togglePlay}>
                {playing ? <Pause className="size-[20px] fill-current" /> : <Play className="size-[20px] fill-current" />}
              </button>
              <button
                type="button"
                aria-label="Restart"
                onClick={() => {
                  if (videoRef.current) videoRef.current.currentTime = 0
                  setTime(0)
                }}
              >
                <SkipBack className="size-[19px] fill-current" />
              </button>
              <span className="tabular-nums text-[13px] text-white/85">
                {formatTime(time)} / {formatTime(duration)}
              </span>
              <span className="flex-1" />
              <button type="button" aria-label={muted ? 'Unmute' : 'Mute'} onClick={() => setMuted((m) => !m)}>
                {muted ? <VolumeX className="size-[20px] text-[#f0504f]" /> : <Volume2 className="size-[20px]" />}
              </button>
              <button type="button" aria-label="Fullscreen" onClick={toggleFullscreen}>
                <Maximize className="size-[19px]" />
              </button>
            </div>
          </div>
        </>
      )}
    </Widget>
  )
}
