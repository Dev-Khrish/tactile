'use client'

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  Aperture,
  ArrowUpRight,
  ChevronsUp,
  Circle,
  Eye,
  EyeOff,
  GripVertical,
  History,
  Layers,
  Mic,
  MicOff,
  Radio,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'
import { Pressable, Widget, WidgetHeader, useTick } from '../../ui'
import { useDevice } from '../../store'
import { pushDeckNotification } from '../../top-bar'
import { cn } from '@/lib/utils'
import { getApiCandidates } from '@/lib/api'

const SCENE_COLORS = ['#3fd07a', '#5b72ff', '#f2b53a', '#e0509a', '#d8ad78', '#f58a3c']
const HOLD_MS = 550

type ObsSourceItem = {
  id: number
  name: string
  enabled: boolean
  kind?: string
}

type ObsInputItem = {
  name: string
  kind?: string
  muted: boolean
  volumeMul: number
  volumeDb: number
}

type ObsSnapshot = {
  connected?: boolean
  scenes?: string[]
  sourcesByScene?: Record<string, ObsSourceItem[]>
  inputs?: ObsInputItem[]
  currentScene?: string
  live?: boolean
  recording?: boolean
  durationMs?: number
  fps?: number
}

function reorderList<T>(list: T[], from: number, to: number): T[] {
  if (from < 0 || from >= list.length || to < 0 || to >= list.length || from === to) return list
  const next = [...list]
  const [item] = next.splice(from, 1)
  next.splice(to, 0, item)
  return next
}

function swapList<T>(list: T[], a: number, b: number): T[] {
  if (a < 0 || a >= list.length || b < 0 || b >= list.length || a === b) return list
  const next = [...list]
  const tmp = next[a]
  next[a] = next[b]
  next[b] = tmp
  return next
}

