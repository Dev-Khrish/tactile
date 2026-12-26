'use client'

import { Fragment, memo, useEffect, useRef, useState, type PointerEvent } from 'react'
import { BENTO_LAYOUTS, DEFAULT_PAGES, LAYOUTS, useDeviceShallow, type WidgetId } from './store'
import { WIDGETS } from './registry'
import { ControlCentre } from './control-centre'
import { WidgetsTopBar } from './top-bar'
import { HomeWidget } from './widgets/home'
import { House, Plus, SlidersHorizontal } from 'lucide-react'

export const SCREEN_W = 2560
export const SCREEN_H = 720

const SlotCell = memo(function SlotCell({ widgetId }: { widgetId: WidgetId }) {
  const def = WIDGETS[widgetId]
  const Comp = def?.component
  return Comp ? <Comp /> : null
})

export function Device() {
  const outerRef = useRef<HTMLDivElement>(null)
  const boxRef = useRef<HTMLDivElement>(null)
  const device = useDeviceShallow((s) => ({
    layout: s.layout,
    pages: s.pages,
    activePageIndex: s.activePageIndex,
    activeSlot: s.activeSlot,
    homeScreen: s.homeScreen,
    controlCentre: s.controlCentre,
    displayMode: s.displayMode,
    themePack: s.themePack,
    slots: s.slots,
    columnWeights: s.columnWeights,
    nightLight: s.nightLight,
    set: s.set,
    switchPage: s.switchPage,
    openControlCentre: s.openControlCentre,
  }))
  const compact = false
  const [viewport, setViewport] = useState({ w: SCREEN_W, h: SCREEN_H, scale: 1 })
  const [swiping, setSwiping] = useState(false)
  const [shadeDragging, setShadeDragging] = useState(false)
  const swipeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const beginSwipeWindow = (holdMs?: number) => {
    if (swipeTimerRef.current) {
      clearTimeout(swipeTimerRef.current)
      swipeTimerRef.current = null
    }
    setSwiping(true)
    if (typeof holdMs === 'number') {
      swipeTimerRef.current = setTimeout(() => {
        swipeTimerRef.current = null
        setSwiping(false)
      }, holdMs)
    }
  }

  useEffect(() => {
    const el = outerRef.current
    if (!el) return
    const updateScale = () => {
      const w = el.clientWidth || window.innerWidth
      const h = el.clientHeight || window.innerHeight
      const aspect = w / Math.max(1, h)
      if (aspect >= 2.3) {
        setViewport({ w: SCREEN_W, h: SCREEN_H, scale: Math.min(w / SCREEN_W, h / SCREEN_H) })
      } else if (aspect < 1.1) {
        const vw = Math.max(820, Math.round(920 * aspect))
        const vh = Math.round(vw / Math.max(0.25, aspect))
        setViewport({ w: vw, h: vh, scale: w / vw })
      } else {
        const vw = Math.max(1440, Math.round(860 * aspect))
        const vh = Math.round(vw / Math.max(0.25, aspect))
        setViewport({ w: vw, h: vh, scale: w / vw })
      }
    }
    updateScale()
    const observer = new ResizeObserver(updateScale)
    observer.observe(el)
    window.addEventListener('resize', updateScale)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', updateScale)
    }
  }, [])

  const layout = LAYOUTS.find((l) => l.id === device.layout) ?? LAYOUTS[0]
  const pages = device.pages && device.pages.length > 0 ? device.pages : DEFAULT_PAGES
  const activePageIndex = Math.min(pages.length - 1, Math.max(0, device.activePageIndex ?? 0))
  const compactSlideCount = 1 + layout.cols.length
  const compactIndex = device.homeScreen ? 0 : Math.min(layout.cols.length - 1, Math.max(0, device.activeSlot)) + 1

  const stageRef = useRef<HTMLDivElement>(null)
  const trackRef = useRef<HTMLDivElement>(null)
  const shadeRef = useRef<HTMLDivElement | null>(null)
  const rafRef = useRef<number | null>(null)
  const draggingRef = useRef(false)
  const [showPageBar, setShowPageBar] = useState(false)
  const pageBarTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const revealPageBar = () => {
    setShowPageBar(true)
    if (pageBarTimerRef.current) clearTimeout(pageBarTimerRef.current)
    pageBarTimerRef.current = setTimeout(() => setShowPageBar(false), 1600)
  }
  const gestureRef = useRef<{
    id: number
    x: number
    y: number
    startRelY: number
    pointerType: string
    onInteractive: boolean
    startTime: number
    axis: 'none' | 'x' | 'y'
    topZone: boolean
    blockHoriz: boolean
    blockVert: boolean
  } | null>(null)
  const lastSwipeAtRef = useRef(0)

  const clearDragTransforms = (idx: number) => {
    draggingRef.current = false
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current)
      rafRef.current = null
    }
    if (trackRef.current) {
      if (trackRef.current.parentElement) trackRef.current.parentElement.scrollLeft = 0
      trackRef.current.style.transition = ''
      trackRef.current.style.transform = `translate3d(-${idx * 100}%, 0, 0)`
    }
    if (shadeRef.current) {
      shadeRef.current.style.transition = ''
      shadeRef.current.style.transform = device.controlCentre ? 'translate3d(0, 0, 0)' : 'translate3d(0, -102%, 0)'
    }
  }

  useEffect(() => {
    clearDragTransforms(compact ? compactIndex : activePageIndex)
    const el = document.activeElement
    if (el instanceof HTMLElement && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) {
      el.blur()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [device.controlCentre, compact, compactIndex, activePageIndex])

  useEffect(() => {
    if (!compact && !device.homeScreen && pages.length > 1) {
      revealPageBar()
    }
    return () => {
      if (pageBarTimerRef.current) clearTimeout(pageBarTimerRef.current)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activePageIndex])

  useEffect(() => {
    const onWinEnd = (ev: globalThis.PointerEvent) => {
      const g = gestureRef.current
      if (!g || g.id !== ev.pointerId) return
      gestureRef.current = null
      setShadeDragging(false)
      beginSwipeWindow(320)
      clearDragTransforms(compact ? compactIndex : activePageIndex)
    }
    window.addEventListener('pointerup', onWinEnd)
    window.addEventListener('pointercancel', onWinEnd)
    return () => {
      if (swipeTimerRef.current) clearTimeout(swipeTimerRef.current)
      window.removeEventListener('pointerup', onWinEnd)
      window.removeEventListener('pointercancel', onWinEnd)
    }
  }, [compact, compactIndex, activePageIndex])

  const onStagePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (device.controlCentre || document.querySelector('[data-tc-modal="true"]')) return
    if (gestureRef.current) {
      if (!e.isPrimary && Date.now() - gestureRef.current.startTime < 2500) return
      gestureRef.current = null
      clearDragTransforms(compact ? compactIndex : activePageIndex)
    }
    if (Date.now() - lastSwipeAtRef.current < 260) return
    const target = e.target as HTMLElement | null
    if (target?.closest('[role="slider"], input, textarea, select, iframe, [data-no-swipe]')) return
    const rect = boxRef.current?.getBoundingClientRect()
    const relY = rect ? e.clientY - rect.top : e.clientY
    const startRelY = relY / Math.max(0.25, viewport.scale)
    const topZone = startRelY <= 90
    const onInteractive = Boolean(target?.closest('button, a, [role="button"]'))
    const blockHoriz = Boolean(target?.closest('.overflow-x-auto'))
    const scrollYEl = target?.closest('.overflow-y-auto') as HTMLElement | null
    const canScrollY = Boolean(scrollYEl && scrollYEl.scrollHeight > scrollYEl.clientHeight + 2)
    const blockVert = Boolean(canScrollY && scrollYEl && scrollYEl.scrollTop > 2)
    draggingRef.current = true
    gestureRef.current = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      startRelY,
      pointerType: e.pointerType || 'mouse',
      onInteractive,
      startTime: Date.now(),
      axis: 'none',
      topZone,
      blockHoriz,
      blockVert,
    }
  }

  const onStagePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const g = gestureRef.current
    if (!g || g.id !== e.pointerId || device.controlCentre) return
    const dx = e.clientX - g.x
    const dy = e.clientY - g.y

    if (g.axis === 'none') {
      const dist = Math.hypot(dx, dy)
      const minMove = g.pointerType === 'mouse' ? (g.onInteractive ? 56 : 46) : 26
      if (dist < minMove) return
      const canHoriz = !g.blockHoriz && (compact || (!device.displayMode && pages.length > 1))
      const canVert = dy > 0 && (g.topZone || !g.blockVert)

      if (canVert && Math.abs(dy) >= Math.abs(dx) * 1.15) {
        g.axis = 'y'
        setShadeDragging(true)
      } else if (canHoriz && Math.abs(dx) >= Math.abs(dy) * 1.15) {
        g.axis = 'x'
        beginSwipeWindow()
        if (!compact && pages.length > 1) revealPageBar()
      } else if (dist >= minMove + 18) {
        if (canVert && Math.abs(dy) >= Math.abs(dx)) {
          g.axis = 'y'
          setShadeDragging(true)
        } else if (canHoriz && Math.abs(dx) > Math.abs(dy)) {
          g.axis = 'x'
          beginSwipeWindow()
          if (!compact && pages.length > 1) revealPageBar()
        }
        else {
          draggingRef.current = false
          gestureRef.current = null
          return
        }
      } else {
        return
      }

      try {
        stageRef.current?.setPointerCapture(e.pointerId)
      } catch {}
    }

    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current)
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null
      if (!draggingRef.current) return
      if (g.axis === 'y') {
        const scaledDy = Math.max(0, dy / Math.max(0.25, viewport.scale))
        const shadeY = g.topZone ? Math.max(0, g.startRelY + scaledDy) : scaledDy
        if (shadeRef.current) {
          shadeRef.current.style.transition = 'none'
          shadeRef.current.style.transform = `translate3d(0, calc(-100% + ${shadeY}px), 0)`
        }
      } else if (g.axis === 'x') {
        const rawX = dx / Math.max(0.25, viewport.scale)
        const idx = compact ? compactIndex : activePageIndex
        const maxIdx = compact ? compactSlideCount - 1 : pages.length - 1
        const atEdge = (idx <= 0 && rawX > 0) || (idx >= maxIdx && rawX < 0)
        const clampedX = atEdge ? rawX * 0.25 : rawX
        if (trackRef.current) {
          trackRef.current.style.transition = 'none'
          trackRef.current.style.transform = `translate3d(calc(-${idx * 100}% + ${clampedX}px), 0, 0)`
        }
      }
    })
  }

  const finishStageGesture = (e: PointerEvent<HTMLDivElement>, cancelled = false) => {
    const g = gestureRef.current
    if (!g || g.id !== e.pointerId) return
    gestureRef.current = null

    try {
      if (stageRef.current?.hasPointerCapture(e.pointerId)) {
        stageRef.current.releasePointerCapture(e.pointerId)
      }
    } catch {}

    const dx = e.clientX - g.x
    const dy = e.clientY - g.y
    const dt = Math.max(1, Date.now() - g.startTime)
    const vx = dx / dt
    const vy = dy / dt
    let nextIdx = compact ? compactIndex : activePageIndex

    if (!cancelled && g.axis === 'y') {
      lastSwipeAtRef.current = Date.now()
      setShadeDragging(false)
      const halfH = (boxRef.current?.clientHeight ?? viewport.h * viewport.scale) * 0.5
      if (dy >= halfH || (dy > 80 && vy > 0.52)) {
        clearDragTransforms(nextIdx)
        device.openControlCentre()
        return
      }
    } else if (!cancelled && g.axis === 'x') {
      lastSwipeAtRef.current = Date.now()
      beginSwipeWindow(320)
      const halfW = (boxRef.current?.clientWidth ?? viewport.w * viewport.scale) * 0.5
      const flickDist = Math.min(220, halfW * 0.45)
      if (Math.abs(dx) >= halfW || (Math.abs(dx) >= flickDist && Math.abs(vx) >= 0.75)) {
        if (compact) {
          nextIdx = dx < 0 ? Math.min(compactSlideCount - 1, compactIndex + 1) : Math.max(0, compactIndex - 1)
          clearDragTransforms(nextIdx)
          if (nextIdx !== compactIndex) {
            if (nextIdx === 0) device.set({ homeScreen: true })
            else device.set({ homeScreen: false, activeSlot: nextIdx - 1 })
          }
          return
        } else if (device.homeScreen && !device.displayMode) {
          clearDragTransforms(nextIdx)
          device.set({ homeScreen: false })
          return
        } else if (!device.homeScreen && !device.displayMode && pages.length > 1) {
          nextIdx = dx < 0 ? Math.min(pages.length - 1, activePageIndex + 1) : Math.max(0, activePageIndex - 1)
          clearDragTransforms(nextIdx)
          if (nextIdx !== activePageIndex) {
            device.switchPage(nextIdx)
          }
          return
        }
      }
    }

    setShadeDragging(false)
    if (g.axis === 'x') beginSwipeWindow(320)
    clearDragTransforms(nextIdx)
  }

  useEffect(() => {
    const nav = navigator as Navigator & { deviceMemory?: number }
    const isLite =
      window.location.hostname === 'appassets.androidplatform.net' ||
      window.matchMedia('(pointer: coarse)').matches ||
      (typeof nav.hardwareConcurrency === 'number' && nav.hardwareConcurrency <= 4) ||
      (typeof nav.deviceMemory === 'number' && nav.deviceMemory <= 4)
    document.documentElement.classList.toggle('tc-hybrid-lite', isLite)
  }, [])

  return (
    <div
      ref={outerRef}
      className="fixed inset-0 z-10 flex h-dvh w-full items-center justify-center overflow-hidden bg-[#06070b]"
    >
      <div
        ref={boxRef}
        className="tc-screen relative mx-auto overflow-hidden bg-[#06070b]"
        style={{
          width: viewport.w * viewport.scale,
          height: viewport.h * viewport.scale,
        }}
      >
        <div
          ref={stageRef}
          data-theme={device.themePack || 'tactile'}
          onPointerDownCapture={onStagePointerDown}
          onPointerMoveCapture={onStagePointerMove}
          onPointerUpCapture={(e) => finishStageGesture(e, false)}
          onPointerCancelCapture={(e) => finishStageGesture(e, true)}
          onClickCapture={(e) => {
            if (Date.now() - lastSwipeAtRef.current < 260) {
              e.stopPropagation()
              e.preventDefault()
            }
          }}
          className="@container absolute left-0 top-0 origin-top-left touch-none"
          style={{
            width: viewport.w,
            height: viewport.h,
            transform: `scale(${viewport.scale})`,
            backgroundColor: 'var(--tc-stage-bg, #06070b)',
            backgroundImage: 'var(--tc-stage-grad)',
          }}
        >
          <div
            id="tactile-main"
            className="absolute inset-0 flex flex-col px-4 py-3 will-change-[opacity,transform] transition-[opacity,transform] duration-300"
            style={{
              opacity: device.displayMode ? 0 : 1,
              visibility: device.displayMode ? 'hidden' : 'visible',
              transform: device.displayMode ? 'scale(0.97)' : 'scale(1)',
              pointerEvents: device.displayMode ? 'none' : 'auto',
            }}
          >
              {compact ? (
                <>
                  {!device.homeScreen && <WidgetsTopBar compact />}
                  <div className="min-h-0 flex-1 overflow-hidden">
                    <div
                      ref={trackRef}
                      className="flex size-full will-change-transform transition-transform duration-[260ms] ease-[cubic-bezier(0.22,1,0.36,1)]"
                      style={{ transform: `translate3d(-${compactIndex * 100}%, 0, 0)` }}
                    >
                      <div
                        className={`tc-noscroll size-full shrink-0 overflow-y-auto${compactIndex !== 0 ? ' tc-page-paused' : ''}`}
                        style={{ contain: 'layout paint style', contentVisibility: compactIndex <= 1 ? 'visible' : 'hidden' }}
                      >
                        <HomeWidget />
                      </div>
                      {layout.cols.map((_, i) => {
                        const slideIdx = i + 1
                        const widgetId = device.slots[i]
                        const def = widgetId ? WIDGETS[widgetId] : null
                        const Comp = def?.component
                        const isNear = Math.abs(slideIdx - compactIndex) <= 1
                        return (
                          <div
                            key={`mobile-slide-${i}-${widgetId ?? 'empty'}`}
                            className={`tc-noscroll size-full shrink-0 overflow-y-auto${compactIndex !== slideIdx ? ' tc-page-paused' : ''}`}
                            style={{ contain: 'layout paint style', contentVisibility: isNear ? 'visible' : 'hidden' }}
                          >
                            {Comp ? (
                              <Comp />
                            ) : (
                              <button
                                type="button"
                                aria-label={`Choose a widget for slot ${i + 1}`}
                                onClick={() => device.set({ activeSlot: i, controlCentreSection: 'widgets', controlCentre: true })}
                                className="flex size-full flex-col items-center justify-center gap-[12px] rounded-[24px] border border-dashed border-white/15 bg-white/[0.025] text-white/55"
                              >
                                <Plus className="size-[32px]" />
                                <span className="text-[15px] font-medium">Choose a widget</span>
                              </button>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  </div>
                  <nav aria-label="Device navigation" className="mt-[10px] flex h-[56px] shrink-0 gap-[6px] rounded-[18px] border border-white/[0.08] bg-[#101117]/95 p-[5px]">
                    <button
                      type="button"
                      aria-label="Home"
                      aria-pressed={device.homeScreen}
                      onClick={() => device.set({ homeScreen: true, displayMode: false })}
                      className={`flex min-w-0 flex-1 flex-col items-center justify-center gap-[3px] rounded-[15px] text-[10px] font-semibold transition-colors ${device.homeScreen ? 'bg-[#46d4bb] text-[#071c18]' : 'text-white/60'}`}
                    >
                      <House className="size-[17px]" />
                      <span>Home</span>
                    </button>
                    {layout.cols.map((_, i) => {
                      const widgetId = device.slots[i]
                      const def = widgetId ? WIDGETS[widgetId] : null
                      const Icon = def?.icon ?? Plus
                      const active = !device.homeScreen && device.activeSlot === i
                      return (
                        <button
                          key={`mobile-slot-${i}`}
                          type="button"
                          aria-label={def ? `Show ${def.name}` : `Choose a widget for slot ${i + 1}`}
                          aria-pressed={active}
                          onClick={() => {
                            if (!widgetId) {
                              device.set({ activeSlot: i, homeScreen: false, displayMode: false, controlCentreSection: 'widgets', controlCentre: true })
                              return
                            }
                            device.set({ activeSlot: i, homeScreen: false, displayMode: false })
                          }}
                          className={`flex min-w-0 flex-1 flex-col items-center justify-center gap-[3px] rounded-[15px] px-[2px] text-[10px] font-semibold transition-colors ${active ? 'bg-white/[0.12] text-[#46d4bb]' : 'text-white/55'}`}
                        >
                          <Icon className="size-[17px] shrink-0" />
                          <span className="max-w-full truncate">{def?.name ?? `Slot ${i + 1}`}</span>
                        </button>
                      )
                    })}
                    <button
                      type="button"
                      aria-label="Open Control Centre"
                      aria-pressed={device.controlCentre}
                      onClick={device.openControlCentre}
                      className={`flex min-w-0 flex-1 flex-col items-center justify-center gap-[3px] rounded-[15px] text-[10px] font-semibold transition-colors ${device.controlCentre ? 'bg-white/[0.12] text-[#46d4bb]' : 'text-white/55'}`}
                    >
                      <SlidersHorizontal className="size-[17px]" />
                      <span>Control</span>
                    </button>
                  </nav>
                </>
              ) : device.homeScreen ? (
                <div className="absolute inset-0 tc-widget-enter">
                  <HomeWidget />
                </div>
              ) : (
                <div className="relative flex size-full flex-col overflow-hidden">
                  <WidgetsTopBar />
                  <div className="relative min-h-0 flex-1 overflow-hidden">
                    <div
                      ref={trackRef}
                      className="flex size-full will-change-transform transition-transform duration-[260ms] ease-[cubic-bezier(0.22,1,0.36,1)]"
                      style={{ transform: `translate3d(-${activePageIndex * 100}%, 0, 0)` }}
                    >
                    {pages.map((pg, pageIdx) => {
                      const pgLayoutId = pageIdx === activePageIndex ? device.layout : pg.layout
                      const pgLayout = LAYOUTS.find((l) => l.id === pgLayoutId) ?? LAYOUTS[0]
                      const pgSlots = pageIdx === activePageIndex ? device.slots : pg.slots
                      const pgWeights = pageIdx === activePageIndex ? device.columnWeights : pg.columnWeights
                      const isActive = pageIdx === activePageIndex
                      const isNear = Math.abs(pageIdx - activePageIndex) <= 1
                      const shouldRender = isActive || (swiping && isNear)
                      return (
                        <div
                          key={pg.id}
                          className={`relative flex size-full shrink-0 flex-col${!isActive ? ' tc-page-paused' : ''}`}
                          style={{ contain: 'strict', contentVisibility: shouldRender ? 'visible' : 'hidden' }}
                        >
                          {!shouldRender ? null : BENTO_LAYOUTS.has(pgLayoutId) ? (
                            <div
                              className={
                                pgLayoutId === 'quad'
                                  ? 'grid min-h-0 flex-1 grid-cols-2 grid-rows-2 gap-[14px]'
                                  : pgLayoutId === 'top-bottom'
                                    ? 'grid min-h-0 flex-1 grid-cols-2 grid-rows-2 gap-[14px]'
                                    : 'grid min-h-0 flex-1 grid-cols-3 grid-rows-2 gap-[14px]'
                              }
                            >
                              {pgLayout.cols.map((_, i) => {
                                const widgetId = pgSlots[i]
                                const spanClass =
                                  pgLayoutId === 'left-stack'
                                    ? i === 0
                                      ? 'col-span-2 row-span-2'
                                      : 'col-span-1 row-span-1'
                                    : pgLayoutId === 'right-stack'
                                      ? i === 2
                                        ? 'col-start-2 col-span-2 row-start-1 row-span-2'
                                        : 'col-span-1 row-span-1'
                                      : pgLayoutId === 'top-bottom'
                                        ? i === 0
                                          ? 'col-span-2 row-span-1'
                                          : 'col-span-1 row-span-1'
                                        : ''
                                return (
                                  <div key={`${pg.id}-${i}-${widgetId ?? 'empty'}`} className={`tc-tile-contain min-h-0 min-w-0 ${spanClass}`}>
                                    {widgetId ? <SlotCell widgetId={widgetId} /> : (
                                      <button
                                        type="button"
                                        aria-label={`Add widget to slot ${i + 1}`}
                                        onClick={() => device.set({ activeSlot: i, controlCentreSection: 'widgets', controlCentre: true })}
                                        className="flex size-full flex-col items-center justify-center gap-[14px] rounded-[28px] border border-dashed border-white/15 bg-white/[0.025] text-white/40 transition-[border-color,background-color,color] duration-300 hover:border-[#46d4bb]/60 hover:bg-[#46d4bb]/[0.06] hover:text-[#46d4bb]"
                                      >
                                        <Plus className="size-[38px]" />
                                        <span className="text-[18px] font-medium">Add a widget</span>
                                      </button>
                                    )}
                                  </div>
                                )
                              })}
                            </div>
                          ) : (
                            <div className="flex min-h-0 flex-1 min-w-0 items-stretch gap-[16px]">
                              {pgLayout.cols.map((_, i) => {
                                const widgetId = pgSlots[i]
                                const weights = pgWeights.length === pgLayout.cols.length ? pgWeights : [...pgLayout.cols]
                                return (
                                  <Fragment key={`${pg.id}-${i}-${widgetId ?? 'empty'}`}>
                                    <div className="tc-tile-contain min-h-0 min-w-0" style={{ flex: `${weights[i]} 1 0%` }}>
                                      {widgetId ? <SlotCell widgetId={widgetId} /> : (
                                        <button
                                          type="button"
                                          aria-label={`Add widget to slot ${i + 1}`}
                                          onClick={() => {
                                            device.set({ activeSlot: i, controlCentreSection: 'widgets', controlCentre: true })
                                          }}
                                          className="flex size-full flex-col items-center justify-center gap-[14px] rounded-[28px] border border-dashed border-white/15 bg-white/[0.025] text-white/40 transition-[border-color,background-color,color] duration-300 hover:border-[#46d4bb]/60 hover:bg-[#46d4bb]/[0.06] hover:text-[#46d4bb] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#46d4bb]"
                                        >
                                          <Plus className="size-[38px]" />
                                          <span className="text-[18px] font-medium">Add a widget</span>
                                        </button>
                                      )}
                                    </div>
                                  </Fragment>
                                )
                              })}
                            </div>
                          )}
                        </div>
                      )
                    })}
                    </div>
                  </div>
                  {pages.length > 1 && (
                    <div
                      className={`pointer-events-none absolute bottom-[14px] left-1/2 z-20 -translate-x-1/2 transition-[opacity,transform] duration-300 ${
                        showPageBar ? 'translate-y-0 opacity-100' : 'translate-y-[8px] opacity-0'
                      }`}
                    >
                      <div
                        className={`${
                          showPageBar ? 'pointer-events-auto' : 'pointer-events-none'
                        } flex items-center gap-[4px] rounded-full border border-white/10 bg-[#0d0e13]/95 px-[8px] py-[4px] shadow-lg`}
                      >
                        {pages.map((pg, idx) => {
                          const active = activePageIndex === idx
                          return (
                            <button
                              key={pg.id}
                              type="button"
                              onClick={() => {
                                beginSwipeWindow(320)
                                revealPageBar()
                                device.switchPage(idx)
                              }}
                              className={`rounded-full px-[12px] py-[4px] text-[12px] font-semibold transition-colors ${
                                active ? 'bg-[#46d4bb] text-[#071c18]' : 'text-white/50 hover:text-white'
                              }`}
                            >
                              {pg.name}
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            <Wallpaper />

            {/* Night light warm filter — only mounted when enabled */}
            {device.nightLight && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-30 bg-[#ff9b3d]/[0.14] mix-blend-screen"
              />
            )}

            <ControlCentre shadeRef={shadeRef} shadeDragging={shadeDragging} />
        </div>
      </div>
    </div>
  )
}

function Wallpaper() {
  const { displayMode, wallpaper, toggleDisplayMode } = useDeviceShallow((s) => ({
    displayMode: s.displayMode,
    wallpaper: s.wallpaper,
    toggleDisplayMode: s.toggleDisplayMode,
  }))
  const [toastKey, setToastKey] = useState(0)
  const prev = useRef(displayMode)

  useEffect(() => {
    if (prev.current !== displayMode) {
      prev.current = displayMode
      setToastKey((k) => k + 1)
    }
  }, [displayMode])

  const src = wallpaper === 'aurora' ? '/assets/aurora-backdrop.webp' : '/assets/earth.jpg'
  const videoSrc = wallpaper === 'aurora' ? '/assets/aurora-loop.mp4' : '/assets/earth-loop.mp4'
  const videoRef = useRef<HTMLVideoElement | null>(null)

  useEffect(() => {
    const v = videoRef.current
    if (!v) return
    if (displayMode) {
      v.play().catch(() => {})
    } else {
      v.pause()
    }
  }, [displayMode, videoSrc])

  return (
    <>
      <div
        className="absolute inset-0 transition-opacity duration-700"
        style={{ opacity: displayMode ? 1 : 0, pointerEvents: displayMode ? 'auto' : 'none' }}
        onDoubleClick={toggleDisplayMode}
      >
        <video
          ref={videoRef}
          src={videoSrc}
          poster={src}
          loop
          muted
          playsInline
          preload="metadata"
          className="size-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-black/10 via-transparent to-black/30" />
      </div>
      {toastKey > 0 && (
        <div
          key={toastKey}
          className="pointer-events-none fixed left-1/2 top-1/2 z-30 flex -translate-x-1/2 -translate-y-1/2 items-center gap-3 rounded-full border border-white/15 bg-[#0c1426]/95 px-6 py-3 text-base font-semibold text-white/90 shadow-2xl"
          style={{ animation: 'tc-toast 2.6s ease forwards' }}
        >
          Display mode
          <span className="flex gap-1.5 text-xs font-medium text-white/50">
            {['Ctrl', 'Alt', 'D'].map((k) => (
              <kbd key={k} className="rounded-md bg-white/10 px-2 py-0.5 font-sans">
                {k}
              </kbd>
            ))}
          </span>
        </div>
      )}
    </>
  )
}
