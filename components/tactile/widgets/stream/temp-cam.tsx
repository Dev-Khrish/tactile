'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Camera, CameraOff, Check, Copy, FlipHorizontal, Monitor, RefreshCw, Video } from 'lucide-react'
import { getApiCandidates } from '@/lib/api'
import { cn } from '@/lib/utils'
import { Widget } from '../../ui'

type CamStatus = {
  active: boolean
  width: number
  height: number
  facing: string
  fps: number
  framesCount: number
  hasFrame: boolean
}

export function TempCamPanel({ compact = false }: { compact?: boolean }) {
  const [mode, setMode] = useState<'send' | 'receive'>('send')
  const [streaming, setStreaming] = useState(false)
  const [facing, setFacing] = useState<'environment' | 'user'>('environment')
  const [mirror, setMirror] = useState(false)
  const [error, setError] = useState('')
  const [copiedUrl, setCopiedUrl] = useState(false)
  const [status, setStatus] = useState<CamStatus>({
    active: false,
    width: 0,
    height: 0,
    facing: 'environment',
    fps: 0,
    framesCount: 0,
    hasFrame: false,
  })

  const videoRef = useRef<HTMLVideoElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const inFlightRef = useRef(false)
  const apiBaseRef = useRef<string | null>(null)

  const resolveBase = useCallback(async (): Promise<string> => {
    if (apiBaseRef.current !== null) return apiBaseRef.current
    for (const c of getApiCandidates()) {
      try {
        const res = await fetch(`${c}/api/cam/status`, { cache: 'no-store', signal: AbortSignal.timeout(2500) })
        if (res.ok) {
          apiBaseRef.current = c
          return c
        }
      } catch {}
    }
    return getApiCandidates()[0] || ''
  }, [])

  const stopSending = useCallback(async () => {
    if (timerRef.current) {
      clearInterval(timerRef.current)
      timerRef.current = null
    }
    if (streamRef.current) {
      for (const t of streamRef.current.getTracks()) t.stop()
      streamRef.current = null
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null
    }
    setStreaming(false)
    try {
      const base = await resolveBase()
      await fetch(`${base}/api/cam/stop`, { method: 'POST', signal: AbortSignal.timeout(2000) })
    } catch {}
  }, [resolveBase])

  const startSending = useCallback(
    async (nextFacing: 'environment' | 'user' = facing) => {
      setError('')
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setError('Camera unavailable — open TACTILE over USB (http://127.0.0.1:3000) or HTTPS.')
        return
      }
      await stopSending()
      try {
        const ms = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: nextFacing },
            width: { ideal: 1280 },
            height: { ideal: 720 },
            frameRate: { ideal: 30 },
          },
          audio: false,
        })
        streamRef.current = ms
        if (videoRef.current) {
          videoRef.current.srcObject = ms
          await videoRef.current.play().catch(() => {})
        }
        setStreaming(true)

        const base = await resolveBase()
        if (!canvasRef.current) canvasRef.current = document.createElement('canvas')

        timerRef.current = setInterval(() => {
          const v = videoRef.current
          const c = canvasRef.current
          if (!v || !c || v.readyState < 2 || v.videoWidth === 0 || inFlightRef.current) return
          const w = Math.min(1280, v.videoWidth)
          const h = Math.round((w * v.videoHeight) / v.videoWidth)
          if (c.width !== w || c.height !== h) {
            c.width = w
            c.height = h
          }
          const ctx = c.getContext('2d')
          if (!ctx) return
          if (mirror) {
            ctx.save()
            ctx.translate(w, 0)
            ctx.scale(-1, 1)
            ctx.drawImage(v, 0, 0, w, h)
            ctx.restore()
          } else {
            ctx.drawImage(v, 0, 0, w, h)
          }
          inFlightRef.current = true
          c.toBlob(
            async (blob) => {
              try {
                if (!blob) return
                await fetch(`${base}/api/cam/frame`, {
                  method: 'POST',
                  headers: {
                    'Content-Type': 'image/jpeg',
                    'X-Cam-Width': String(w),
                    'X-Cam-Height': String(h),
                    'X-Cam-Facing': nextFacing,
                  },
                  body: blob,
                  signal: AbortSignal.timeout(2000),
                })
              } catch {
              } finally {
                inFlightRef.current = false
              }
            },
            'image/jpeg',
            0.72,
          )
        }, 42)
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        setError(msg || 'Could not access device camera.')
        setStreaming(false)
      }
    },
    [facing, mirror, resolveBase, stopSending],
  )

  useEffect(() => {
    let closed = false
    const poll = async () => {
      try {
        const base = await resolveBase()
        const res = await fetch(`${base}/api/cam/status`, { cache: 'no-store', signal: AbortSignal.timeout(2500) })
        if (!res.ok || closed) return
        const data = await res.json()
        if (!closed && data?.ok) setStatus(data)
      } catch {}
    }
    void poll()
    const id = setInterval(() => void poll(), 1500)
    return () => {
      closed = true
      clearInterval(id)
    }
  }, [resolveBase])

  useEffect(() => {
    return () => {
      void stopSending()
    }
  }, [stopSending])

  const mjpegUrl = `${apiBaseRef.current || 'http://127.0.0.1:3000'}/api/cam/mjpeg`

  const copyMjpeg = async () => {
    try {
      await navigator.clipboard?.writeText(mjpegUrl)
    } catch {}
    setCopiedUrl(true)
    setTimeout(() => setCopiedUrl(false), 1800)
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-[10px]">
      {/* Header & Mode Switch */}
      <div className="flex flex-wrap items-center justify-between gap-[8px]">
        <div className="flex items-center gap-[8px]">
          <div className="flex size-[34px] items-center justify-center rounded-full bg-[#46d4bb]/15 text-[#46d4bb]">
            <Camera className="size-[17px]" />
          </div>
          <div>
            <div className="flex items-center gap-[6px]">
              <span className="text-[14px] font-bold text-white">Temp Camera</span>
              {(streaming || status.active) && (
                <span className="rounded-full bg-[#3fd07a]/20 px-[7px] py-[1px] text-[10px] font-bold text-[#3fd07a]">
                  LIVE {status.fps > 0 ? `${status.fps} FPS` : ''}
                </span>
              )}
            </div>
            <div className="text-[11px] text-white/45">
              {status.width > 0 ? `${status.width}×${status.height}` : 'Stream tablet camera to laptop'}
            </div>
          </div>
        </div>

        <div className="flex rounded-full bg-white/[0.05] p-[3px]">
          <button
            type="button"
            onClick={() => setMode('send')}
            className={cn(
              'flex items-center gap-[5px] rounded-full px-[10px] py-[5px] text-[11px] font-semibold transition-colors',
              mode === 'send' ? 'bg-[#46d4bb] text-[#071c18]' : 'text-white/60 hover:text-white',
            )}
          >
            <Video className="size-[12px]" /> Send Cam
          </button>
          <button
            type="button"
            onClick={() => setMode('receive')}
            className={cn(
              'flex items-center gap-[5px] rounded-full px-[10px] py-[5px] text-[11px] font-semibold transition-colors',
              mode === 'receive' ? 'bg-[#46d4bb] text-[#071c18]' : 'text-white/60 hover:text-white',
            )}
          >
            <Monitor className="size-[12px]" /> Laptop Input
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-[10px] border border-[#f0504f]/30 bg-[#f0504f]/10 px-[10px] py-[7px] text-[11px] text-[#ff8a8a]">
          {error}
        </div>
      )}

      {mode === 'send' ? (
        <div className="flex min-h-0 flex-1 flex-col gap-[8px]">
          <div className="relative min-h-0 flex-1 overflow-hidden rounded-[14px] border border-white/[0.08] bg-black/70">
            <video
              ref={videoRef}
              muted
              playsInline
              className={cn('size-full object-cover', mirror && '-scale-x-100', !streaming && 'hidden')}
            />
            {!streaming && (
              <div className="flex size-full flex-col items-center justify-center gap-[8px] p-[16px] text-center">
                <Camera className="size-[26px] text-white/30" />
                <div className="text-[12px] font-semibold text-white/75">Tablet Camera Ready</div>
                <div className="max-w-[260px] text-[11px] text-white/45">
                  Start streaming to send this device&apos;s camera to your laptop at {compact ? '720p' : '1280×720'}.
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-[8px]">
            <button
              type="button"
              onClick={() => (streaming ? void stopSending() : void startSending())}
              className={cn(
                'flex h-[36px] flex-1 items-center justify-center gap-[6px] rounded-[11px] px-[14px] text-[12px] font-bold transition-colors',
                streaming ? 'bg-[#f0504f] text-white' : 'bg-[#46d4bb] text-[#071c18]',
              )}
            >
              {streaming ? <CameraOff className="size-[14px]" /> : <Camera className="size-[14px]" />}
              {streaming ? 'Stop Camera' : 'Start Camera'}
            </button>
            <button
              type="button"
              onClick={() => {
                const next = facing === 'environment' ? 'user' : 'environment'
                setFacing(next)
                if (streaming) void startSending(next)
              }}
              className="flex h-[36px] items-center gap-[5px] rounded-[11px] bg-white/[0.07] px-[11px] text-[11px] font-semibold text-white/85 hover:bg-white/[0.14]"
              title="Switch Front / Back camera"
            >
              <RefreshCw className="size-[13px]" />
              {facing === 'environment' ? 'Back' : 'Front'}
            </button>
            <button
              type="button"
              onClick={() => setMirror((m) => !m)}
              className={cn(
                'flex h-[36px] items-center gap-[5px] rounded-[11px] px-[11px] text-[11px] font-semibold transition-colors',
                mirror ? 'bg-white/20 text-white' : 'bg-white/[0.07] text-white/70 hover:bg-white/[0.14]',
              )}
              title="Mirror horizontal"
            >
              <FlipHorizontal className="size-[13px]" />
              Mirror
            </button>
          </div>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col gap-[8px]">
          <div className="relative min-h-0 flex-1 overflow-hidden rounded-[14px] border border-white/[0.08] bg-black/70">
            {status.active && status.hasFrame ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={mjpegUrl} alt="Tablet camera stream" className="size-full object-contain" />
            ) : (
              <div className="flex size-full flex-col items-center justify-center gap-[6px] p-[16px] text-center">
                <Monitor className="size-[24px] text-white/30" />
                <div className="text-[12px] font-semibold text-white/75">Waiting for tablet camera…</div>
                <div className="max-w-[270px] text-[11px] text-white/45">
                  On your tablet, open Temp Camera → Send Cam → Start Camera.
                </div>
              </div>
            )}
          </div>

          <div className="rounded-[12px] border border-white/[0.08] bg-white/[0.03] p-[10px] text-[11px] text-white/65">
            <div className="flex items-center justify-between gap-[8px]">
              <code className="truncate font-mono text-white/90">{mjpegUrl}</code>
              <button
                type="button"
                onClick={() => void copyMjpeg()}
                className="flex shrink-0 items-center gap-[5px] rounded-[8px] bg-[#46d4bb] px-[9px] py-[5px] text-[11px] font-bold text-[#071c18]"
              >
                {copiedUrl ? <Check className="size-[12px]" /> : <Copy className="size-[12px]" />}
                {copiedUrl ? 'Copied' : 'Copy URL'}
              </button>
            </div>
            <div className="mt-[5px] text-[10px] text-white/45">
              For Zoom/Discord/Meet: open OBS → Add <strong>Media Source</strong> (or Browser Source) with this URL → click <strong>Start Virtual Camera</strong>.
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export function TempCamWidget() {
  return (
    <Widget className="flex flex-col p-[14px]">
      <TempCamPanel />
    </Widget>
  )
}