export function ObsWidget() {
  const { obsScene, set, micMuted, live, recording, obsPort, obsPassword } = useDevice()
  const [obsConnected, setObsConnected] = useState(false)
  const [obsScenes, setObsScenes] = useState<string[]>([])
  const [sourcesByScene, setSourcesByScene] = useState<Record<string, ObsSourceItem[]>>({})
  const [inputs, setInputs] = useState<ObsInputItem[]>([])
  const [fps, setFps] = useState(30)
  const [elapsed, setElapsed] = useState(0)
  const [recElapsed, setRecElapsed] = useState(0)
  const [clipped, setClipped] = useState(false)
  const [streamBusy, setStreamBusy] = useState<'starting' | 'stopping' | null>(null)
  const [recBusy, setRecBusy] = useState<'starting' | 'stopping' | null>(null)

  // Source drag-and-drop state (pointer-based from anywhere on the row)
  const [dragSourceIdx, setDragSourceIdx] = useState<number | null>(null)
  const [hoverSourceIdx, setHoverSourceIdx] = useState<number | null>(null)
  const [dragGhost, setDragGhost] = useState<{ x: number; y: number; w: number; name: string; enabled: boolean } | null>(null)
  const dragSourceRef = useRef<{
    from: number
    over: number | null
    scene: string
    startX: number
    startY: number
    w: number
    name: string
    enabled: boolean
    moved: boolean
  } | null>(null)

  // Long-press / half-screen Scene Popup state
  const [popupScene, setPopupScene] = useState<string | null>(null)
  const [holdingScene, setHoldingScene] = useState<string | null>(null)
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const holdTriggeredRef = useRef(false)
  const draggingInputRef = useRef<{ name: string; until: number } | null>(null)
  const locksRef = useRef({ sceneUntil: 0, sourceUntil: 0, streamUntil: 0, recUntil: 0, micUntil: 0 })
  const sseOpenRef = useRef(false)
  const volThrottleRef = useRef<{ timer: ReturnType<typeof setTimeout> | null; pending: { name: string; mul: number } | null }>({
    timer: null,
    pending: null,
  })
  const tick = useTick(1000)

  useEffect(() => {
    if (!popupScene) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        setPopupScene(null)
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [popupScene])

  useEffect(() => {
    if (live) setElapsed((e) => e + 1)
    else setElapsed(0)
    if (recording) setRecElapsed((e) => e + 1)
    else setRecElapsed(0)
  }, [tick, live, recording])

  useEffect(() => {
    let cancelled = false
    const port = obsPort ?? 0
    const password = obsPassword ?? ''
    const base = getApiCandidates()[0] || ''

    const applySnapshot = (data: ObsSnapshot) => {
      if (cancelled || !data) return
      const now = Date.now()
      setObsConnected(Boolean(data.connected))
      if (Array.isArray(data.scenes) && data.scenes.length > 0) setObsScenes(data.scenes)
      if (data.sourcesByScene && now >= locksRef.current.sourceUntil) setSourcesByScene(data.sourcesByScene)
      if (Array.isArray(data.inputs)) {
        const drag = draggingInputRef.current
        setInputs((prev) =>
          (data.inputs as ObsInputItem[]).map((incoming) => {
            if (drag && drag.name === incoming.name && now < drag.until) {
              const local = prev.find((p) => p.name === incoming.name)
              if (local) return local
            }
            return incoming
          }),
        )
        if (now >= locksRef.current.micUntil) {
          const obsMics = (data.inputs as ObsInputItem[]).filter((i) =>
            /wasapi_input_capture|\bmic\b/i.test(`${i.kind || ''} ${i.name}`),
          )
          if (obsMics.length > 0) {
            const allMuted = obsMics.every((m) => m.muted)
            if (allMuted !== micMuted) set({ micMuted: allMuted })
          }
        }
      }
      if (data.fps) setFps(Number(data.fps))
      if (typeof data.durationMs === 'number' && data.durationMs > 0) {
        setElapsed(Math.floor(data.durationMs / 1000))
      }
      if (data.currentScene && now >= locksRef.current.sceneUntil) set({ obsScene: data.currentScene })
      if (typeof data.live === 'boolean' && now >= locksRef.current.streamUntil) {
        set({ live: data.live })
        setStreamBusy(null)
      }
      if (typeof data.recording === 'boolean' && now >= locksRef.current.recUntil) {
        set({ recording: data.recording })
        setRecBusy(null)
      }
    }

    let es: EventSource | null = null
    try {
      es = new EventSource(`${base}/api/obs/stream?port=${port}&password=${encodeURIComponent(password)}`)
      es.onopen = () => { sseOpenRef.current = true }
      es.onerror = () => { sseOpenRef.current = false }
      es.onmessage = (ev) => {
        sseOpenRef.current = true
        try {
          applySnapshot(JSON.parse(ev.data))
        } catch {}
      }
    } catch {}

    const poll = async () => {
      if (sseOpenRef.current) return
      for (const candidate of getApiCandidates()) {
        try {
          const res = await fetch(`${candidate}/api/obs/status?port=${port}&password=${encodeURIComponent(password)}`, {
            cache: 'no-store',
            signal: AbortSignal.timeout(3500),
          })
          if (res.ok) {
            applySnapshot(await res.json())
            return
          }
        } catch {}
      }
    }

    void poll()
    const id = setInterval(() => void poll(), 3000)
    return () => {
      cancelled = true
      clearInterval(id)
      try { es?.close() } catch {}
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [obsPort, obsPassword])

  const postApiJson = async (path: string, body: Record<string, unknown>) => {
    for (const base of getApiCandidates()) {
      try {
        const res = await fetch(`${base}${path}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(8000),
        })
        if (res.ok) return await res.json().catch(() => ({ ok: true }))
      } catch {}
    }
    return null
  }

  const postApi = async (path: string, body: Record<string, unknown>) => {
    const data = await postApiJson(path, body)
    return Boolean(data)
  }

  const fmtClock = (sec: number) => {
    const h = Math.floor(sec / 3600)
    const m = Math.floor((sec % 3600) / 60)
    const s = sec % 60
    return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`
  }

  const scenes = obsScenes.length > 0 ? obsScenes : ['Intro', 'Live Scene', 'Be Right Back', 'Ending']

  const sceneGridClass =
    scenes.length <= 1
      ? 'grid-cols-1'
      : scenes.length <= 4
        ? 'grid-cols-2'
        : scenes.length <= 6
          ? 'grid-cols-3 @max-[440px]:grid-cols-2'
          : 'grid-cols-4 @max-[560px]:grid-cols-3 @max-[380px]:grid-cols-2'

  const switchScene = (name: string) => {
    locksRef.current.sceneUntil = Date.now() + 950
    set({ obsScene: name })
    if (obsConnected) void postApi('/api/obs', { action: 'scene', value: name, port: obsPort ?? 0, password: obsPassword ?? '' })
  }

  const toggleSource = (sceneName: string, src: ObsSourceItem, forceVal?: boolean) => {
    locksRef.current.sourceUntil = Date.now() + 950
    const nextEnabled = typeof forceVal === 'boolean' ? forceVal : !src.enabled
    setSourcesByScene((prev) => ({
      ...prev,
      [sceneName]: (prev[sceneName] || []).map((s) => (s.id === src.id ? { ...s, enabled: nextEnabled } : s)),
    }))
    if (obsConnected) {
      void postApi('/api/obs', {
        action: 'source',
        sceneName,
        sceneItemId: src.id,
        enabled: nextEnabled,
        port: obsPort ?? 0,
        password: obsPassword ?? '',
      })
    }
  }

  const moveSourceToTop = (sceneName: string, fromUiIdx: number) => {
    locksRef.current.sourceUntil = Date.now() + 950
    const list = sourcesByScene[sceneName] || []
    if (fromUiIdx <= 0 || fromUiIdx >= list.length) return
    const targetSrc = list[fromUiIdx]
    const nextList = reorderList(list, fromUiIdx, 0)
    setSourcesByScene((prev) => ({ ...prev, [sceneName]: nextList }))

    const obsIndex = nextList.length - 1
    if (obsConnected && targetSrc) {
      void postApi('/api/obs', {
        action: 'source_index',
        sceneName,
        sceneItemId: targetSrc.id,
        sceneItemIndex: obsIndex,
        port: obsPort ?? 0,
        password: obsPassword ?? '',
      })
    }
  }

  const swapSource = async (sceneName: string, aUiIdx: number, bUiIdx: number) => {
    locksRef.current.sourceUntil = Date.now() + 1200
    const list = sourcesByScene[sceneName] || []
    if (aUiIdx < 0 || aUiIdx >= list.length || bUiIdx < 0 || bUiIdx >= list.length || aUiIdx === bUiIdx) return
    const srcA = list[aUiIdx]
    const srcB = list[bUiIdx]
    const nextList = swapList(list, aUiIdx, bUiIdx)
    setSourcesByScene((prev) => ({ ...prev, [sceneName]: nextList }))

    if (obsConnected && srcA && srcB) {
      const obsIdxForA = nextList.length - 1 - bUiIdx
      const obsIdxForB = nextList.length - 1 - aUiIdx
      // Sequential updates prevent OBS index-shift race
      await postApi('/api/obs', {
        action: 'source_index',
        sceneName,
        sceneItemId: srcA.id,
        sceneItemIndex: obsIdxForA,
        port: obsPort ?? 0,
        password: obsPassword ?? '',
      })
      await postApi('/api/obs', {
        action: 'source_index',
        sceneName,
        sceneItemId: srcB.id,
        sceneItemIndex: obsIdxForB,
        port: obsPort ?? 0,
        password: obsPassword ?? '',
      })
    }
  }

  // Pointer-based drag listeners for Sources (drag from anywhere on row, tap toggles visibility)
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const d = dragSourceRef.current
      if (!d) return
      if (!d.moved && Math.hypot(e.clientX - d.startX, e.clientY - d.startY) >= 6) {
        d.moved = true
        setDragSourceIdx(d.from)
        setHoverSourceIdx(d.from)
      }
      if (!d.moved) return
      setDragGhost({ x: e.clientX, y: e.clientY, w: d.w, name: d.name, enabled: d.enabled })
      const el = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-source-idx]') as HTMLElement | null
      if (!el) return
      const idx = Number(el.dataset.sourceIdx)
      if (Number.isFinite(idx) && idx !== d.over) {
        d.over = idx
        setHoverSourceIdx(idx)
      }
    }
    const onUp = () => {
      const d = dragSourceRef.current
      if (!d) return
      dragSourceRef.current = null
      setDragSourceIdx(null)
      setHoverSourceIdx(null)
      setDragGhost(null)
      if (d.moved && d.over !== null && d.over !== d.from) {
        void swapSource(d.scene, d.from, d.over)
      } else if (!d.moved) {
        const src = (sourcesByScene[d.scene] || [])[d.from]
        if (src) toggleSource(d.scene, src)
      }
    }
    window.addEventListener('pointermove', onMove, true)
    window.addEventListener('pointerup', onUp, true)
    window.addEventListener('pointercancel', onUp, true)
    return () => {
      window.removeEventListener('pointermove', onMove, true)
      window.removeEventListener('pointerup', onUp, true)
      window.removeEventListener('pointercancel', onUp, true)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [obsConnected, obsPort, obsPassword, sourcesByScene])

  const soloSource = (sceneName: string, target: ObsSourceItem) => {
    const list = sourcesByScene[sceneName] || []
    for (const s of list) {
      toggleSource(sceneName, s, s.id === target.id)
    }
  }

  const toggleInputMute = (inp: ObsInputItem) => {
    setInputs((prev) => prev.map((x) => (x.name === inp.name ? { ...x, muted: !x.muted } : x)))
    if (obsConnected) {
      void postApi('/api/obs', { action: 'mute', value: inp.name, port: obsPort ?? 0, password: obsPassword ?? '' })
    }
  }

  const setInputVolume = (inp: ObsInputItem, pct: number) => {
    const mul = Math.pow(Math.max(0, Math.min(100, pct)) / 100, 3)
    draggingInputRef.current = { name: inp.name, until: Date.now() + 450 }
    setInputs((prev) => prev.map((x) => (x.name === inp.name ? { ...x, volumeMul: mul } : x)))
    if (!obsConnected) return

    volThrottleRef.current.pending = { name: inp.name, mul }
    if (!volThrottleRef.current.timer) {
      volThrottleRef.current.timer = setTimeout(() => {
        volThrottleRef.current.timer = null
        const p = volThrottleRef.current.pending
        volThrottleRef.current.pending = null
        if (p) {
          void postApi('/api/obs', {
            action: 'volume',
            value: p.name,
            volumeMul: p.mul,
            port: obsPort ?? 0,
            password: obsPassword ?? '',
          })
        }
      }, 55)
    }
  }

  const toggleMic = () => {
    locksRef.current.micUntil = Date.now() + 950
    const next = !micMuted
    set({ micMuted: next })
    void postApi('/api/mixer/set', { target: 'mic', muted: next })
    const obsMics = inputs.filter((i) => /wasapi_input_capture|\bmic\b/i.test(`${i.kind || ''} ${i.name}`))
    if (obsMics.length > 0) {
      setInputs((prev) =>
        prev.map((x) => (obsMics.some((m) => m.name === x.name) ? { ...x, muted: next } : x)),
      )
      for (const m of obsMics) {
        void postApi('/api/obs', {
          action: 'mute',
          value: m.name,
          enabled: next,
          explicitMute: true,
          port: obsPort ?? 0,
          password: obsPassword ?? '',
        })
      }
    }
  }

  const clipThat = () => {
    setClipped(true)
    setTimeout(() => setClipped(false), 2000)
    if (obsConnected) void postApi('/api/obs', { action: 'replay', port: obsPort ?? 0, password: obsPassword ?? '' })
    void postApiJson('/api/clips/save', { durationSec: 90, mode: 'auto' }).then((data) => {
      if (data?.ok) {
        pushDeckNotification({
          title: 'Clipped 1m 30s',
          body: data.clip?.name || 'Saved to Clips',
          tone: 'success',
          mode: 'process',
        })
      } else {
        pushDeckNotification({
          title: 'Clip failed',
          body: data?.error ? String(data.error) : 'Could not save clip',
          tone: 'alert',
        })
      }
    })
  }

  const startHold = (name: string) => {
    holdTriggeredRef.current = false
    setHoldingScene(name)
    if (holdTimerRef.current) clearTimeout(holdTimerRef.current)
    holdTimerRef.current = setTimeout(() => {
      holdTriggeredRef.current = true
      setHoldingScene(null)
      setPopupScene(name)
    }, HOLD_MS)
  }

  const endHold = (name: string, shouldSwitch: boolean) => {
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current)
      holdTimerRef.current = null
    }
    setHoldingScene(null)
    if (shouldSwitch && !holdTriggeredRef.current) {
      switchScene(name)
    }
    holdTriggeredRef.current = false
  }

  const popupSources = popupScene ? sourcesByScene[popupScene] || [] : []
  const popupSourceNames = new Set(popupSources.map((s) => s.name))
  const popupSceneInputs = inputs.filter((i) => popupSourceNames.has(i.name))
  const popupGlobalInputs = inputs.filter(
    (i) => !popupSourceNames.has(i.name) && /desktop|mic\/aux|wasapi/i.test(`${i.name} ${i.kind || ''}`),
  )
  const popupMixerInputs = [...popupSceneInputs, ...popupGlobalInputs]
  const popupSceneIdx = popupScene ? scenes.indexOf(popupScene) : -1

  return (
    <Widget className="@container flex flex-col p-[clamp(14px,2cqw,20px)]">
      <WidgetHeader
        icon={<Aperture />}
        label={recording ? 'RECORDING' : live ? 'LIVE' : obsConnected ? 'CONNECTED' : 'STANDBY'}
        dot={recording || live || obsConnected}
        title="OBS Studio"
        right={
          <span className="shrink-0 rounded-full bg-white/[0.06] px-[10px] py-[4px] text-[11px] font-semibold text-white/65">
            {scenes.length} scene{scenes.length === 1 ? '' : 's'} · {fps} fps
          </span>
        }
      />

      {/* Compact Top Stream Controls */}
      <div className="mt-[10px] grid shrink-0 grid-cols-4 gap-[7px] @max-[380px]:grid-cols-2">
        <Pressable
          onPress={() => {
            if (streamBusy) return
            const prevLive = live
            const nextLive = !prevLive
            locksRef.current.streamUntil = Date.now() + 5000
            setStreamBusy(nextLive ? 'starting' : 'stopping')
            set({ live: nextLive })
            if (obsConnected) {
              void postApiJson('/api/obs', {
                action: 'stream',
                value: nextLive ? 'start' : 'stop',
                port: obsPort ?? 0,
                password: obsPassword ?? '',
              }).then((res) => {
                if (res && res.ok === false) {
                  locksRef.current.streamUntil = 0
                  set({ live: prevLive })
                  if (res.error) {
                    pushDeckNotification({ title: 'OBS Stream Error', body: String(res.error), tone: 'alert' })
                  }
                }
              }).finally(() => {
                setTimeout(() => setStreamBusy(null), 1500)
              })
            } else {
              setTimeout(() => setStreamBusy(null), 500)
            }
          }}
          label="Toggle Go Live"
          className={cn(
            'flex h-[40px] items-center justify-center gap-[6px] rounded-[12px] bg-[#161820] px-[8px] text-[12px] font-bold text-white',
            live && 'bg-[#f04545] text-white',
            streamBusy && 'pointer-events-none opacity-70',
          )}
        >
          <Radio className={cn('size-[13px] shrink-0', live ? 'text-white' : 'text-[#f04545]')} />
          <span className="truncate">
            {streamBusy === 'stopping' ? 'Stopping…' : streamBusy === 'starting' ? 'Starting…' : live ? fmtClock(elapsed) : 'Go live'}
          </span>
        </Pressable>

        <Pressable
          onPress={() => {
            if (recBusy) return
            const prevRec = recording
            const nextRec = !prevRec
            locksRef.current.recUntil = Date.now() + 5000
            setRecBusy(nextRec ? 'starting' : 'stopping')
            set({ recording: nextRec })
            if (obsConnected) {
              void postApiJson('/api/obs', {
                action: 'record',
                value: nextRec ? 'start' : 'stop',
                port: obsPort ?? 0,
                password: obsPassword ?? '',
              }).then((res) => {
                if (res && res.ok === false) {
                  locksRef.current.recUntil = 0
                  set({ recording: prevRec })
                }
              }).finally(() => {
                setTimeout(() => setRecBusy(null), 1500)
              })
            } else {
              setTimeout(() => setRecBusy(null), 500)
            }
          }}
          label="Toggle Record"
          className={cn(
            'flex h-[40px] items-center justify-center gap-[6px] rounded-[12px] bg-[#161820] px-[8px] text-[12px] font-bold text-white',
            recording && 'shadow-[inset_0_0_0_2px_#f04545]',
            recBusy && 'pointer-events-none opacity-70',
          )}
        >
          <Circle className={cn('size-[11px] shrink-0 fill-current', recording ? 'text-[#f04545]' : 'text-white/55')} />
          <span className="truncate">
            {recBusy === 'stopping' ? 'Stopping…' : recBusy === 'starting' ? 'Starting…' : recording ? fmtClock(recElapsed) : 'Rec'}
          </span>
        </Pressable>

        <Pressable
          onPress={toggleMic}
          label="Toggle Mic"
          className={cn(
            'flex h-[40px] items-center justify-center gap-[6px] rounded-[12px] bg-[#161820] px-[8px] text-[12px] font-bold text-white',
            micMuted && 'ring-1 ring-[#f0504f]/60 text-[#ff8585]',
          )}
        >
          {micMuted ? <MicOff className="size-[13px] shrink-0 text-[#f0504f]" /> : <Mic className="size-[13px] shrink-0 text-[#f2b53a]" />}
          <span className="truncate">{micMuted ? 'Muted' : 'Mic'}</span>
        </Pressable>

        <Pressable
          onPress={clipThat}
          label="Clip that"
          className={cn(
            'flex h-[40px] items-center justify-center gap-[6px] rounded-[12px] bg-[#161820] px-[8px] text-[12px] font-bold text-white',
            clipped && 'ring-1 ring-[#3fd07a] text-[#3fd07a]',
          )}
        >
          <History className="size-[13px] shrink-0 text-[#3fd07a]" />
          <span className="truncate">{clipped ? 'Clipped!' : 'Clip that'}</span>
        </Pressable>
      </div>

      {/* Auto-Adjusting Scene Grid (Tap = Switch Scene, Hold 0.55s / Right-Click = Scene Popup) */}
      <div className={cn('tc-scrollbar mt-[10px] grid min-h-0 flex-1 gap-[8px] overflow-y-auto overscroll-contain pr-[2px]', sceneGridClass)}>
        {scenes.map((name, i) => {
          const active = obsScene === name
          const holding = holdingScene === name
          const color = SCENE_COLORS[i % SCENE_COLORS.length]
          return (
            <button
              key={`${i}-${name}`}
              type="button"
              onPointerDown={() => startHold(name)}
              onPointerUp={() => endHold(name, true)}
              onPointerLeave={() => endHold(name, false)}
              onPointerCancel={() => endHold(name, false)}
              onContextMenu={(e) => {
                e.preventDefault()
                setPopupScene(name)
              }}
              aria-label={`Switch to ${name} (hold for sources and mixer)`}
              className={cn(
                'group relative flex min-h-[64px] min-w-0 cursor-pointer select-none flex-col justify-between overflow-hidden rounded-[16px] border border-white/[0.08] bg-card/75 p-[clamp(14px,1.8cqw,22px)] text-left transition-[border-color,background-color,transform] duration-200 active:scale-[0.985] hover:border-white/20 hover:bg-card',
                active && 'border-brand/70 bg-brand/10 shadow-[inset_3px_0_0_var(--brand)]',
              )}
            >
              <div className="flex w-full items-center justify-between gap-3">
                <span className="text-[9px] font-bold tracking-[0.16em] text-muted-foreground">SCENE {String(i + 1).padStart(2, '0')}</span>
                {active ? (
                  <span className="flex shrink-0 items-center gap-1.5 rounded-full bg-brand px-2.5 py-1 text-[8px] font-extrabold tracking-[0.12em] text-brand-foreground">
                    <span className="size-1 rounded-full bg-current" /> ON AIR
                  </span>
                ) : (
                  <span className="size-1.5 shrink-0 rounded-full opacity-75" style={{ background: color }} />
                )}
              </div>
              <div className="mt-auto flex w-full items-end justify-between gap-3 pt-7">
                <span className="min-w-0">
                  <span className="block truncate text-[clamp(17px,2cqw,26px)] font-semibold leading-tight tracking-[-0.04em] text-foreground">{name}</span>
                  <span className="mt-1.5 block truncate text-[10px] font-medium text-muted-foreground">{active ? 'Live scene' : 'Tap to switch · Hold for controls'}</span>
                </span>
                <ArrowUpRight className="mb-1 size-4 shrink-0 text-muted-foreground/60 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-brand" />
              </div>

              <span
                className="pointer-events-none absolute bottom-0 left-0 h-[3px] rounded-full transition-[width] ease-linear"
                style={{
                  background: color,
                  width: holding ? '100%' : '0%',
                  transitionDuration: holding ? `${HOLD_MS}ms` : '120ms',
                }}
              />
            </button>
          )
        })}
      </div>

      {/* Half-Screen Scene Sources & Audio Mixer Popup (Portaled to body) */}
      {typeof document !== 'undefined' &&
        popupScene &&
        createPortal(
          <div
            data-tc-modal="true"
            className="fixed inset-0 z-[999] flex touch-none select-none items-center justify-center bg-black/70 p-[12px] backdrop-blur-sm sm:p-[20px]"
            onPointerDown={(e) => e.stopPropagation()}
            onWheel={(e) => e.stopPropagation()}
            onClick={() => setPopupScene(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="flex h-[min(480px,74dvh)] w-[min(700px,92vw)] flex-col rounded-[22px] border border-white/12 bg-[#111319] p-[14px] shadow-2xl sm:p-[18px] max-[640px]:h-auto max-[640px]:max-h-[82dvh] max-[640px]:w-[min(440px,94vw)]"
              style={{ animation: 'tc-msg-in 220ms cubic-bezier(0.22,1,0.36,1)' }}
            >
              {/* Popup Header */}
              <div className="flex shrink-0 items-center justify-between gap-[10px] border-b border-white/[0.07] pb-[12px]">
                <div className="flex min-w-0 items-center gap-[10px]">
                  <span
                    className="size-[11px] shrink-0 rounded-full"
                    style={{ background: SCENE_COLORS[Math.max(0, popupSceneIdx) % SCENE_COLORS.length] }}
                  />
                  <h3 className="truncate text-[18px] font-bold text-white">{popupScene}</h3>
                  {obsScene === popupScene ? (
                    <span className="shrink-0 rounded-full bg-[#3fd07a]/20 px-[9px] py-[3px] text-[10px] font-extrabold text-[#3fd07a]">
                      ON AIR
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => switchScene(popupScene)}
                      className="shrink-0 rounded-full bg-white px-[10px] py-[4px] text-[11px] font-bold text-black hover:opacity-90"
                    >
                      Switch to Scene
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setPopupScene(null)}
                  aria-label="Close scene controls"
                  className="flex size-[30px] shrink-0 items-center justify-center rounded-full bg-white/[0.08] text-white/75 hover:bg-white hover:text-black"
                >
                  <X className="size-[15px]" />
                </button>
              </div>

              {/* Popup Body: Left = Scene Sources (Drag + Top + Up/Down), Right = Scene & OBS Audio Mixer */}
              <div className="mt-[12px] grid min-h-0 flex-1 grid-cols-2 gap-[12px] max-[640px]:grid-cols-1 max-[640px]:overflow-y-auto">
                {/* Sources Column */}
                <div className="flex min-h-[150px] min-w-0 flex-col rounded-[16px] border border-white/[0.06] bg-[#161820] p-[12px]">
                  <div className="mb-[8px] flex shrink-0 items-center justify-between">
                    <span className="flex items-center gap-[6px] text-[11px] font-bold uppercase tracking-[0.12em] text-white/55">
                      <Layers className="size-[13px] text-[#3fd07a]" />
                      Sources ({popupSources.length})
                    </span>
                  </div>

                  <div className="tc-scrollbar flex min-h-0 flex-1 flex-col gap-[6px] overflow-y-auto pr-[4px]">
                    {popupSources.length === 0 ? (
                      <div className="my-auto text-center text-[12px] text-white/40">No sources in this scene</div>
                    ) : (
                      popupSources.map((src, idx) => (
                        <div
                          key={`${popupScene}-${src.id}-${src.name}`}
                          data-source-idx={idx}
                          onPointerDown={(e) => {
                            if ((e.target as HTMLElement)?.closest('button')) return
                            e.stopPropagation()
                            const rect = e.currentTarget.getBoundingClientRect()
                            dragSourceRef.current = {
                              from: idx,
                              over: idx,
                              scene: popupScene,
                              startX: e.clientX,
                              startY: e.clientY,
                              w: rect.width,
                              name: src.name,
                              enabled: src.enabled,
                              moved: false,
                            }
                          }}
                          className={cn(
                            'flex cursor-grab touch-none select-none items-center justify-between gap-[6px] rounded-[11px] border px-[10px] py-[8px] transition-all duration-150 active:cursor-grabbing',
                            src.enabled
                              ? 'border-white/12 bg-[#1c202c] text-white'
                              : 'border-white/[0.04] bg-white/[0.02] text-white/40',
                            dragSourceIdx === idx && 'scale-[0.97] border-dashed border-[#d8ad78]/50 opacity-30',
                            hoverSourceIdx === idx &&
                              dragSourceIdx !== null &&
                              dragSourceIdx !== idx &&
                              'scale-[1.02] border-[#d8ad78] bg-[#102924] shadow-[0_0_16px_rgba(216,173,120,0.22)]',
                          )}
                        >
                          <div className="flex min-w-0 flex-1 items-center gap-[8px]">
                            {src.enabled ? (
                              <Eye className="size-[13px] shrink-0 text-[#3fd07a]" />
                            ) : (
                              <EyeOff className="size-[13px] shrink-0 text-white/35" />
                            )}
                            <span className="truncate text-[12px] font-semibold">{src.name}</span>
                          </div>
                          <div className="flex shrink-0 items-center gap-[2px]">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => moveSourceToTop(popupScene, idx)}
                              title="Move source to top"
                              className="rounded-[6px] p-[4px] text-white/55 hover:bg-white/[0.1] hover:text-[#d8ad78] disabled:pointer-events-none disabled:opacity-25"
                            >
                              <ChevronsUp className="size-[13px]" />
                            </button>
                            <button
                              type="button"
                              onClick={() => soloSource(popupScene, src)}
                              className="ml-[2px] rounded-[6px] bg-white/[0.07] px-[6px] py-[3px] text-[10px] font-bold text-white/75 hover:bg-white hover:text-black"
                              title={`Solo ${src.name}`}
                            >
                              Solo
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {/* Audio Mixer Column */}
                <div className="flex min-h-[150px] min-w-0 flex-col rounded-[16px] border border-white/[0.06] bg-[#161820] p-[12px]">
                  <div className="mb-[8px] flex shrink-0 items-center gap-[6px] text-[11px] font-bold uppercase tracking-[0.12em] text-white/55">
                    <Volume2 className="size-[13px] text-[#5b72ff]" />
                    Audio Mixer ({popupMixerInputs.length})
                  </div>

                  <div className="tc-scrollbar flex min-h-0 flex-1 flex-col gap-[8px] overflow-y-auto pr-[4px]">
                    {popupMixerInputs.length === 0 ? (
                      <div className="my-auto text-center text-[12px] text-white/40">No audio inputs for this scene</div>
                    ) : (
                      popupMixerInputs.map((inp) => {
                        const pct = Math.round(Math.pow(Math.max(0, Math.min(1, inp.volumeMul)), 1 / 3) * 100)
                        const isSceneOwn = popupSourceNames.has(inp.name)
                        return (
                          <div
                            key={inp.name}
                            className="flex items-center gap-[9px] rounded-[11px] border border-white/[0.06] bg-[#1c202c] px-[10px] py-[8px]"
                          >
                            <button
                              type="button"
                              onClick={() => toggleInputMute(inp)}
                              className={cn(
                                'flex size-[30px] shrink-0 items-center justify-center rounded-[9px] transition-colors',
                                inp.muted
                                  ? 'bg-[#f0504f]/20 text-[#ff7b7b]'
                                  : 'bg-white/[0.08] text-white hover:bg-white/[0.16]',
                              )}
                            >
                              {inp.muted ? (
                                <VolumeX className="size-[14px]" />
                              ) : (
                                <Volume2 className={cn('size-[14px]', isSceneOwn ? 'text-[#3fd07a]' : 'text-[#5b72ff]')} />
                              )}
                            </button>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-[6px]">
                                <span
                                  className={cn(
                                    'truncate text-[12px] font-bold',
                                    inp.muted ? 'text-white/40 line-through' : 'text-white',
                                  )}
                                >
                                  {inp.name}
                                </span>
                                <span className="shrink-0 text-[10px] font-semibold tabular-nums text-white/55">
                                  {inp.muted ? 'MUTED' : `${pct}%`}
                                </span>
                              </div>
                              <input
                                type="range"
                                min={0}
                                max={100}
                                value={pct}
                                onPointerDown={(e) => e.stopPropagation()}
                                onChange={(e) => setInputVolume(inp, Number(e.target.value))}
                                className="mt-[4px] h-[6px] w-full cursor-pointer accent-[#5b72ff]"
                              />
                            </div>
                          </div>
                        )
                      })
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Floating Ghost Card Under Hand While Dragging a Source */}
            {dragGhost && (
              <div
                className="pointer-events-none fixed z-[1000] flex -translate-x-1/2 -translate-y-1/2 scale-[1.04] items-center gap-[8px] rounded-[12px] border border-[#d8ad78] bg-[#192130]/95 px-[12px] py-[9px] text-white shadow-[0_14px_34px_rgba(0,0,0,0.65),0_0_20px_rgba(216,173,120,0.25)] backdrop-blur-md"
                style={{ left: dragGhost.x, top: dragGhost.y, width: Math.max(180, dragGhost.w) }}
              >
                {dragGhost.enabled ? (
                  <Eye className="size-[13px] shrink-0 text-[#3fd07a]" />
                ) : (
                  <EyeOff className="size-[13px] shrink-0 text-white/40" />
                )}
                <span className="truncate text-[12px] font-bold">{dragGhost.name}</span>
              </div>
            )}
          </div>,
          document.body,
        )}
    </Widget>
  )
}
