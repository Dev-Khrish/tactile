'use client'

import { Fragment, useEffect, useRef, useState, type PointerEvent } from 'react'
import {
  GripVertical,
  Headphones,
  House,
  KeyRound,
  LayoutGrid,
  Lock,
  Maximize2,
  Minimize2,
  RefreshCw,
  Settings2,
  MonitorOff,
  Moon,
  Pause,
  Pencil,
  Play,
  Plus,
  Power,
  Radio,
  RotateCcw,
  ShieldCheck,
  SkipBack,
  SkipForward,
  Tablet,
  Timer,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'
import { DEFAULT_PAGES, LAYOUTS, PAGE_TEMPLATES, slotLabel, useDevice, useMusicShallow, type LayoutId, type ThemePackId, type WidgetId } from './store'
import { ALL_ORDER, CURRENT_ORDER, WIDGETS, type Category } from './registry'
import { Logo } from './ui'
import { pushDeckNotification } from './top-bar'
import { TwitchAuthPanel } from './widgets/stream/twitch-auth'
import { cn } from '@/lib/utils'
import { getApiBase } from '@/lib/api'

type TactileKioskNativeBridge = {
  isKiosk?: () => boolean
  getHostUrl?: () => string
  reconnect?: () => void
  setHostUrl?: (url: string) => void
  resetAutoDetect?: () => void
  exitKiosk?: (pin: string) => boolean
  verifyPin?: (pin: string) => boolean
  changePin?: (currentPin: string, newPin: string) => boolean
  openAdminDialog?: () => void
}

function getKioskBridge(): TactileKioskNativeBridge | null {
  if (typeof window === 'undefined') return null
  return (window as unknown as { TactileKiosk?: TactileKioskNativeBridge }).TactileKiosk ?? null
}

const TEAL = '#46d4bb'
const FILTERS: ('All' | Category)[] = ['All', 'Time', 'Info', 'Media', 'Tools', 'System', 'Social']

function LayoutIcon({ id, cols, active }: { id: LayoutId; cols: readonly number[]; active: boolean }) {
  const bg = active ? TEAL : 'rgba(255,255,255,0.8)'
  if (id === 'quad') {
    return (
      <span className="grid h-[18px] w-[44px] grid-cols-2 grid-rows-2 gap-[2px]">
        <span className="rounded-[2px]" style={{ background: bg }} />
        <span className="rounded-[2px]" style={{ background: bg }} />
        <span className="rounded-[2px]" style={{ background: bg }} />
        <span className="rounded-[2px]" style={{ background: bg }} />
      </span>
    )
  }
  if (id === 'left-stack') {
    return (
      <span className="grid h-[18px] w-[44px] grid-cols-3 grid-rows-2 gap-[2px]">
        <span className="col-span-2 row-span-2 rounded-[2px]" style={{ background: bg }} />
        <span className="rounded-[2px]" style={{ background: bg }} />
        <span className="rounded-[2px]" style={{ background: bg }} />
      </span>
    )
  }
  if (id === 'right-stack') {
    return (
      <span className="grid h-[18px] w-[44px] grid-cols-3 grid-rows-2 gap-[2px]">
        <span className="rounded-[2px]" style={{ background: bg }} />
        <span className="col-span-2 row-span-2 rounded-[2px]" style={{ background: bg }} />
        <span className="rounded-[2px]" style={{ background: bg }} />
      </span>
    )
  }
  if (id === 'top-bottom') {
    return (
      <span className="grid h-[18px] w-[44px] grid-cols-2 grid-rows-2 gap-[2px]">
        <span className="col-span-2 rounded-[2px]" style={{ background: bg }} />
        <span className="rounded-[2px]" style={{ background: bg }} />
        <span className="rounded-[2px]" style={{ background: bg }} />
      </span>
    )
  }
  const total = cols.reduce((a, b) => a + b, 0)
  return (
    <span className="flex h-[16px] w-[44px] gap-[3px]">
      {cols.map((c, i) => (
        <span
          key={i}
          className="h-full rounded-[3px]"
          style={{ flex: c / total, background: bg }}
        />
      ))}
    </span>
  )
}

export function ControlCentre({
  shadeRef,
  shadeDragging = false,
}: {
  shadeRef?: React.RefObject<HTMLDivElement | null>
  shadeDragging?: boolean
}) {
  const d = useDevice()
  const music = useMusicShallow((s) => ({
    trackTitle: s.track?.title,
    trackArtist: s.track?.artist,
    playing: s.playing,
    prev: s.prev,
    toggle: s.toggle,
    next: s.next,
  }))
  const [ccDragActive, setCcDragActive] = useState(false)
  const [closingAnim, setClosingAnim] = useState(false)
  const wasActiveRef = useRef(false)
  const isSheetActive = d.controlCentre || shadeDragging || ccDragActive

  useEffect(() => {
    if (isSheetActive) {
      wasActiveRef.current = true
      setClosingAnim(false)
      return
    }
    if (wasActiveRef.current) {
      wasActiveRef.current = false
      setClosingAnim(true)
      const t = setTimeout(() => setClosingAnim(false), 340)
      return () => clearTimeout(t)
    }
  }, [isSheetActive])

  const shouldRenderContent = isSheetActive || closingAnim
  const [filter, setFilter] = useState<'All' | Category>('All')
  const [restartingServer, setRestartingServer] = useState(false)

  const handleRestartServer = async () => {
    if (restartingServer) return
    setRestartingServer(true)
    const base = getApiBase()
    try {
      await fetch(`${base}/api/server/restart`, { method: 'POST', signal: AbortSignal.timeout(3000) })
    } catch {}
    for (let i = 0; i < 16; i++) {
      await new Promise((r) => setTimeout(r, 450))
      try {
        const res = await fetch(`${base}/api/version`, { cache: 'no-store', signal: AbortSignal.timeout(1500) })
        if (res.ok) {
          window.location.reload()
          return
        }
      } catch {}
    }
    setRestartingServer(false)
  }
  const [draggingWidget, setDraggingWidget] = useState<WidgetId | null>(null)
  const [dropTarget, setDropTarget] = useState<number | null>(null)
  const [dragOverlay, setDragOverlay] = useState<{ widgetId: WidgetId; x: number; y: number } | null>(null)
  const slotDragRef = useRef<{
    id: number
    fromSlot: number | null
    widgetId: WidgetId
    startX: number
    startY: number
    active: boolean
    overSlot: number | null
  } | null>(null)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [renamingPageIdx, setRenamingPageIdx] = useState<number | null>(null)
  const [pageNameDraft, setPageNameDraft] = useState('')
  const localShadeRef = useRef<HTMLDivElement | null>(null)
  const ccRafRef = useRef<number | null>(null)
  const ccDraggingRef = useRef(false)
  const lastCcSwipeAtRef = useRef(0)
  const ccDragRef = useRef<{ id: number; startX: number; startY: number; startTime: number; active: boolean } | null>(null)
  const setShadeEl = (el: HTMLDivElement | null) => {
    localShadeRef.current = el
    if (shadeRef) shadeRef.current = el
  }
  const section = d.controlCentreSection
  const layout = LAYOUTS.find((l) => l.id === d.layout)!

  useEffect(() => {
    const sync = () => setIsFullscreen(Boolean(document.fullscreenElement))
    sync()
    document.addEventListener('fullscreenchange', sync)
    return () => document.removeEventListener('fullscreenchange', sync)
  }, [])

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen()
      } else {
        await document.documentElement.requestFullscreen()
      }
    } catch {
      // ignore fullscreen permission errors
    }
  }

  const matches = (id: (typeof ALL_ORDER)[number]) => filter === 'All' || WIDGETS[id].categories.includes(filter)
  const gallery = [...CURRENT_ORDER, ...ALL_ORDER].filter(matches)

  const volRef = useRef<HTMLDivElement>(null)
  const slotBarRef = useRef<HTMLDivElement>(null)
  const galleryScrollRef = useRef<HTMLDivElement>(null)
  const sliderTrackRef = useRef<HTMLDivElement>(null)
  const sliderDragRef = useRef(false)
  const [scrollState, setScrollState] = useState({ ratio: 0, thumbRatio: 1, canScroll: false })
  const resizeRef = useRef<{ index: number; startX: number; width: number; weights: number[] } | null>(null)
  const dragging = useRef(false)
  const updateSlotWidth = (event: PointerEvent<HTMLElement>) => {
    const resize = resizeRef.current
    if (!resize) return
    const total = resize.weights.reduce((sum, weight) => sum + weight, 0)
    const pairTotal = resize.weights[resize.index] + resize.weights[resize.index + 1]
    const nextLeft = resize.weights[resize.index] + ((event.clientX - resize.startX) / resize.width) * total
    const fraction = nextLeft / pairTotal
    const snapPoints = [0.25, 1 / 3, 0.5, 2 / 3, 0.75]
    const snap = snapPoints.find((point) => Math.abs(point - fraction) < 0.045)
    const left = Math.max(pairTotal * 0.2, Math.min(pairTotal * 0.8, (snap ?? fraction) * pairTotal))
    const weights = [...resize.weights]
    weights[resize.index] = left
    weights[resize.index + 1] = pairTotal - left
    d.set({ columnWeights: weights })
  }
  const volTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [pcMuted, setPcMuted] = useState(false)
  const [activeAudioName, setActiveAudioName] = useState<string>('')
  const [obsPassDraft, setObsPassDraft] = useState('')
  const [obsPassSaved, setObsPassSaved] = useState(false)
  const [allowScript, setAllowScript] = useState(false)
  const [scriptIsLocal, setScriptIsLocal] = useState(false)
  const [scriptStatusMsg, setScriptStatusMsg] = useState('')

  useEffect(() => {
    let active = true
    void fetch(`${getApiBase()}/api/security`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active || !data) return
        setAllowScript(Boolean(data.allowScript))
        setScriptIsLocal(Boolean(data.isLocal))
      })
      .catch(() => {})
    return () => { active = false }
  }, [d.controlCentre])

  const saveObsPassword = async (nextPass: string) => {
    try {
      const res = await fetch(`${getApiBase()}/api/obs/config`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: nextPass }),
      })
      if (res.ok) {
        setObsPassSaved(true)
        setTimeout(() => setObsPassSaved(false), 1800)
      }
    } catch {}
  }

  const toggleAllowScript = async (next: boolean) => {
    setScriptStatusMsg('')
    try {
      const res = await fetch(`${getApiBase()}/api/security/script`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: next }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok || data?.ok === false) {
        setScriptStatusMsg(String(data?.error || 'Can only be changed on the PC'))
        return
      }
      setAllowScript(Boolean(data?.allowScript))
    } catch {
      setScriptStatusMsg('Could not update script setting')
    }
  }

  const pushMasterVolume = (v: number) => {
    d.set({ masterVolume: v })
    if (volTimerRef.current) clearTimeout(volTimerRef.current)
    volTimerRef.current = setTimeout(() => {
      const base = getApiBase()
      void fetch(`${base}/api/mixer/set`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ target: 'master', volume: v }),
      }).catch(() => {})
    }, 35)
  }

  const setVol = (e: PointerEvent<HTMLDivElement>) => {
    const r = volRef.current!.getBoundingClientRect()
    const v = Math.round(Math.min(100, Math.max(0, (1 - (e.clientY - r.top) / r.height) * 100)))
    pushMasterVolume(v)
  }

  const cycleAudioOutput = async () => {
    try {
      const res = await fetch(`${getApiBase()}/api/audio-outputs/switch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ target: 'next' }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok || data?.ok === false) {
        pushDeckNotification({ source: 'Audio', title: 'Could not switch output', body: String(data?.error || `HTTP ${res.status}`), tone: 'alert' })
        return
      }
      if (data?.active || data?.name) setActiveAudioName(String(data.active || data.name))
    } catch {
      pushDeckNotification({ source: 'Audio', title: 'Audio switch failed', body: 'Server unreachable', tone: 'alert' })
    }
  }

  const toggleMasterMute = async () => {
    const prev = pcMuted
    const nextMuted = !prev
    setPcMuted(nextMuted)
    try {
      const res = await fetch(`${getApiBase()}/api/mixer/set`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ target: 'master', muted: nextMuted }),
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
    } catch {
      setPcMuted(prev)
      pushDeckNotification({ source: 'Audio', title: 'Mute failed', body: 'Could not reach host mixer', tone: 'alert' })
    }
  }

  const triggerPower = async (mode: 'lock' | 'sleep') => {
    try {
      const res = await fetch(`${getApiBase()}/api/power`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: mode }),
      })
      if (!res.ok) {
        pushDeckNotification({ source: 'Power', title: `${mode} failed`, body: `HTTP ${res.status}`, tone: 'alert' })
      }
    } catch {
      pushDeckNotification({ source: 'Power', title: `${mode} failed`, body: 'Server unreachable', tone: 'alert' })
    }
  }

  const updateGalleryScroll = () => {
    const el = galleryScrollRef.current
    if (!el) return
    const max = Math.max(0, el.scrollWidth - el.clientWidth)
    setScrollState({
      ratio: max > 0 ? el.scrollLeft / max : 0,
      thumbRatio: el.scrollWidth > 0 ? Math.min(1, el.clientWidth / el.scrollWidth) : 1,
      canScroll: max > 4,
    })
  }

  useEffect(() => {
    updateGalleryScroll()
    const el = galleryScrollRef.current
    if (!el) return
    const ro = new ResizeObserver(() => updateGalleryScroll())
    ro.observe(el)
    return () => ro.disconnect()
  }, [filter, d.controlCentre, section])

  const scrubGallery = (clientX: number) => {
    const track = sliderTrackRef.current
    const el = galleryScrollRef.current
    if (!track || !el) return
    const rect = track.getBoundingClientRect()
    const pct = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width))
    const max = Math.max(0, el.scrollWidth - el.clientWidth)
    el.scrollLeft = pct * max
  }

  const widgetCard = (id: (typeof ALL_ORDER)[number]) => {
    const w = WIDGETS[id]
    const Icon = w.icon
    const selected = d.slots[d.activeSlot] === id
    return (
      <button
        key={id}
        type="button"
        data-no-swipe="true"
        onPointerDown={(event) => {
          if (event.button !== 0 && event.pointerType === 'mouse') return
          slotDragRef.current = {
            id: event.pointerId,
            fromSlot: null,
            widgetId: id,
            startX: event.clientX,
            startY: event.clientY,
            active: false,
            overSlot: null,
          }
        }}
        className={cn(
          'flex h-[82px] w-[205px] shrink-0 cursor-grab select-none items-center gap-[12px] rounded-[18px] border px-[16px] text-left text-[18px] font-bold transition-[border-color,background-color,opacity] active:cursor-grabbing active:bg-white/10 @max-[1200px]:h-[76px] @max-[1200px]:w-[185px] @max-[1200px]:text-[16px]',
          selected ? 'border-[#2aa38d] bg-[#0f2a27]' : 'border-white/[0.08] bg-[#10131b] hover:border-white/[0.15]',
          draggingWidget === id && 'opacity-55',
        )}
      >
        <span
          className="flex size-[34px] shrink-0 items-center justify-center rounded-[10px] [&_svg]:size-[22px]"
          style={{ color: w.color }}
        >
          <Icon />
        </span>
        <span className="truncate">{w.name}</span>
      </button>
    )
  }

  const toggle = (
    label: string,
    sub: string | null,
    Icon: React.ComponentType<{ className?: string }>,
    active: boolean,
    onClick: () => void,
    tint?: string,
  ) => (
    <button
      key={label}
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className="flex h-[104px] min-w-0 flex-1 flex-col items-center justify-center gap-[4px] rounded-[22px] px-[6px] transition-colors active:scale-95 @max-[1200px]:h-[96px] @max-[1200px]:min-w-[92px]"
      style={{
        background: active ? TEAL : '#15161b',
        color: active ? '#07201b' : '#e8e9ec',
      }}
    >
      <Icon className="size-[28px] shrink-0" />
      <span className="mt-[4px] max-w-full truncate text-[13px] font-semibold leading-none" style={{ color: tint && !active ? tint : undefined }}>
        {label}
      </span>
      {sub && <span className="max-w-full truncate text-[10px] leading-none opacity-55">{sub}</span>}
    </button>
  )

  const resetCcShade = (isOpen = d.controlCentre) => {
    ccDraggingRef.current = false
    setCcDragActive(false)
    if (ccRafRef.current !== null) {
      cancelAnimationFrame(ccRafRef.current)
      ccRafRef.current = null
    }
    const el = localShadeRef.current
    if (el) {
      el.style.transition = ''
      el.style.transform = isOpen ? 'translate3d(0, 0, 0)' : 'translate3d(0, -102%, 0)'
    }
  }

  useEffect(() => {
    ccDragRef.current = null
    resetCcShade(d.controlCentre)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d.controlCentre])

  useEffect(() => {
    const onWinEnd = (ev: globalThis.PointerEvent) => {
      const g = ccDragRef.current
      if (!g || g.id !== ev.pointerId) return
      ccDragRef.current = null
      resetCcShade()
    }
    window.addEventListener('pointerup', onWinEnd)
    window.addEventListener('pointercancel', onWinEnd)
    return () => {
      window.removeEventListener('pointerup', onWinEnd)
      window.removeEventListener('pointercancel', onWinEnd)
    }
  }, [])

  useEffect(() => {
    const toLocalCoords = (clientX: number, clientY: number) => {
      const el = localShadeRef.current
      if (!el) return { x: clientX, y: clientY }
      const r = el.getBoundingClientRect()
      const sx = el.offsetWidth > 0 ? r.width / el.offsetWidth : 1
      const sy = el.offsetHeight > 0 ? r.height / el.offsetHeight : 1
      return {
        x: (clientX - r.left) / (sx || 1),
        y: (clientY - r.top) / (sy || 1),
      }
    }

    const findSlotAt = (clientX: number, clientY: number): number | null => {
      const bar = slotBarRef.current
      if (!bar) return null
      const nodes = bar.querySelectorAll<HTMLElement>('[data-slot-index]')
      for (const node of nodes) {
        const r = node.getBoundingClientRect()
        if (clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom) {
          const idx = Number(node.dataset.slotIndex)
          if (Number.isFinite(idx)) return idx
        }
      }
      return null
    }

    const onMove = (ev: globalThis.PointerEvent) => {
      const sd = slotDragRef.current
      if (!sd || sd.id !== ev.pointerId) return
      if (!sd.active) {
        const dx = ev.clientX - sd.startX
        const dy = ev.clientY - sd.startY
        if (Math.hypot(dx, dy) < 8) return
        if (sd.fromSlot === null && Math.abs(dx) > Math.abs(dy) * 1.35) {
          slotDragRef.current = null
          return
        }
        sd.active = true
        setDraggingWidget(sd.widgetId)
      }
      const over = findSlotAt(ev.clientX, ev.clientY)
      sd.overSlot = over
      setDropTarget(over)
      const pt = toLocalCoords(ev.clientX, ev.clientY)
      setDragOverlay({ widgetId: sd.widgetId, x: pt.x, y: pt.y })
    }

    const onUp = (ev: globalThis.PointerEvent) => {
      const sd = slotDragRef.current
      if (!sd || sd.id !== ev.pointerId) return
      slotDragRef.current = null
      if (sd.active) {
        const target = sd.overSlot ?? findSlotAt(ev.clientX, ev.clientY)
        if (target !== null && target !== sd.fromSlot) {
          d.set({ activeSlot: target })
          d.placeWidget(sd.widgetId)
        }
      } else if (sd.fromSlot === null) {
        d.placeWidget(sd.widgetId)
      } else {
        d.set({ activeSlot: sd.fromSlot })
      }
      setDraggingWidget(null)
      setDropTarget(null)
      setDragOverlay(null)
    }

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
    }
  }, [d])

  return (
    <div
      ref={setShadeEl}
      onPointerDownCapture={(event) => {
        if (!d.controlCentre) return
        if (ccDragRef.current) {
          if (!event.isPrimary && Date.now() - ccDragRef.current.startTime < 2500) return
          ccDragRef.current = null
          resetCcShade()
        }
        const target = event.target as HTMLElement | null
        if (target?.closest('[role="slider"], input, textarea, select, [data-no-swipe]')) return
        const scrollYEl = target?.closest('.overflow-y-auto') as HTMLElement | null
        const canScrollDown = Boolean(scrollYEl && scrollYEl.scrollHeight > scrollYEl.clientHeight + 2 && scrollYEl.scrollTop + scrollYEl.clientHeight < scrollYEl.scrollHeight - 4)
        if (canScrollDown) return
        ccDraggingRef.current = true
        ccDragRef.current = { id: event.pointerId, startX: event.clientX, startY: event.clientY, startTime: Date.now(), active: false }
      }}
      onPointerMoveCapture={(event) => {
        const g = ccDragRef.current
        if (!g || g.id !== event.pointerId) return
        const dy = event.clientY - g.startY
        const dx = event.clientX - g.startX
        if (!g.active) {
          if (dy < -16 && Math.abs(dy) >= Math.abs(dx) * 1.15) {
            g.active = true
            setCcDragActive(true)
            try { localShadeRef.current?.setPointerCapture(event.pointerId) } catch {}
          } else if (Math.hypot(dx, dy) > 28) {
            ccDraggingRef.current = false
            ccDragRef.current = null
            return
          } else {
            return
          }
        }
        if (ccRafRef.current !== null) cancelAnimationFrame(ccRafRef.current)
        ccRafRef.current = requestAnimationFrame(() => {
          ccRafRef.current = null
          if (!ccDraggingRef.current) return
          const el = localShadeRef.current
          if (!el) return
          const rect = el.getBoundingClientRect()
          const sy = el.offsetHeight > 0 ? rect.height / el.offsetHeight : 1
          const y = Math.min(0, dy / (sy || 1))
          el.style.transition = 'none'
          el.style.transform = `translate3d(0, ${y}px, 0)`
        })
      }}
      onPointerUpCapture={(event) => {
        const g = ccDragRef.current
        if (!g || g.id !== event.pointerId) return
        ccDragRef.current = null
        try {
          if (localShadeRef.current?.hasPointerCapture(event.pointerId)) {
            localShadeRef.current.releasePointerCapture(event.pointerId)
          }
        } catch {}
        const dy = event.clientY - g.startY
        const dt = Math.max(1, Date.now() - g.startTime)
        const velocity = dy / dt
        const h = localShadeRef.current?.getBoundingClientRect().height ?? window.innerHeight
        const closeThreshold = Math.min(180, h * 0.28)
        const shouldClose = g.active && (dy <= -closeThreshold || (dy < -28 && velocity < -0.32))
        resetCcShade(shouldClose ? false : d.controlCentre)
        if (g.active) {
          lastCcSwipeAtRef.current = Date.now()
          if (shouldClose) {
            d.closeControlCentre()
          }
        }
      }}
      onPointerCancelCapture={(event) => {
        if (ccDragRef.current?.id === event.pointerId) {
          ccDragRef.current = null
          resetCcShade()
        }
      }}
      onClickCapture={(event) => {
        if (Date.now() - lastCcSwipeAtRef.current < 260) {
          event.stopPropagation()
          event.preventDefault()
        }
      }}
      className={cn(
        'overscroll-contain touch-none absolute inset-0 z-40 flex flex-col bg-[#08090d] px-[39px] pb-[30px] pt-[22px] text-white will-change-transform transition-transform duration-[320ms] ease-[cubic-bezier(0.22,1,0.36,1)] @max-[1200px]:px-[12px] @max-[1200px]:pb-[max(12px,env(safe-area-inset-bottom))] @max-[1200px]:pt-[max(20px,env(safe-area-inset-top))]',
      )}
      style={{ transform: d.controlCentre ? 'translate3d(0, 0, 0)' : 'translate3d(0, -102%, 0)' }}
      aria-hidden={!d.controlCentre}
      inert={!d.controlCentre}
    >
      {shouldRenderContent && (
      <>
      <header className="relative flex h-[54px] items-center justify-between rounded-[18px] border border-white/[0.08] bg-[#10131b]/95 px-[18px] text-white/75 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] @max-[1200px]:h-auto @max-[1200px]:min-h-[48px] @max-[1200px]:gap-[6px] @max-[1200px]:px-[10px] @max-[1200px]:py-[6px]">
        <div className="flex min-w-0 flex-1 items-center gap-[10px] px-[12px] text-[15px] font-semibold @max-[1200px]:gap-[6px] @max-[1200px]:px-0 @max-[1200px]:text-[12px]">
          <GripVertical className="size-[18px] shrink-0 rotate-90 text-[#46d4bb] @max-[520px]:hidden" />
          <span className="truncate whitespace-nowrap">Control Centre</span>
          <div className="ml-[4px] flex shrink-0 rounded-full bg-white/[0.05] p-[3px]" role="tablist" aria-label="Control Centre sections">
            <button type="button" role="tab" aria-selected={section === 'widgets'} onClick={() => d.set({ controlCentreSection: 'widgets' })} className={cn('rounded-full px-[12px] py-[6px] text-[12px] transition-colors @max-[520px]:px-[8px] @max-[520px]:py-[4px] @max-[520px]:text-[11px]', section === 'widgets' ? 'bg-white/10 text-white' : 'text-white/45')}>Widgets</button>
            <button type="button" role="tab" aria-selected={section === 'settings'} onClick={() => d.set({ controlCentreSection: 'settings' })} className={cn('flex items-center gap-[5px] rounded-full px-[12px] py-[6px] text-[12px] transition-colors @max-[520px]:px-[8px] @max-[520px]:py-[4px] @max-[520px]:text-[11px]', section === 'settings' ? 'bg-white/10 text-white' : 'text-white/45')}><Settings2 className="size-[12px]" /> Settings</button>
          </div>
        </div>
        <Logo className="hidden shrink-0 scale-[0.78] @[1520px]:flex" />
        <nav aria-label="Device actions" className="flex items-center gap-[6px] @max-[1200px]:hidden">
          <button
            type="button"
            onClick={() => d.set({ homeScreen: true, displayMode: false, controlCentre: false })}
            className={cn(
              'flex items-center gap-[8px] rounded-full px-[14px] py-[9px] text-[14px] font-medium transition-colors',
              d.homeScreen && !d.displayMode ? 'bg-white/[0.08] text-[#46d4bb]' : 'hover:bg-white/[0.07]',
            )}
          >
            <House className="size-[16px]" /> Home
          </button>
          <button
            type="button"
            aria-current={section === 'widgets' ? 'page' : undefined}
            onClick={() => d.set({ homeScreen: false, displayMode: false, controlCentreSection: 'widgets', controlCentre: false })}
            className={cn(
              'flex items-center gap-[8px] rounded-full px-[14px] py-[9px] text-[14px] font-medium transition-colors',
              !d.homeScreen && !d.displayMode ? 'bg-white/[0.08] text-[#46d4bb]' : 'hover:bg-white/[0.07]',
            )}
          >
            <LayoutGrid className="size-[16px]" /> Widgets
          </button>
          <button
            type="button"
            onClick={d.toggleDisplayMode}
            className={cn(
              'flex items-center gap-[8px] rounded-full px-[14px] py-[9px] text-[14px] font-medium transition-colors',
              d.displayMode ? 'bg-white/[0.08] text-[#46d4bb]' : 'hover:bg-white/[0.07]',
            )}
          >
            <MonitorOff className="size-[16px]" /> Display
          </button>
          <button type="button" onClick={toggleFullscreen} aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'} className="flex items-center gap-[8px] rounded-full px-[14px] py-[9px] text-[14px] font-medium transition-colors hover:bg-white/[0.07]">
            {isFullscreen ? <Minimize2 className="size-[16px]" /> : <Maximize2 className="size-[16px]" />}
            {isFullscreen ? 'Exit' : 'Fullscreen'}
          </button>
          <button type="button" onClick={d.closeControlCentre} className="rounded-full px-[12px] py-[8px] text-[12px] font-medium text-white/45 transition-colors hover:bg-white/[0.07] hover:text-white">Close · swipe up</button>
        </nav>
        <div className="hidden items-center gap-[4px] @max-[1200px]:flex">
          <button
            type="button"
            aria-label="Go to Home"
            onClick={() => d.set({ homeScreen: true, displayMode: false, controlCentre: false })}
            className="flex h-[34px] items-center gap-[5px] rounded-full bg-white/[0.08] px-[10px] text-[12px] font-semibold text-[#46d4bb] hover:bg-white/15"
          >
            <House className="size-[15px]" />
            <span>Home</span>
          </button>
          <button type="button" aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'} onClick={toggleFullscreen} className="flex size-[36px] shrink-0 items-center justify-center rounded-full text-white/65 hover:bg-white/10">
            {isFullscreen ? <Minimize2 className="size-[17px]" /> : <Maximize2 className="size-[17px]" />}
          </button>
          <button type="button" aria-label="Close Control Centre" onClick={d.closeControlCentre} className="flex size-[36px] shrink-0 items-center justify-center rounded-full text-white/65 hover:bg-white/10"><X className="size-[18px]" /></button>
        </div>
      </header>

      {section === 'widgets' ? (
      <div className="tc-noscroll mt-[22px] flex min-h-0 flex-1 gap-[35px] @max-[1200px]:mt-[12px] @max-[1200px]:flex-col @max-[1200px]:gap-[18px] @max-[1200px]:overflow-y-auto @max-[1200px]:overscroll-contain @max-[1200px]:pb-[14px]">
        <div className="flex min-w-0 flex-1 flex-col @max-[1200px]:min-h-[420px] @max-[1200px]:flex-none">
          <div className="mb-[10px] flex flex-wrap items-center gap-[6px]">
            <span className="mr-[4px] text-[11px] font-semibold uppercase tracking-[0.16em] text-white/35">Pages</span>
            {(d.pages ?? DEFAULT_PAGES).map((pg, idx) => {
              const isCurr = (d.activePageIndex ?? 0) === idx
              const pagesLen = (d.pages ?? DEFAULT_PAGES).length
              const isRenaming = renamingPageIdx === idx
              return (
                <div
                  key={pg.id}
                  className={cn(
                    'flex items-center gap-[5px] rounded-full border px-[12px] py-[4px] text-[12px] font-semibold transition-colors',
                    isCurr ? 'border-[#2aa38d] bg-[#0f2a27] text-[#46d4bb]' : 'border-white/[0.06] bg-[#15161b] text-white/60',
                  )}
                >
                  {isRenaming ? (
                    <input
                      autoFocus
                      value={pageNameDraft}
                      onChange={(e) => setPageNameDraft(e.target.value)}
                      onBlur={() => {
                        d.renamePage(idx, pageNameDraft)
                        setRenamingPageIdx(null)
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          d.renamePage(idx, pageNameDraft)
                          setRenamingPageIdx(null)
                        } else if (e.key === 'Escape') {
                          setRenamingPageIdx(null)
                        }
                      }}
                      className="w-[88px] bg-transparent text-[12px] font-semibold text-white outline-none"
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => d.switchPage(idx)}
                      onDoubleClick={() => {
                        setRenamingPageIdx(idx)
                        setPageNameDraft(pg.name)
                      }}
                      title="Click to switch · Double-click to rename"
                    >
                      {pg.name}
                    </button>
                  )}
                  {!isRenaming && isCurr && (
                    <button
                      type="button"
                      aria-label={`Rename ${pg.name}`}
                      onClick={() => {
                        setRenamingPageIdx(idx)
                        setPageNameDraft(pg.name)
                      }}
                      className="text-white/40 hover:text-[#46d4bb]"
                    >
                      <Pencil className="size-[11px]" />
                    </button>
                  )}
                  {pagesLen > 1 && !isRenaming && (
                    <button
                      type="button"
                      aria-label={`Remove ${pg.name}`}
                      onClick={() => d.removePage(idx)}
                      className="text-white/35 hover:text-[#f0504f]"
                    >
                      <X className="size-[12px]" />
                    </button>
                  )}
                </div>
              )
            })}
            <button
              type="button"
              onClick={d.addPage}
              className="flex items-center gap-[4px] rounded-full border border-dashed border-white/15 px-[10px] py-[4px] text-[12px] font-semibold text-white/55 hover:border-[#46d4bb] hover:text-[#46d4bb]"
            >
              <Plus className="size-[12px]" /> Page
            </button>
          </div>
          <div ref={slotBarRef} className="tc-noscroll flex min-w-0 gap-[6px] overflow-x-auto pb-[4px]">
            {layout.cols.map((_, i) => {
              const widgetId = d.slots[i]
              const w = widgetId ? WIDGETS[widgetId] : null
              const Icon = w?.icon ?? Plus
              const active = d.activeSlot === i
              const weights = d.columnWeights.length === layout.cols.length ? d.columnWeights : [...layout.cols]
              return (
                <Fragment key={i}>
                <div
                  role="button"
                  tabIndex={0}
                  data-slot-index={i}
                  data-no-swipe="true"
                  onPointerDown={(event) => {
                    if (!widgetId) {
                      d.set({ activeSlot: i })
                      return
                    }
                    if ((event.target as HTMLElement | null)?.closest('button')) return
                    event.preventDefault()
                    slotDragRef.current = {
                      id: event.pointerId,
                      fromSlot: i,
                      widgetId,
                      startX: event.clientX,
                      startY: event.clientY,
                      active: false,
                      overSlot: i,
                    }
                  }}
                  onKeyDown={(e) => e.key === 'Enter' && d.set({ activeSlot: i })}
                  className={cn(
                    'relative flex h-[170px] min-w-0 cursor-grab select-none flex-col rounded-[24px] border px-[22px] py-[18px] transition-[flex,border-color,background-color,opacity,box-shadow] duration-200 active:cursor-grabbing @max-[1200px]:h-[132px] @max-[1200px]:min-w-[240px] @max-[1200px]:px-[14px] @max-[1200px]:py-[12px]',
                    active ? 'border-[#2aa38d] bg-[#0e211f]' : 'border-white/[0.07] bg-[#121317]',
                    draggingWidget === widgetId && dropTarget !== i && 'opacity-45',
                    dropTarget === i && draggingWidget && 'scale-[1.015] border-[#46d4bb] bg-[#0c302a] shadow-[0_0_35px_rgba(70,212,187,0.16)]',
                  )}
                  style={{ flex: `${weights[i]} 1 0%` }}
                >
                  <div className="flex items-center gap-[14px]">
                    <span className="[&_svg]:size-[28px]" style={{ color: w?.color ?? TEAL }}>
                      <Icon />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[22px] font-bold leading-tight">{w?.name ?? 'Empty slot'}</div>
                      <div className="mt-[4px] truncate text-[13px] text-white/35">
                        Slot {i + 1} · {slotLabel(d.layout, i)}
                      </div>
                    </div>
                    {w && (
                      <button
                        type="button"
                        aria-label={`Remove ${w.name}`}
                        onClick={(e) => {
                          e.stopPropagation()
                          d.removeSlot(i)
                        }}
                        className="p-[6px] text-white/55"
                      >
                        <X className="size-[18px]" />
                      </button>
                    )}
                  </div>
                  <div className="mt-auto flex items-end justify-between text-[14px]">
                    <span style={{ color: active ? TEAL : 'rgba(255,255,255,0.3)' }}>
                      {w ? (active ? 'Tap or drop a widget here' : 'Tap to select · drag to rearrange') : 'Choose a widget below or drop one here'}
                    </span>
                    {w ? <GripVertical className="size-[18px] rotate-90 text-white/30" /> : <Plus className="size-[18px] text-[#46d4bb]" />}
                  </div>
                </div>
                {i < layout.cols.length - 1 && (
                  <button
                    type="button"
                    role="separator"
                    aria-orientation="vertical"
                    aria-label={`Resize panels ${i + 1} and ${i + 2}`}
                    aria-valuemin={20}
                    aria-valuemax={80}
                    aria-valuenow={Math.round((weights[i] / (weights[i] + weights[i + 1])) * 100)}
                    tabIndex={0}
                    title="Drag to resize · snaps to suggested grids"
                    onPointerDown={(event) => {
                      const rect = slotBarRef.current?.getBoundingClientRect()
                      if (!rect) return
                      event.currentTarget.setPointerCapture(event.pointerId)
                      resizeRef.current = { index: i, startX: event.clientX, width: rect.width, weights: [...weights] }
                    }}
                    onPointerMove={updateSlotWidth}
                    onPointerUp={() => { resizeRef.current = null }}
                    onPointerCancel={() => { resizeRef.current = null }}
                    onKeyDown={(event) => {
                      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
                      event.preventDefault()
                      const next = [...weights]
                      const delta = event.key === 'ArrowRight' ? 0.1 : -0.1
                      const pairTotal = next[i] + next[i + 1]
                      next[i] = Math.max(0.2, Math.min(pairTotal - 0.2, next[i] + delta))
                      next[i + 1] = pairTotal - next[i]
                      d.set({ columnWeights: next })
                    }}
                    className="group flex w-[14px] shrink-0 cursor-col-resize touch-none items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-[#46d4bb] @max-[1200px]:hidden"
                  >
                    <span className="h-[54px] w-[3px] rounded-full bg-white/15 transition-colors group-hover:bg-[#46d4bb] group-active:bg-[#46d4bb]" />
                  </button>
                )}
                </Fragment>
              )
            })}
          </div>

          <div className="mt-[14px] flex flex-wrap items-center justify-between gap-[10px] @max-[1200px]:flex-col @max-[1200px]:items-stretch">
            <div className="shrink-0 text-[12px] font-semibold uppercase tracking-[0.16em] text-white/40">
              Widgets <span className="normal-case tracking-normal text-white/55">· tap one to put it in slot {d.activeSlot + 1}</span>
            </div>
            <div className="tc-noscroll flex max-w-full flex-wrap gap-[8px] pb-[2px] @max-[1200px]:gap-[6px]">
              {FILTERS.map((f) => (
                <button
                  key={f}
                  type="button"
                  aria-pressed={filter === f}
                  onClick={() => setFilter(f)}
                  className={cn(
                    'shrink-0 rounded-full border px-[20px] py-[7px] text-[14px] font-semibold transition-colors @max-[1200px]:px-[14px] @max-[1200px]:py-[6px]',
                    filter === f ? 'border-[#2aa38d] bg-[#0f2a27] text-[#46d4bb]' : 'border-white/[0.05] bg-[#15161b] text-white/60',
                  )}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>

          <div
            ref={galleryScrollRef}
            onScroll={updateGalleryScroll}
            className="tc-noscroll mt-[12px] flex min-h-0 flex-1 items-center overflow-x-auto overflow-y-hidden pb-[2px] @max-[1200px]:min-h-[260px] @max-[1200px]:flex-none"
          >
            <div className="grid shrink-0 grid-flow-col grid-rows-4 content-center gap-[10px] @max-[1200px]:grid-rows-3" style={{ gridAutoColumns: 'max-content' }}>
              {gallery.map(widgetCard)}
            </div>
          </div>
          {scrollState.canScroll && (
            <div
              ref={sliderTrackRef}
              role="slider"
              aria-label="Scroll widgets"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(scrollState.ratio * 100)}
              tabIndex={0}
              onPointerDown={(e) => {
                sliderDragRef.current = true
                e.currentTarget.setPointerCapture(e.pointerId)
                scrubGallery(e.clientX)
              }}
              onPointerMove={(e) => sliderDragRef.current && scrubGallery(e.clientX)}
              onPointerUp={() => { sliderDragRef.current = false }}
              onPointerCancel={() => { sliderDragRef.current = false }}
              className="relative mx-auto mt-[8px] h-[16px] w-full max-w-[360px] cursor-pointer touch-none py-[5px]"
            >
              <div className="h-[6px] w-full rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-[#46d4bb] transition-[width] duration-150"
                  style={{
                    width: `${Math.max(18, scrollState.thumbRatio * 100)}%`,
                    transform: `translateX(${scrollState.ratio * ((100 / Math.max(18, scrollState.thumbRatio * 100)) * 100 - 100)}%)`,
                  }}
                />
              </div>
            </div>
          )}
        </div>

        <div className="flex w-[603px] shrink-0 flex-col @max-[1550px]:w-[480px] @max-[1200px]:w-full">
          <div className="text-[12px] font-semibold uppercase tracking-[0.16em] text-white/35">Layout</div>
          <div className="mt-[10px] grid grid-cols-6 gap-[8px]">
            {LAYOUTS.map((l) => (
              <button
                key={l.id}
                type="button"
                aria-label={`Layout ${l.id}`}
                aria-pressed={d.layout === l.id}
                onClick={() => d.setLayout(l.id)}
                className={cn(
                  'flex h-[46px] w-full items-center justify-center rounded-[14px] border transition-colors',
                  d.layout === l.id ? 'border-[#2aa38d] bg-[#0f2a27]' : 'border-white/[0.05] bg-[#15161b]',
                )}
              >
                <LayoutIcon id={l.id} cols={l.cols} active={d.layout === l.id} />
              </button>
            ))}
          </div>

          <div className="mt-[12px] flex flex-wrap items-center gap-[6px]">
            <span className="shrink-0 text-[11px] font-semibold uppercase tracking-[0.14em] text-white/35">Templates</span>
            {PAGE_TEMPLATES.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => d.applyTemplate(tpl.id)}
                className="shrink-0 rounded-full border border-white/[0.06] bg-[#15161b] px-[12px] py-[5px] text-[12px] font-semibold text-white/75 transition-colors hover:border-[#2aa38d] hover:text-[#46d4bb]"
              >
                {tpl.name}
              </button>
            ))}
          </div>

          <div className="mt-[18px] text-[12px] font-semibold uppercase tracking-[0.16em] text-white/35">System</div>
          <div className="mt-[10px] flex min-h-0 flex-1 gap-[18px] @max-[1200px]:gap-[8px]">
            <div className="flex min-w-0 flex-1 flex-col gap-[22px] @max-[1200px]:gap-[12px]">
              <div className="flex h-[72px] items-center rounded-[20px] bg-[#15161b] pl-[20px] pr-[14px]">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[22px] font-bold leading-none">{music.trackTitle ?? 'Nothing playing'}</div>
                  <div className="mt-[6px] truncate text-[13px] uppercase text-white/35">{music.trackArtist ?? 'Spotify idle'}</div>
                </div>
                <button type="button" aria-label="Previous track" onClick={music.prev} className="p-[10px] text-white/70">
                  <SkipBack className="size-[22px]" />
                </button>
                <button
                  type="button"
                  aria-label={music.playing ? 'Pause' : 'Play'}
                  onClick={music.toggle}
                  className="mx-[6px] flex size-[52px] items-center justify-center rounded-full bg-white/85 text-black"
                >
                  {music.playing ? <Pause className="size-[22px] fill-current" /> : <Play className="size-[22px] fill-current" />}
                </button>
                <button type="button" aria-label="Next track" onClick={music.next} className="p-[10px] text-white/70">
                  <SkipForward className="size-[22px]" />
                </button>
              </div>
              <div className="flex gap-[14px] @max-[1200px]:flex-wrap @max-[1200px]:gap-[8px]">
                {toggle('Night light', null, Moon, d.nightLight, () => d.set({ nightLight: !d.nightLight }))}
                {toggle('Switch Audio', activeAudioName || 'Next device', Headphones, false, () => void cycleAudioOutput())}
                {toggle(pcMuted ? 'Unmute PC' : 'Mute PC', null, pcMuted ? VolumeX : Volume2, pcMuted, () => void toggleMasterMute(), '#f2b53a')}
                {toggle('Ambient', null, MonitorOff, d.displayMode, () => d.toggleDisplayMode())}
              </div>
              <div className="-mt-[8px] flex gap-[14px] @max-[1200px]:mt-0 @max-[1200px]:flex-wrap @max-[1200px]:gap-[8px]">
                <button
                  type="button"
                  onClick={() => {
                    d.placeWidget('focus')
                    d.set({ homeScreen: false })
                    d.closeControlCentre()
                  }}
                  className="flex h-[104px] min-w-0 flex-1 flex-col items-center justify-center gap-[8px] rounded-[22px] bg-[#15161b] px-[6px] text-white/75 transition-colors hover:bg-white/[0.08] active:scale-95 @max-[1200px]:h-[96px] @max-[1200px]:min-w-[92px]"
                >
                  <Timer className="size-[28px] shrink-0 text-[#46d4bb]" />
                  <span className="max-w-full truncate text-[13px] font-semibold">Quick Focus</span>
                </button>
              </div>
            </div>

            <div
              ref={volRef}
              role="slider"
              aria-label="Master volume"
              aria-orientation="vertical"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={d.masterVolume}
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'ArrowUp') { e.preventDefault(); pushMasterVolume(Math.min(100, d.masterVolume + 3)) }
                if (e.key === 'ArrowDown') { e.preventDefault(); pushMasterVolume(Math.max(0, d.masterVolume - 3)) }
              }}
              onPointerDown={(e) => {
                dragging.current = true
                e.currentTarget.setPointerCapture(e.pointerId)
                setVol(e)
              }}
              onPointerMove={(e) => dragging.current && setVol(e)}
              onPointerUp={() => (dragging.current = false)}
              className="relative mt-[0px] h-full max-h-[402px] w-[80px] shrink-0 cursor-pointer touch-none overflow-hidden rounded-[30px] bg-[#15161b] @max-[1200px]:h-[220px] @max-[1200px]:w-[56px] @max-[1200px]:rounded-[22px]"
            >
              <div
                className="absolute inset-x-0 bottom-0 bg-gradient-to-b from-[#e7eaee] to-[#c9ced4]"
                style={{ height: `${d.masterVolume}%` }}
              >
                <span className="absolute left-1/2 top-[-6px] size-[66px] -translate-x-1/2 rounded-full bg-gradient-to-b from-[#9aa0a8] to-[#d0d4d9]" />
              </div>
              <Volume2 className="pointer-events-none absolute bottom-[22px] left-1/2 size-[28px] -translate-x-1/2 text-[#2b2e34]" />
            </div>
          </div>
        </div>
      </div>
      ) : (
        <section aria-label="Device settings" className="tc-noscroll overscroll-contain mt-[14px] grid min-h-0 flex-1 grid-cols-2 gap-[16px] overflow-y-auto @min-[1200px]:grid-cols-4 @max-[1200px]:grid-cols-1 @max-[1200px]:gap-[12px]">
          <div className="rounded-[20px] border border-white/[0.08] bg-[#10131b] p-[24px] shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] @max-[1200px]:p-[16px]">
            <div className="flex items-center gap-[12px] text-[19px] font-bold"><MonitorOff className="size-[20px] text-[#46d4bb]" /> Display</div>
            <p className="mt-[8px] text-[13px] text-white/40">Screen and ambient display preferences</p>
            <button type="button" onClick={d.toggleDisplayMode} className="mt-[24px] flex w-full items-center justify-between rounded-[16px] bg-white/[0.05] px-[16px] py-[14px] text-left text-[14px]">
              Ambient display <span className={cn('rounded-full px-[10px] py-[5px] text-[11px]', d.displayMode ? 'bg-[#46d4bb] text-[#07201b]' : 'bg-white/10 text-white/55')}>{d.displayMode ? 'On' : 'Off'}</span>
            </button>
            <button type="button" onClick={() => d.set({ nightLight: !d.nightLight })} className="mt-[10px] flex w-full items-center justify-between rounded-[16px] bg-white/[0.05] px-[16px] py-[14px] text-left text-[14px]">Night light <span className={cn('rounded-full px-[10px] py-[5px] text-[11px]', d.nightLight ? 'bg-[#46d4bb] text-[#07201b]' : 'bg-white/10 text-white/55')}>{d.nightLight ? 'On' : 'Off'}</span></button>
            <button type="button" onClick={() => d.set({ wallpaper: d.wallpaper === 'aurora' ? 'earth' : 'aurora' })} className="mt-[10px] flex w-full items-center justify-between rounded-[16px] bg-white/[0.05] px-[16px] py-[14px] text-left text-[14px]">Wallpaper <span className="rounded-full bg-white/10 px-[10px] py-[5px] text-[11px] capitalize text-white/75">{d.wallpaper}</span></button>
            <div className="mt-[14px]">
              <span className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-white/40">Theme Pack</span>
              <div className="mt-[8px] flex flex-wrap gap-[6px]">
                {(
                  [
                    { id: 'tactile', label: 'Tactile', swatch: '#46d4bb' },
                    { id: 'neondusk', label: 'Neon Dusk', swatch: '#ff4fd8' },
                    { id: 'frostline', label: 'Frostline', swatch: '#58c4ff' },
                    { id: 'phosphor', label: 'Phosphor', swatch: '#46f080' },
                    { id: 'inkwell', label: 'Inkwell', swatch: '#f5b851' },
                  ] as { id: ThemePackId; label: string; swatch: string }[]
                ).map((tp) => {
                  const active = (d.themePack || 'tactile') === tp.id
                  return (
                    <button
                      key={tp.id}
                      type="button"
                      onClick={() => d.set({ themePack: tp.id })}
                      className={cn(
                        'flex items-center gap-[6px] rounded-full border px-[11px] py-[6px] text-[12px] font-semibold transition-colors',
                        active
                          ? 'border-white/30 bg-white/[0.14] text-white'
                          : 'border-white/[0.07] bg-white/[0.04] text-white/60 hover:bg-white/[0.08] hover:text-white',
                      )}
                    >
                      <span className="size-[9px] rounded-full" style={{ backgroundColor: tp.swatch }} />
                      {tp.label}
                    </button>
                  )
                })}
              </div>
            </div>
          </div>
          <div className="rounded-[24px] border border-white/[0.07] bg-[#121317] p-[24px] @max-[1200px]:p-[16px]">
            <div className="flex items-center gap-[12px] text-[19px] font-bold"><Power className="size-[20px] text-[#46d4bb]" /> PC Actions</div>
            <p className="mt-[8px] text-[13px] text-white/40">Real Windows audio output &amp; power controls</p>
            <button type="button" onClick={() => void cycleAudioOutput()} className="mt-[24px] flex w-full items-center justify-between rounded-[16px] bg-white/[0.05] px-[16px] py-[14px] text-left text-[14px]"><span>Switch Audio Output</span> <span className="max-w-[120px] truncate rounded-full bg-white/10 px-[10px] py-[5px] text-[11px] text-white/75">{activeAudioName || 'Next'}</span></button>
            <button type="button" onClick={() => void triggerPower('lock')} className="mt-[10px] flex w-full items-center justify-between rounded-[16px] bg-white/[0.05] px-[16px] py-[14px] text-left text-[14px]"><span>Lock Windows PC</span> <Lock className="size-[15px] text-white/55" /></button>
            <button type="button" onClick={() => void triggerPower('sleep')} className="mt-[10px] flex w-full items-center justify-between rounded-[16px] bg-white/[0.05] px-[16px] py-[14px] text-left text-[14px]"><span>Sleep PC</span> <Moon className="size-[15px] text-white/55" /></button>
          </div>
          <div className="rounded-[24px] border border-white/[0.07] bg-[#121317] p-[24px] @max-[1200px]:p-[16px]">
            <div className="flex items-center gap-[12px] text-[19px] font-bold"><Volume2 className="size-[20px] text-[#46d4bb]" /> Sound &amp; region</div>
            <p className="mt-[8px] text-[13px] text-white/40">Volume, weather place, timezone &amp; crypto currency</p>
            <label htmlFor="settings-volume" className="mt-[18px] flex items-center justify-between text-[14px]">Master volume <span className="text-white/45">{d.masterVolume}%</span></label>
            <input id="settings-volume" type="range" min="0" max="100" value={d.masterVolume} onChange={(event) => pushMasterVolume(Number(event.target.value))} className="mt-[10px] w-full accent-[#46d4bb]" />
            <button type="button" aria-pressed={pcMuted} onClick={() => void toggleMasterMute()} className="mt-[12px] flex w-full items-center justify-between rounded-[14px] bg-white/[0.05] px-[14px] py-[11px] text-left text-[14px]">Mute Master Audio <span className={cn('rounded-full px-[10px] py-[4px] text-[11px]', pcMuted ? 'bg-[#f2b53a] text-[#1c1304]' : 'bg-white/10 text-white/55')}>{pcMuted ? 'Muted' : 'Active'}</span></button>
            <div className="mt-[12px] grid grid-cols-2 gap-[8px]">
              <div>
                <label htmlFor="settings-location" className="block text-[11px] uppercase tracking-[0.12em] text-white/40">Weather place</label>
                <input
                  id="settings-location"
                  value={d.location}
                  onChange={(e) => d.set({ location: e.target.value })}
                  placeholder="City name"
                  className="mt-[5px] h-[38px] w-full rounded-[12px] border border-white/10 bg-white/[0.05] px-[12px] text-[13px] text-white outline-none focus:border-[#46d4bb]"
                />
              </div>
              <div>
                <label htmlFor="settings-currency" className="block text-[11px] uppercase tracking-[0.12em] text-white/40">Crypto currency</label>
                <select
                  id="settings-currency"
                  value={d.cryptoCurrency}
                  onChange={(e) => d.set({ cryptoCurrency: e.target.value as 'usd' | 'inr' | 'eur' | 'gbp' })}
                  className="mt-[5px] h-[38px] w-full rounded-[12px] border border-white/10 bg-[#1b1c22] px-[10px] text-[13px] text-white outline-none focus:border-[#46d4bb]"
                >
                  <option value="usd">USD ($)</option>
                  <option value="inr">INR (₹)</option>
                  <option value="eur">EUR (€)</option>
                  <option value="gbp">GBP (£)</option>
                </select>
              </div>
            </div>
            <div className="mt-[10px] grid grid-cols-2 gap-[8px]">
              <div>
                <label htmlFor="settings-timezone" className="block text-[11px] uppercase tracking-[0.12em] text-white/40">Timezone</label>
                <select
                  id="settings-timezone"
                  value={d.timezone}
                  onChange={(e) => d.set({ timezone: e.target.value })}
                  className="mt-[5px] h-[38px] w-full rounded-[12px] border border-white/10 bg-[#1b1c22] px-[10px] text-[13px] text-white outline-none focus:border-[#46d4bb]"
                >
                  <option value="auto">Auto (Device local)</option>
                  <option value="Asia/Kolkata">Asia/Kolkata (IST)</option>
                  <option value="America/New_York">America/New_York (EST)</option>
                  <option value="America/Los_Angeles">America/Los_Angeles (PST)</option>
                  <option value="Europe/London">Europe/London (GMT)</option>
                  <option value="Europe/Berlin">Europe/Berlin (CET)</option>
                  <option value="Asia/Dubai">Asia/Dubai (GST)</option>
                  <option value="Asia/Tokyo">Asia/Tokyo (JST)</option>
                  <option value="UTC">UTC</option>
                </select>
              </div>
              <div>
                <span className="block text-[11px] uppercase tracking-[0.12em] text-white/40">Time format</span>
                <div className="mt-[5px] flex h-[38px] rounded-[12px] border border-white/10 bg-[#1b1c22] p-[3px]">
                  {(['12h', '24h'] as const).map((fmt) => (
                    <button
                      key={fmt}
                      type="button"
                      aria-pressed={d.timeFormat === fmt}
                      onClick={() => d.set({ timeFormat: fmt })}
                      className={cn(
                        'flex-1 rounded-[9px] text-[12px] font-semibold uppercase transition-colors',
                        d.timeFormat === fmt ? 'bg-[#46d4bb] text-[#07201b]' : 'text-white/55 hover:text-white',
                      )}
                    >
                      {fmt}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
          <div className="rounded-[24px] border border-white/[0.07] bg-[#121317] p-[24px] @max-[1200px]:p-[16px]">
            <div className="flex items-center gap-[12px] text-[19px] font-bold"><Radio className="size-[20px] text-[#9146ff]" /> Twitch &amp; OBS</div>
            <p className="mt-[8px] text-[13px] text-white/40">Connect your Twitch chat &amp; OBS WebSocket (v5)</p>
            <div className="mt-[18px]">
              <label htmlFor="settings-twitch" className="block text-[11px] uppercase tracking-[0.12em] text-white/40">Twitch channel</label>
              <input
                id="settings-twitch"
                value={d.twitchChannel ?? ''}
                onChange={(e) => d.set({ twitchChannel: e.target.value.replace(/^#/, '').trim() })}
                placeholder="your_twitch_username"
                className="mt-[5px] h-[38px] w-full rounded-[12px] border border-white/10 bg-white/[0.05] px-[12px] text-[13px] text-white outline-none focus:border-[#9146ff]"
              />
            </div>
            <div className="mt-[12px] grid grid-cols-2 gap-[8px]">
              <div>
                <label htmlFor="settings-obs-port" className="block text-[11px] uppercase tracking-[0.12em] text-white/40">OBS Port</label>
                <input
                  id="settings-obs-port"
                  type="number"
                  value={d.obsPort ?? 4455}
                  onChange={(e) => d.set({ obsPort: Number(e.target.value) || 4455 })}
                  className="mt-[5px] h-[38px] w-full rounded-[12px] border border-white/10 bg-white/[0.05] px-[12px] text-[13px] text-white outline-none focus:border-[#46d4bb]"
                />
              </div>
              <div>
                <label htmlFor="settings-obs-pass" className="block text-[11px] uppercase tracking-[0.12em] text-white/40">
                  OBS Password {obsPassSaved ? '· Saved' : ''}
                </label>
                <input
                  id="settings-obs-pass"
                  type="password"
                  value={obsPassDraft}
                  onChange={(e) => setObsPassDraft(e.target.value)}
                  onBlur={() => { if (obsPassDraft) void saveObsPassword(obsPassDraft) }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && obsPassDraft) {
                      e.preventDefault()
                      void saveObsPassword(obsPassDraft)
                    }
                  }}
                  placeholder="Saved on PC (Auto)"
                  className="mt-[5px] h-[38px] w-full rounded-[12px] border border-white/10 bg-white/[0.05] px-[12px] text-[13px] text-white outline-none focus:border-[#46d4bb]"
                />
              </div>
            </div>
            <TwitchAuthPanel />
            <label className="mt-[12px] flex cursor-pointer items-center justify-between gap-[12px] rounded-[12px] border border-white/10 bg-white/[0.03] px-[12px] py-[9px]">
              <div>
                <div className="text-[13px] font-semibold text-white">Cache clips in tab</div>
                <div className="text-[11px] text-white/45">Preload clip previews in RAM for lag-free playback</div>
              </div>
              <input
                type="checkbox"
                checked={d.cacheClipsInTab !== false}
                onChange={(e) => d.set({ cacheClipsInTab: e.target.checked })}
                className="size-[16px] accent-[#3fd07a]"
              />
            </label>
            <label className={cn('mt-[10px] flex items-center justify-between gap-[12px] rounded-[12px] border border-white/10 bg-white/[0.03] px-[12px] py-[9px]', scriptIsLocal ? 'cursor-pointer' : 'opacity-60')}>
              <div>
                <div className="text-[13px] font-semibold text-white">Allow Custom Scripts</div>
                <div className="text-[11px] text-white/45">
                  {scriptIsLocal ? 'Enable /api/script PowerShell actions' : 'PC-only setting (disabled on remote devices)'}
                  {scriptStatusMsg ? ` · ${scriptStatusMsg}` : ''}
                </div>
              </div>
              <input
                type="checkbox"
                disabled={!scriptIsLocal}
                checked={allowScript}
                onChange={(e) => void toggleAllowScript(e.target.checked)}
                className="size-[16px] accent-[#3fd07a]"
              />
            </label>
            <div className="mt-[10px] flex items-center justify-between gap-[12px] rounded-[12px] border border-white/10 bg-white/[0.03] px-[12px] py-[9px]">
              <div>
                <div className="text-[13px] font-semibold text-white">Server</div>
                <div className="text-[11px] text-white/45">Restart the TACTILE backend and reload</div>
              </div>
              <button
                type="button"
                disabled={restartingServer}
                onClick={() => void handleRestartServer()}
                className="flex h-[34px] shrink-0 items-center gap-[6px] rounded-[10px] bg-white/[0.08] px-[12px] text-[12px] font-bold text-white transition-colors hover:bg-[#46d4bb] hover:text-[#071c18] disabled:opacity-60"
              >
                <RotateCcw className={cn('size-[13px]', restartingServer && 'animate-spin')} />
                {restartingServer ? 'Restarting…' : 'Restart'}
              </button>
            </div>
          </div>
          <TabletKioskCard />
        </section>
      )}
      {dragOverlay && (() => {
        const w = WIDGETS[dragOverlay.widgetId]
        if (!w) return null
        const Icon = w.icon
        return (
          <div
            data-drag-overlay="true"
            className="pointer-events-none absolute z-50 flex h-[64px] w-[190px] -translate-x-1/2 -translate-y-1/2 items-center gap-[10px] rounded-[16px] border-2 border-[#46d4bb] bg-[#121317]/95 px-[14px] text-white shadow-2xl"
            style={{ left: dragOverlay.x, top: dragOverlay.y }}
          >
            <span className="flex size-[30px] shrink-0 items-center justify-center rounded-[9px]" style={{ color: w.color }}>
              <Icon className="size-[20px]" />
            </span>
            <span className="truncate text-[15px] font-bold">{w.name}</span>
          </div>
        )
      })()}
      </>
      )}
    </div>
  )
}

function TabletKioskCard() {
  const [bridge, setBridge] = useState<TactileKioskNativeBridge | null>(null)
  const [hostUrl, setHostUrl] = useState('')
  const [reconnecting, setReconnecting] = useState(false)
  const [pinInput, setPinInput] = useState('')
  const [newPin, setNewPin] = useState('')
  const [holdMs, setHoldMs] = useState(0)
  const [unlocked, setUnlocked] = useState(false)
  const holdTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)

  useEffect(() => {
    const b = getKioskBridge()
    setBridge(b)
    if (b?.getHostUrl) {
      try {
        setHostUrl(b.getHostUrl() || '')
      } catch {}
    } else {
      try {
        setHostUrl(window.localStorage.getItem('tactile-server-url') || '')
      } catch {}
    }
    return () => {
      if (holdTimerRef.current) clearInterval(holdTimerRef.current)
    }
  }, [])

  const handleReconnect = async () => {
    if (reconnecting) return
    setReconnecting(true)
    if (bridge?.reconnect) {
      bridge.reconnect()
      pushDeckNotification({ source: 'Tablet Kiosk', title: 'Reconnecting to PC host…', tone: 'info' })
      setTimeout(() => setReconnecting(false), 1800)
      return
    }
    const base = getApiBase()
    try {
      const res = await fetch(`${base}/api/version`, { cache: 'no-store', signal: AbortSignal.timeout(2500) })
      if (res.ok) {
        window.location.reload()
        return
      }
    } catch {}
    pushDeckNotification({ source: 'Connection', title: 'PC host unreachable', body: base || 'Check USB / Wi-Fi connection', tone: 'alert' })
    setReconnecting(false)
  }

  const handleSaveUrl = () => {
    const clean = hostUrl.trim().replace(/\/+$/, '')
    try {
      if (clean) window.localStorage.setItem('tactile-server-url', clean)
      else window.localStorage.removeItem('tactile-server-url')
    } catch {}
    if (bridge?.setHostUrl) {
      bridge.setHostUrl(clean)
      pushDeckNotification({ source: 'Tablet Kiosk', title: 'Host URL updated', body: clean || 'Auto-detect (USB / Wi-Fi)', tone: 'success' })
    } else {
      pushDeckNotification({ source: 'Connection', title: 'Host URL saved', body: clean || 'Default host', tone: 'success' })
      window.location.reload()
    }
  }

  const handleResetAuto = () => {
    setHostUrl('')
    try {
      window.localStorage.removeItem('tactile-server-url')
    } catch {}
    if (bridge?.resetAutoDetect) {
      bridge.resetAutoDetect()
      pushDeckNotification({ source: 'Tablet Kiosk', title: 'Reset to Auto-Detect', body: 'USB (127.0.0.1:3000) / Wi-Fi', tone: 'info' })
    } else {
      window.location.reload()
    }
  }

  const stopHold = () => {
    if (holdTimerRef.current) {
      clearInterval(holdTimerRef.current)
      holdTimerRef.current = null
    }
    setHoldMs(0)
  }

  const startHold = () => {
    stopHold()
    const started = Date.now()
    holdTimerRef.current = setInterval(() => {
      const elapsed = Date.now() - started
      if (elapsed >= 3000) {
        stopHold()
        if (!pinInput.trim()) {
          pushDeckNotification({ source: 'Kiosk Security', title: 'Enter Admin PIN first', body: 'Default PIN is 000000', tone: 'alert' })
          return
        }
        if (bridge?.verifyPin && !bridge.verifyPin(pinInput.trim())) {
          pushDeckNotification({ source: 'Kiosk Security', title: 'Incorrect Admin PIN', tone: 'alert' })
          return
        }
        setUnlocked(true)
        pushDeckNotification({ source: 'Kiosk Security', title: 'Kiosk Admin Unlocked', tone: 'success' })
      } else {
        setHoldMs(elapsed)
      }
    }, 60)
  }

  const handleExitKiosk = () => {
    if (!bridge?.exitKiosk) {
      pushDeckNotification({ source: 'Tablet Kiosk', title: 'Android Kiosk app only', body: 'Open TACTILE on the tablet to change Home app', tone: 'info' })
      return
    }
    const ok = bridge.exitKiosk(pinInput.trim())
    if (!ok) {
      setUnlocked(false)
      pushDeckNotification({ source: 'Kiosk Security', title: 'Incorrect Admin PIN', tone: 'alert' })
    }
  }

  const handleChangePin = () => {
    const cleanNew = newPin.trim()
    if (cleanNew.length < 4) {
      pushDeckNotification({ source: 'Kiosk Security', title: 'PIN too short', body: 'Minimum 4 digits required', tone: 'alert' })
      return
    }
    if (!bridge?.changePin) {
      pushDeckNotification({ source: 'Tablet Kiosk', title: 'Android Kiosk app only', tone: 'info' })
      return
    }
    const ok = bridge.changePin(pinInput.trim(), cleanNew)
    if (ok) {
      setPinInput(cleanNew)
      setNewPin('')
      pushDeckNotification({ source: 'Kiosk Security', title: 'Admin PIN updated', tone: 'success' })
    } else {
      pushDeckNotification({ source: 'Kiosk Security', title: 'Current PIN incorrect', tone: 'alert' })
    }
  }

  const holdPct = Math.min(100, Math.round((holdMs / 3000) * 100))
  const holdSecsLeft = Math.max(1, Math.ceil((3000 - holdMs) / 1000))

  return (
    <div className="rounded-[24px] border border-white/[0.07] bg-[#121317] p-[24px] @max-[1200px]:p-[16px]">
      <div className="flex items-center justify-between gap-[10px]">
        <div className="flex items-center gap-[12px] text-[19px] font-bold">
          <Tablet className="size-[20px] text-[#46d4bb]" /> Tablet &amp; Reconnect
        </div>
        <span className="rounded-full bg-white/[0.07] px-[9px] py-[3px] text-[10px] font-bold uppercase tracking-[0.08em] text-[#46d4bb]">
          {bridge ? 'Kiosk Linked' : 'Web / PC'}
        </span>
      </div>
      <p className="mt-[8px] text-[13px] text-white/40">
        Reconnect host, custom PC URL, and 3s hold Kiosk Admin controls
      </p>

      <div className="mt-[18px] flex gap-[8px]">
        <button
          type="button"
          onClick={() => void handleReconnect()}
          disabled={reconnecting}
          className="flex h-[40px] flex-1 items-center justify-center gap-[8px] rounded-[14px] bg-[#46d4bb] px-[14px] text-[13px] font-bold text-[#071c18] transition-colors hover:bg-[#66e3cd] disabled:opacity-60"
        >
          <RefreshCw className={cn('size-[14px]', reconnecting && 'animate-spin')} />
          {reconnecting ? 'Reconnecting…' : 'Reconnect to PC'}
        </button>
        <button
          type="button"
          onClick={handleResetAuto}
          className="flex h-[40px] items-center justify-center rounded-[14px] border border-white/10 bg-white/[0.05] px-[12px] text-[12px] font-semibold text-white/80 hover:bg-white/[0.1]"
        >
          Auto-Detect
        </button>
      </div>

      <div className="mt-[12px]">
        <label htmlFor="settings-kiosk-url" className="block text-[11px] uppercase tracking-[0.12em] text-white/40">
          PC Host URL (blank = USB / Wi-Fi)
        </label>
        <div className="mt-[5px] flex gap-[8px]">
          <input
            id="settings-kiosk-url"
            value={hostUrl}
            onChange={(e) => setHostUrl(e.target.value)}
            placeholder="http://192.168.1.100:3000"
            className="h-[38px] min-w-0 flex-1 rounded-[12px] border border-white/10 bg-white/[0.05] px-[12px] text-[13px] text-white outline-none focus:border-[#46d4bb]"
          />
          <button
            type="button"
            onClick={handleSaveUrl}
            className="h-[38px] shrink-0 rounded-[12px] bg-white/[0.1] px-[12px] text-[12px] font-bold text-white hover:bg-white/[0.18]"
          >
            Save
          </button>
        </div>
      </div>

      <div className="mt-[14px] rounded-[16px] border border-white/[0.07] bg-white/[0.03] p-[12px]">
        <div className="flex items-center gap-[8px] text-[12px] font-bold text-white/75">
          <ShieldCheck className="size-[14px] text-[#46d4bb]" />
          <span>Kiosk Admin (PIN + Hold 3s)</span>
        </div>
        <div className="mt-[8px] flex gap-[8px]">
          <input
            type="password"
            inputMode="numeric"
            value={pinInput}
            onChange={(e) => setPinInput(e.target.value)}
            placeholder="Admin PIN (000000)"
            className="h-[38px] min-w-0 flex-1 rounded-[11px] border border-white/10 bg-[#181a21] px-[12px] text-[13px] text-white outline-none focus:border-[#46d4bb]"
          />
          <button
            type="button"
            onPointerDown={startHold}
            onPointerUp={stopHold}
            onPointerLeave={stopHold}
            onPointerCancel={stopHold}
            className="relative h-[38px] shrink-0 overflow-hidden rounded-[11px] bg-[#46d4bb]/20 px-[14px] text-[12px] font-bold text-[#46d4bb] select-none"
          >
            <span
              className="absolute inset-y-0 left-0 bg-[#46d4bb]/35 transition-none"
              style={{ width: `${holdPct}%` }}
            />
            <span className="relative">
              {holdMs > 0 ? `HOLD (${holdSecsLeft}s)` : unlocked ? 'UNLOCKED' : 'HOLD 3s'}
            </span>
          </button>
        </div>

        {unlocked && (
          <div className="mt-[10px] flex flex-col gap-[8px] border-t border-white/[0.07] pt-[10px]">
            <button
              type="button"
              onClick={handleExitKiosk}
              className="flex h-[36px] w-full items-center justify-center gap-[8px] rounded-[11px] bg-[#f04545]/20 text-[12px] font-bold text-[#ff8585] hover:bg-[#f04545]/30"
            >
              <Lock className="size-[13px]" />
              Exit Kiosk (Change Default Home App)
            </button>
            <div className="flex gap-[8px]">
              <input
                type="password"
                inputMode="numeric"
                value={newPin}
                onChange={(e) => setNewPin(e.target.value)}
                placeholder="New PIN (min 4 digits)"
                className="h-[36px] min-w-0 flex-1 rounded-[11px] border border-white/10 bg-[#181a21] px-[12px] text-[12px] text-white outline-none focus:border-[#46d4bb]"
              />
              <button
                type="button"
                onClick={handleChangePin}
                className="flex h-[36px] shrink-0 items-center gap-[6px] rounded-[11px] bg-white/[0.1] px-[12px] text-[12px] font-bold text-white hover:bg-white/[0.18]"
              >
                <KeyRound className="size-[12px]" />
                Set PIN
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
