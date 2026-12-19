'use client'

import { useEffect, useRef, useState } from 'react'
import { Check, Copy, Film, FolderOpen, History, Mic, MicOff, X } from 'lucide-react'
import { Pressable, TideLoader, Widget } from '../../ui'
import { useDevice } from '../../store'
import { pushDeckNotification } from '../../top-bar'
import { cn } from '@/lib/utils'
import { getApiCandidates } from '@/lib/api'

type ClipItem = {
  id: string
  name: string
  source?: string
  durationSec: number
  createdAt: number
  size: number
  url: string
  thumbUrl?: string
}

const METER_BARS = 40
const MSE_MIME = 'video/mp4; codecs="avc1.42E01E, mp4a.40.2"'
const CACHE_EVICT_MS = 5 * 60 * 1000

type ClipMemEntry = {
  totalSize: number
  chunkBytes: number
  durationSec: number
  fragmented: boolean
  chunks: Uint8Array[]
  offset: number
  headEndOffset: number
}

function formatDuration(sec: number): string {
  const s = Math.max(0, Math.round(sec))
  const m = Math.floor(s / 60)
  const rem = s % 60
  return `${m}:${rem.toString().padStart(2, '0')}`
}

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function formatAgo(ts: number): string {
  const diff = Math.max(0, Math.floor((Date.now() - ts) / 1000))
  if (diff < 60) return 'just now'
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`
  const d = new Date(ts)
  return `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]}`
}

function formatTime(ts: number): string {
  const d = new Date(ts)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

function formatMb(bytes: number): string {
  if (!bytes) return '0 MB'
  const mb = bytes / (1024 * 1024)
  return mb >= 1000 ? `${(mb / 1024).toFixed(1)} GB` : `${Math.max(1, Math.round(mb))} MB`
}

export function ClipsWidget() {
  const d = useDevice()
  const cacheInTab = d.cacheClipsInTab !== false

  const [buffering, setBuffering] = useState(false)
  const [bufferedSec, setBufferedSec] = useState(0)
  const [includeMic, setIncludeMic] = useState(true)
  const [shadowplay, setShadowplay] = useState(false)
  const [totalBytes, setTotalBytes] = useState(0)
  const [clips, setClips] = useState<ClipItem[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [nameDraft, setNameDraft] = useState('')
  const [saving, setSaving] = useState(false)
  const [clippedBanner, setClippedBanner] = useState(false)
  const [copiedFile, setCopiedFile] = useState(false)
  const [statusMsg, setStatusMsg] = useState('')
  const [cachedUrls, setCachedUrls] = useState<Record<string, string>>({})
  const [streamStatus, setStreamStatus] = useState('')
  const [videoReady, setVideoReady] = useState(false)
  const [visibleCount, setVisibleCount] = useState(25)

  const videoRef = useRef<HTMLVideoElement | null>(null)
  const blobCacheRef = useRef<Map<string, string>>(new Map())
  const clipMemRef = useRef<Map<string, ClipMemEntry>>(new Map())
  const evictTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map())
  const base = getApiCandidates()[0] || ''

  const fetchState = async () => {
    for (const candidate of getApiCandidates()) {
      try {
        const res = await fetch(`${candidate}/api/clips`, { cache: 'no-store', signal: AbortSignal.timeout(4000) })
        if (!res.ok) continue
        const data = await res.json()
        setBuffering(Boolean(data.buffering))
        setBufferedSec(Number(data.bufferedSec || 0))
        if (typeof data.includeMic === 'boolean') setIncludeMic(data.includeMic)
        setShadowplay(Boolean(data.shadowplay))
        setTotalBytes(Number(data.totalBytes || 0))
        if (Array.isArray(data.clips)) setClips(data.clips)
        return
      } catch {}
    }
  }

  useEffect(() => {
    void fetchState()
    const id = setInterval(() => void fetchState(), 4000)
    return () => clearInterval(id)
  }, [])

  useEffect(() => {
    if (!cacheInTab) {
      for (const t of evictTimersRef.current.values()) clearTimeout(t)
      evictTimersRef.current.clear()
      for (const u of blobCacheRef.current.values()) URL.revokeObjectURL(u)
      blobCacheRef.current.clear()
      clipMemRef.current.clear()
      setCachedUrls({})
    }
  }, [cacheInTab])

  useEffect(() => {
    return () => {
      for (const t of evictTimersRef.current.values()) clearTimeout(t)
      evictTimersRef.current.clear()
      for (const u of blobCacheRef.current.values()) URL.revokeObjectURL(u)
      blobCacheRef.current.clear()
      clipMemRef.current.clear()
    }
  }, [])

  // Pre-cache the first ~10 seconds of top clips on capable devices; skip on <=3GB RAM tablets
  const lowMemDevice = typeof navigator !== 'undefined' && 'deviceMemory' in navigator && Number((navigator as { deviceMemory?: number }).deviceMemory || 4) <= 3
  const top20Key = lowMemDevice ? '' : clips.slice(0, 6).map((c) => c.id).join(',')
  useEffect(() => {
    if (!cacheInTab || !top20Key) return
    let cancelled = false
    const queue = clips.slice(0, 6)
    let cursor = 0

    const worker = async () => {
      while (!cancelled) {
        const idx = cursor++
        if (idx >= queue.length) return
        const c = queue[idx]
        if (!c || clipMemRef.current.has(c.id) || blobCacheRef.current.has(c.id)) continue
        try {
          const metaUrl = `${base}${c.url.replace('/api/clips/file/', '/api/clips/meta/')}`
          const previewUrl = `${base}${c.url.replace('/api/clips/file/', '/api/clips/preview/')}`
          const metaRes = await fetch(metaUrl, { signal: AbortSignal.timeout(15000) })
          if (!metaRes.ok || cancelled) continue
          const meta = await metaRes.json()
          const totalSize = Number(meta.size || 0)
          const chunkBytes = Number(meta.chunkBytes || 0)
          const durationSec = Math.max(1, Number(meta.durationSec || c.durationSec || 90))
          if (!meta.fragmented || totalSize <= 0 || chunkBytes <= 0) continue

          const tenSecBytes = Math.min(totalSize, Math.max(chunkBytes, Math.round((totalSize / durationSec) * 10)))
          const res = await fetch(previewUrl, {
            headers: { Range: `bytes=0-${tenSecBytes - 1}` },
            signal: AbortSignal.timeout(20000),
          })
          if (!res.ok || cancelled) continue
          const buf = await res.arrayBuffer()
          if (cancelled) return
          const headArr = new Uint8Array(buf)
          clipMemRef.current.set(c.id, {
            totalSize,
            chunkBytes,
            durationSec,
            fragmented: true,
            chunks: [headArr],
            offset: headArr.byteLength,
            headEndOffset: headArr.byteLength,
          })
        } catch {}
      }
    }

    void Promise.all([worker(), worker()])
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [top20Key, cacheInTab, base])

  const reportActivity = (id: string, kind: 'hover' | 'play') => {
    void fetch(`${base}/api/clips/activity`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, kind }),
    }).catch(() => {})
  }

  const selectedClip = clips.find((c) => c.id === selectedId) || null

  // Adaptive Chunked MSE Player: uses pre-cached first 10s immediately, caches rest while playing, evicts tail after 5m closed
  useEffect(() => {
    if (!selectedClip) {
      setStreamStatus('')
      return
    }
    const clipId = selectedClip.id
    const pendingEvict = evictTimersRef.current.get(clipId)
    if (pendingEvict) {
      clearTimeout(pendingEvict)
      evictTimersRef.current.delete(clipId)
    }

    setNameDraft(selectedClip.name)
    setCopiedFile(false)
    setVideoReady(false)
    reportActivity(clipId, 'play')

    const videoEl = videoRef.current
    if (!videoEl) return

    // Already fully cached in tab RAM
    const existingBlob = cacheInTab ? blobCacheRef.current.get(clipId) : undefined
    if (existingBlob) {
      videoEl.src = existingBlob
      setStreamStatus('Cached in tab RAM')
      return
    }

    let cancelled = false
    const previewUrl = `${base}${selectedClip.url.replace('/api/clips/file/', '/api/clips/preview/')}`
    const metaUrl = `${base}${selectedClip.url.replace('/api/clips/file/', '/api/clips/meta/')}`

    const startAdaptivePlayback = async () => {
      try {
        let mem = cacheInTab ? clipMemRef.current.get(clipId) : undefined
        if (!mem) {
          const metaRes = await fetch(metaUrl, { signal: AbortSignal.timeout(60000) })
          if (cancelled) return
          if (!metaRes.ok) {
            videoEl.src = previewUrl
            return
          }
          const meta = await metaRes.json()
          mem = {
            totalSize: Number(meta.size || 0),
            chunkBytes: Number(meta.chunkBytes || 0),
            durationSec: Math.max(1, Number(meta.durationSec || selectedClip.durationSec || 90)),
            fragmented: Boolean(meta.fragmented),
            chunks: [],
            offset: 0,
            headEndOffset: 0,
          }
        }

        const { totalSize, chunkBytes, durationSec, fragmented } = mem
        const canMse =
          cacheInTab &&
          fragmented &&
          totalSize > 0 &&
          chunkBytes > 0 &&
          typeof MediaSource !== 'undefined' &&
          MediaSource.isTypeSupported(MSE_MIME)

        if (!canMse) {
          videoEl.src = previewUrl
          if (cacheInTab) {
            setStreamStatus('Caching in tab…')
            const r = await fetch(previewUrl)
            if (r.ok && !cancelled) {
              const b = await r.blob()
              const obj = URL.createObjectURL(b)
              blobCacheRef.current.set(clipId, obj)
              setCachedUrls((p) => ({ ...p, [clipId]: obj }))
              setStreamStatus('Cached in tab RAM')
            }
          }
          return
        }

        const ms = new MediaSource()
        const msUrl = URL.createObjectURL(ms)
        videoEl.src = msUrl

        ms.addEventListener('sourceopen', async () => {
          if (cancelled) return
          let sb: SourceBuffer
          try {
            sb = ms.addSourceBuffer(MSE_MIME)
          } catch {
            URL.revokeObjectURL(msUrl)
            videoEl.src = previewUrl
            return
          }

          const appendBuf = (buf: ArrayBuffer | Uint8Array) =>
            new Promise<void>((resolve, reject) => {
              if (cancelled) return reject(new Error('cancelled'))
              const onEnd = () => {
                sb.removeEventListener('updateend', onEnd)
                sb.removeEventListener('error', onErr)
                resolve()
              }
              const onErr = () => {
                sb.removeEventListener('updateend', onEnd)
                sb.removeEventListener('error', onErr)
                reject(new Error('SourceBuffer error'))
              }
              sb.addEventListener('updateend', onEnd)
              sb.addEventListener('error', onErr)
              sb.appendBuffer(buf as BufferSource)
            })

          const chunks: Uint8Array[] = [...mem!.chunks]
          let offset = mem!.offset
          const tenSecStep = Math.max(chunkBytes, Math.round((totalSize / durationSec) * 10))
          let stepBytes = tenSecStep
          let startedPlay = false

          try {
            // Immediately feed pre-cached first 10s chunks so playback starts right away
            if (chunks.length > 0) {
              for (const existing of chunks) {
                if (cancelled) break
                await appendBuf(existing)
              }
              if (!cancelled) {
                startedPlay = true
                setVideoReady(true)
                void videoEl.play().catch(() => {})
                const cachedSec = Math.min(durationSec, Math.round((offset / totalSize) * durationSec))
                setStreamStatus(`Cached ${cachedSec}s/${durationSec}s · Instant`)
              }
            }

            while (offset < totalSize && !cancelled) {
              const end = Math.min(totalSize - 1, offset + stepBytes - 1)
              const t0 = performance.now()
              const res = await fetch(previewUrl, {
                headers: { Range: `bytes=${offset}-${end}` },
                signal: AbortSignal.timeout(25000),
              })
              if (!res.ok) throw new Error('Chunk fetch failed')
              const buf = await res.arrayBuffer()
              if (cancelled) break

              const elapsedSec = Math.max(0.05, (performance.now() - t0) / 1000)
              const chunkDuration = (buf.byteLength / totalSize) * durationSec
              const speedRatio = chunkDuration / elapsedSec

              const arr = new Uint8Array(buf)
              chunks.push(arr)
              await appendBuf(arr)
              offset = end + 1

              clipMemRef.current.set(clipId, {
                totalSize,
                chunkBytes,
                durationSec,
                fragmented: true,
                chunks: [...chunks],
                offset,
                headEndOffset: mem!.headEndOffset || arr.byteLength,
              })

              if (!startedPlay) {
                startedPlay = true
                void videoEl.play().catch(() => {})
              }

              const cachedSec = Math.min(durationSec, Math.round((offset / totalSize) * durationSec))
              setStreamStatus(`Cached ${cachedSec}s/${durationSec}s · ${speedRatio.toFixed(1)}x`)

              if (speedRatio >= 3) stepBytes = Math.min(totalSize - offset, chunkBytes * 2)
              else if (speedRatio < 1.2) stepBytes = Math.max(256 * 1024, Math.floor(chunkBytes * 0.6))
            }

            if (!cancelled && ms.readyState === 'open') {
              ms.endOfStream()
              const fullBlob = new Blob(chunks as BlobPart[], { type: 'video/mp4' })
              const fullObj = URL.createObjectURL(fullBlob)
              blobCacheRef.current.set(clipId, fullObj)
              setCachedUrls((p) => ({ ...p, [clipId]: fullObj }))
              setStreamStatus('Cached in tab RAM')
            }
          } catch {
            if (!cancelled) {
              setStreamStatus('')
              videoEl.src = previewUrl
            }
          }
        })
      } catch {
        if (!cancelled) videoEl.src = previewUrl
      }
    }

    void startAdaptivePlayback()
    return () => {
      cancelled = true
      if (cacheInTab) {
        const timer = setTimeout(() => {
          evictTimersRef.current.delete(clipId)
          const oldUrl = blobCacheRef.current.get(clipId)
          if (oldUrl) {
            URL.revokeObjectURL(oldUrl)
            blobCacheRef.current.delete(clipId)
          }
          setCachedUrls((p) => {
            if (!p[clipId]) return p
            const next = { ...p }
            delete next[clipId]
            return next
          })
          // Trim tail chunks after 5m closed, keeping only the initial 10s head if present
          const cur = clipMemRef.current.get(clipId)
          if (cur && cur.chunks.length > 1) {
            const head = cur.chunks[0]
            clipMemRef.current.set(clipId, {
              ...cur,
              chunks: head ? [head] : [],
              offset: head ? head.byteLength : 0,
            })
          }
        }, CACHE_EVICT_MS)
        evictTimersRef.current.set(clipId, timer)
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedClip?.id, cacheInTab])

  const postClipApi = async (path: string, body: Record<string, unknown>, timeoutMs = 5000) => {
    for (const candidate of getApiCandidates()) {
      try {
        const res = await fetch(`${candidate}${path}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(timeoutMs),
        })
        if (!res.ok) continue
        return await res.json()
      } catch {}
    }
    return null
  }

  const toggleBuffer = async () => {
    const action = shadowplay && !buffering ? 'shadowplay_toggle' : buffering ? 'stop' : 'start'
    await postClipApi('/api/clips/buffer', { action, includeMic })
    void fetchState()
  }

  const toggleMic = async () => {
    const next = !includeMic
    setIncludeMic(next)
    await postClipApi('/api/clips/mic', { includeMic: next })
    void fetchState()
  }

  const clipThat = async () => {
    if (saving) return
    setSaving(true)
    setStatusMsg('')
    try {
      const data = await postClipApi(
        '/api/clips/save',
        { durationSec: 90, mode: shadowplay && !buffering ? 'shadowplay' : 'auto' },
        18000,
      )
      if (data?.ok) {
        setClippedBanner(true)
        setTimeout(() => setClippedBanner(false), 3000)
        pushDeckNotification({ title: 'Clipped 1m 30s', body: data.clip?.name || 'Saved to Clips', tone: 'success', mode: 'process' })
        await fetchState()
      } else if (data?.error) {
        setStatusMsg(String(data.error))
        setTimeout(() => setStatusMsg(''), 3500)
      }
    } finally {
      setSaving(false)
    }
  }

  const saveRename = async () => {
    if (!selectedClip) return
    const next = nameDraft.trim()
    if (!next || next === selectedClip.name) return
    const data = await postClipApi('/api/clips/rename', { id: selectedClip.id, name: next })
    if (data?.ok && Array.isArray(data.clips)) {
      setClips(data.clips)
      const updated = data.clips.find((c: ClipItem) => c.name === next)
      if (updated) setSelectedId(updated.id)
    }
  }

  const copyFile = async () => {
    if (!selectedClip) return
    const data = await postClipApi('/api/clips/copy-file', { id: selectedClip.id })
    if (data?.ok) {
      setCopiedFile(true)
      setTimeout(() => setCopiedFile(false), 2000)
    }
  }

  const showInFolder = async () => {
    if (!selectedClip) return
    await postClipApi('/api/clips/show-in-folder', { id: selectedClip.id })
  }

  const removeClip = async (id: string) => {
    const data = await postClipApi('/api/clips/delete', { id })
    if (data?.ok) {
      const oldBlob = blobCacheRef.current.get(id)
      if (oldBlob) {
        URL.revokeObjectURL(oldBlob)
        blobCacheRef.current.delete(id)
      }
      if (selectedId === id) setSelectedId(null)
      await fetchState()
    }
  }

  const bufferOn = buffering || shadowplay
  const fillBars = shadowplay && !buffering ? METER_BARS : Math.round((Math.min(90, bufferedSec) / 90) * METER_BARS)

  // Player View
  if (selectedClip) {
    return (
      <Widget className="@container flex flex-col p-[clamp(14px,2cqw,20px)]">
        <div className="relative min-h-0 flex-1 overflow-hidden rounded-[14px] bg-black">
          <video
            ref={videoRef}
            key={selectedClip.id}
            controls
            autoPlay
            muted
            playsInline
            preload="auto"
            onLoadedData={() => setVideoReady(true)}
            onCanPlay={() => setVideoReady(true)}
            onPlaying={() => setVideoReady(true)}
            className="size-full object-contain"
          />
          {!videoReady && (
            <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-[10px] bg-[#0c0e14]/95">
              {selectedClip.thumbUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={`${base}${selectedClip.thumbUrl}`}
                  alt=""
                  className="pointer-events-none absolute inset-0 size-full object-cover opacity-20 blur-md"
                />
              )}
              <TideLoader size={68} />
              <span className="relative text-[11px] font-semibold text-white/70">
                {streamStatus || 'Loading clip…'}
              </span>
            </div>
          )}
          {streamStatus && (
            <div className="pointer-events-none absolute left-[10px] top-[10px] rounded-full bg-black/85 px-[9px] py-[3px] text-[10px] font-semibold text-[#3fd07a]">
              {streamStatus}
            </div>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault()
            void saveRename()
          }}
          className="mt-[10px] flex shrink-0 items-center justify-between gap-[10px]"
        >
          <input
            value={nameDraft}
            onChange={(e) => setNameDraft(e.target.value)}
            onBlur={() => void saveRename()}
            placeholder="Name this clip"
            className="min-w-0 flex-1 rounded-[10px] border border-white/10 bg-[#151821] px-[10px] py-[6px] text-[14px] font-semibold text-white outline-none placeholder:text-white/40 focus:border-[#3fd07a]"
          />
          <button
            type="button"
            onClick={() => setSelectedId(null)}
            aria-label="Close player"
            className="flex size-[26px] shrink-0 items-center justify-center rounded-full text-white/60 transition-colors hover:bg-white/[0.1] hover:text-white"
          >
            <X className="size-[15px]" />
          </button>
        </form>

        <div className="mt-[4px] flex shrink-0 items-center justify-between gap-[10px] text-[11px] text-white/45">
          <span className="truncate">
            <strong className="font-semibold text-white/85">{formatDuration(selectedClip.durationSec)}</strong> long ·{' '}
            <strong className="font-semibold text-white/85">{formatMb(selectedClip.size)}</strong> ·{' '}
            {formatAgo(selectedClip.createdAt)} · {formatTime(selectedClip.createdAt)}
          </span>
          <span className="shrink-0 text-[10px] text-white/30 @max-[480px]:hidden">
            Muted so the replay buffer doesn&apos;t record it
          </span>
        </div>

        <div className="mt-[10px] grid shrink-0 grid-cols-3 gap-[8px]">
          <button
            type="button"
            onClick={() => void copyFile()}
            className="flex h-[42px] items-center justify-center gap-[6px] rounded-[11px] bg-[#22c55e] px-[10px] text-[12px] font-bold text-[#052010] transition-transform hover:brightness-110 active:scale-[0.98]"
          >
            {copiedFile ? <Check className="size-[14px]" /> : <Copy className="size-[14px]" />}
            <span>{copiedFile ? 'Copied!' : 'Copy file'}</span>
          </button>
          <button
            type="button"
            onClick={() => void showInFolder()}
            className="flex h-[42px] items-center justify-center gap-[6px] rounded-[11px] bg-white/[0.07] px-[10px] text-[12px] font-semibold text-white/85 hover:bg-white/[0.12]"
          >
            <FolderOpen className="size-[14px]" />
            <span className="truncate">Show in folder</span>
          </button>
          <button
            type="button"
            onClick={() => void removeClip(selectedClip.id)}
            className="flex h-[42px] items-center justify-center rounded-[11px] bg-white/[0.07] px-[10px] text-[12px] font-semibold text-white/85 hover:bg-[#f0504f]/25 hover:text-[#ff7b7b]"
          >
            Delete
          </button>
        </div>
      </Widget>
    )
  }

  // Scrollable Small-Square Clips Grid (4-5 per row, dedicated title below, custom scrollbar)
  return (
    <Widget className="@container flex flex-col p-[clamp(14px,2cqw,20px)]">
      {/* Header */}
      <div className="flex shrink-0 items-center justify-between gap-[10px]">
        <button
          type="button"
          onClick={() => void toggleBuffer()}
          className="flex items-center gap-[10px] text-left"
          title="Toggle Replay Buffer"
        >
          <span className="flex size-[32px] shrink-0 items-center justify-center rounded-full bg-white/[0.07] text-white/75">
            <History className="size-[15px]" />
          </span>
          <span className="leading-tight">
            <span className="flex items-center gap-[5px] text-[10px] font-bold uppercase tracking-[0.12em] text-white/50">
              <span className={cn('size-[6px] rounded-full', bufferOn ? 'bg-[#22c55e]' : 'bg-white/30')} />
              {bufferOn ? 'REPLAY BUFFER ON' : 'REPLAY BUFFER OFF'}
            </span>
            <span className="block text-[16px] font-bold text-white">Clips</span>
          </span>
        </button>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            aria-pressed={includeMic}
            aria-label={includeMic ? 'Mute recording microphone' : 'Enable recording microphone'}
            onClick={() => void toggleMic()}
            className={cn(
              'flex h-7 items-center gap-1 rounded-full border px-2.5 text-[11px] font-semibold transition-colors',
              includeMic
                ? 'border-[#46d4bb]/40 bg-[#46d4bb]/15 text-[#46d4bb] hover:bg-[#46d4bb]/25'
                : 'border-white/10 bg-white/[0.05] text-white/50 hover:text-white',
            )}
          >
            {includeMic ? <Mic className="size-3" /> : <MicOff className="size-3" />}
            <span>{includeMic ? 'Mic On' : 'Mic Off'}</span>
          </button>
          <div className="shrink-0 text-[12px] text-white/45">
            <strong className="font-bold text-white/85">{clips.length}</strong> clips ·{' '}
            <strong className="font-bold text-white/85">{formatMb(totalBytes)}</strong>
          </div>
        </div>
      </div>

      {/* Top Full-Width Clipped / Buffer Meter Bar */}
      <button
        type="button"
        disabled={saving}
        onClick={() => void clipThat()}
        className={cn(
          'mt-[10px] flex h-[48px] w-full shrink-0 items-center justify-between gap-[12px] rounded-[14px] border px-[14px] text-left transition-all active:scale-[0.99]',
          clippedBanner
            ? 'border-[#22c55e]/50 bg-gradient-to-r from-[#13291c] via-[#173624] to-[#112419]'
            : 'border-white/[0.08] bg-[#13171d] hover:border-[#22c55e]/40',
          saving && 'opacity-75',
        )}
      >
        <span className="flex shrink-0 items-center gap-[8px] text-[14px] font-bold text-white">
          <Check className={cn('size-[15px]', clippedBanner || bufferOn ? 'text-[#22c55e]' : 'text-white/40')} />
          <span>{saving ? 'Clipping…' : clippedBanner ? 'Clipped' : 'Clip that'}</span>
        </span>

        <span className="flex min-w-0 flex-1 flex-col items-end justify-center gap-[2px] overflow-hidden">
          <span className="flex w-full items-center justify-end gap-[2.5px]" aria-hidden="true">
            {Array.from({ length: METER_BARS }).map((_, idx) => {
              const lit = bufferOn && idx >= METER_BARS - fillBars
              const opacity = lit ? 0.25 + ((idx + 1) / METER_BARS) * 0.75 : 1
              return (
                <span
                  key={idx}
                  className={cn('h-[20px] w-[3px] shrink-0 rounded-[1.5px]', lit ? 'bg-[#22c55e]' : 'bg-white/[0.08]')}
                  style={lit ? { opacity } : undefined}
                />
              )
            })}
          </span>
          <span className="flex w-full justify-between text-[8px] font-medium text-white/35">
            <span>-1:30</span>
            <span>now</span>
          </span>
        </span>
      </button>

      {statusMsg && (
        <div className="mt-[6px] shrink-0 truncate rounded-[8px] bg-white/[0.06] px-[10px] py-[4px] text-[11px] text-white/80">
          {statusMsg}
        </div>
      )}

      {/* Scrollable Panel with Custom Scrollbar + Small Squares (4-5 per row) + Dedicated Title Space Below */}
      <div className="tc-scrollbar mt-[10px] grid min-h-0 flex-1 grid-cols-4 content-start gap-x-[8px] gap-y-[12px] overflow-y-auto overscroll-contain pr-[6px] @min-[520px]:grid-cols-5 @max-[380px]:grid-cols-3">
        {clips.length === 0 ? (
          <div className="col-span-4 flex flex-col items-center justify-center gap-[6px] rounded-[14px] border border-dashed border-white/10 p-[16px] text-center @min-[520px]:col-span-5 @max-[380px]:col-span-3">
            <Film className="size-[22px] text-white/30" />
            <div className="text-[13px] font-semibold text-white/70">No clips yet</div>
            <div className="text-[11px] text-white/45">Click Clip that above to save the last 1m 30s.</div>
          </div>
        ) : (
          <>
          {clips.slice(0, visibleCount).map((c) => {
            const isCached = Boolean(cachedUrls[c.id])
            return (
              <div key={c.id} className="min-w-0" onMouseEnter={() => reportActivity(c.id, 'hover')}>
                <Pressable
                  onPress={() => setSelectedId(c.id)}
                  label={`Play ${c.name}`}
                  className="group flex w-full min-w-0 flex-col text-left"
                >
                {/* Clean Square Thumbnail */}
                <div className="relative aspect-square w-full overflow-hidden rounded-t-[10px] border border-b-0 border-white/[0.08] bg-black transition-colors group-hover:border-white/25">
                  {c.thumbUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={`${base}${c.thumbUrl}`}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      className="size-full object-cover"
                      draggable={false}
                    />
                  ) : (
                    <div className="flex size-full items-center justify-center bg-white/[0.04]">
                      <Film className="size-[18px] text-white/25" />
                    </div>
                  )}
                  <span className="absolute bottom-[4px] right-[4px] rounded-[4px] bg-black/80 px-[4px] py-[1px] text-[9px] font-bold text-white">
                    {formatDuration(c.durationSec)}
                  </span>
                  {isCached && (
                    <span
                      className="absolute left-[4px] top-[4px] size-[6px] rounded-full bg-[#3fd07a] shadow-[0_0_6px_#3fd07a]"
                      title="Cached in tab"
                    />
                  )}
                </div>

                {/* Dedicated Title Box Below Square */}
                <div className="min-w-0 rounded-b-[10px] border border-white/[0.08] bg-[#161922] px-[7px] py-[6px] transition-colors group-hover:border-white/25 group-hover:bg-[#1b1f2a]">
                  <div className="truncate text-[11px] font-bold leading-tight text-white/95 group-hover:text-white">
                    {c.name}
                  </div>
                  <div className="mt-[2px] truncate text-[9px] font-medium text-white/45">
                    {formatAgo(c.createdAt)} · {formatMb(c.size)}
                  </div>
                </div>
                </Pressable>
              </div>
            )
          })}
          {clips.length > visibleCount && (
            <button
              type="button"
              onClick={() => setVisibleCount((n) => n + 25)}
              className="col-span-4 rounded-[10px] border border-white/10 bg-white/[0.04] py-[8px] text-[11px] font-semibold text-white/75 hover:bg-white/[0.08] @min-[520px]:col-span-5 @max-[380px]:col-span-3"
            >
              Show more ({clips.length - visibleCount} remaining)
            </button>
          )}
          </>
        )}
      </div>
    </Widget>
  )
}
