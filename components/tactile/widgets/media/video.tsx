'use client'

import { useEffect, useRef, useState, type ChangeEvent, type PointerEvent } from 'react'
import { Film, FolderOpen, Link2, Maximize, Pause, Play, RotateCcw, SkipBack, Volume2, VolumeX } from 'lucide-react'
import { getApiBase } from '@/lib/api'
import { formatTime, TideLoader, Widget } from '../../ui'

type PcVideoItem = {
  id: string
  name: string
  fileName: string
  size: number
  url: string
}

export function VideoWidget() {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const barRef = useRef<HTMLDivElement>(null)
  const drag = useRef(false)
  const objectUrlRef = useRef<string | null>(null)

  const [src, setSrc] = useState('')
  const [title, setTitle] = useState('')
  const [urlInput, setUrlInput] = useState('')
  const [pcVideos, setPcVideos] = useState<PcVideoItem[]>([])
  const [loadingList, setLoadingList] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [muted, setMuted] = useState(false)
  const [buffering, setBuffering] = useState(false)
  const [time, setTime] = useState(0)
  const [duration, setDuration] = useState(0)

  const base = getApiBase()

  const loadPcVideos = async () => {
    setLoadingList(true)
    try {
      const res = await fetch(`${base}/api/videos`, { cache: 'no-store', signal: AbortSignal.timeout(4000) })
      if (res.ok) {
        const data = await res.json()
        setPcVideos(Array.isArray(data?.videos) ? data.videos : [])
      }
    } catch {}
    setLoadingList(false)
  }

  useEffect(() => {
    void loadPcVideos()
    return () => {
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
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

  const playUrl = (nextUrl: string, nextTitle: string) => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current)
      objectUrlRef.current = null
    }
    setSrc(nextUrl)
    setTitle(nextTitle)
    setTime(0)
    setDuration(0)
    setBuffering(true)
  }

  const loadUrl = () => {
    const clean = urlInput.trim()
    if (!clean) return
    let label = 'Video Stream'
    try {
      const u = new URL(clean)
      label = decodeURIComponent(u.pathname.split('/').pop() || u.hostname)
    } catch {}
    playUrl(clean, label)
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
    <Widget className="relative flex flex-col bg-[#121318]">
      <input
        ref={fileInputRef}
        type="file"
        accept="video/*"
        onChange={onFileSelect}
        className="hidden"
      />

      {!src ? (
        <div className="flex min-h-0 flex-1 flex-col gap-[12px] p-[20px]">
          <div className="flex items-center justify-between gap-[10px]">
            <div className="flex items-center gap-[10px]">
              <div className="flex size-[36px] items-center justify-center rounded-full bg-[#4d8bff]/15 text-[#4d8bff]">
                <Play className="size-[18px] fill-current" />
              </div>
              <div>
                <div className="text-[17px] font-bold leading-tight text-white">Video Player</div>
                <div className="text-[11px] text-white/45">PC Videos, device file, or URL</div>
              </div>
            </div>
            <div className="flex items-center gap-[6px]">
              <button
                type="button"
                onClick={() => void loadPcVideos()}
                aria-label="Refresh PC videos"
                className="flex size-[34px] items-center justify-center rounded-full bg-white/[0.06] text-white/70 hover:bg-white/[0.12]"
              >
                <RotateCcw className={`size-[14px] ${loadingList ? 'animate-spin' : ''}`} />
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex h-[34px] items-center gap-[6px] rounded-[11px] bg-[#46d4bb] px-[12px] text-[12px] font-bold text-[#071c18] active:scale-95"
              >
                <FolderOpen className="size-[14px]" />
                Device File
              </button>
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault()
              loadUrl()
            }}
            className="flex items-center gap-[8px]"
          >
            <div className="relative min-w-0 flex-1">
              <Link2 className="pointer-events-none absolute left-[11px] top-1/2 size-[14px] -translate-y-1/2 text-white/35" />
              <input
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="Paste .mp4 / video URL…"
                className="h-[36px] w-full rounded-[11px] border border-white/10 bg-black/35 pl-[32px] pr-[12px] text-[12px] text-white outline-none placeholder:text-white/35 focus:border-[#4d8bff]"
              />
            </div>
            <button
              type="submit"
              className="h-[36px] shrink-0 rounded-[11px] bg-white/[0.08] px-[14px] text-[12px] font-bold text-white hover:bg-white/[0.16]"
            >
              Play URL
            </button>
          </form>

          <div className="tc-noscroll flex min-h-0 flex-1 flex-col gap-[6px] overflow-y-auto">
            {pcVideos.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-[6px] rounded-[14px] border border-dashed border-white/10 p-[16px] text-center text-[12px] text-white/40">
                <Film className="size-[22px] opacity-50" />
                <span>{loadingList ? 'Scanning PC Videos folder…' : 'No videos found in your PC Videos folder'}</span>
              </div>
            ) : (
              pcVideos.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => playUrl(`${base}${v.url}`, v.name)}
                  className="flex items-center gap-[10px] rounded-[12px] border border-white/[0.06] bg-white/[0.03] px-[12px] py-[9px] text-left transition-colors hover:border-[#4d8bff]/50 hover:bg-white/[0.07]"
                >
                  <Play className="size-[14px] shrink-0 text-[#4d8bff]" />
                  <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-white">{v.name}</span>
                  <span className="shrink-0 text-[11px] tabular-nums text-white/40">
                    {Math.max(1, Math.round(v.size / (1024 * 1024)))} MB
                  </span>
                </button>
              ))
            )}
          </div>
        </div>
      ) : (
        <div className="relative flex min-h-0 flex-1 flex-col bg-black">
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
            onClick={() => {
              setSrc('')
              setPlaying(false)
            }}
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
        </div>
      )}
    </Widget>
  )
}
