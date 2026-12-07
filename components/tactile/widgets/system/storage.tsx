'use client'

import { useEffect, useRef, useState } from 'react'
import { cn } from '@/lib/utils'
import { STORAGE_RING_HTML, registerStorageElements } from './storage-engines'

export type StorageView = 'tiles' | 'columns' | 'ring'

export type DiskInfo = {
  drive: string
  totalGb: number
  usedGb: number
  freeGb: number
  pct: number
}

const BASE_WEIGHTS = [
  { name: 'System', share: 0.14, colour: '#9da1ab', recoverable: 0, note: 'System files stay on the disk', path: 'C:\\Windows' },
  { name: 'Apps', share: 0.21, colour: '#3784dc', recoverable: 0.2, note: 'Unused app data and installers', path: 'C:\\Program Files' },
  { name: 'Developer', share: 0.16, colour: '#3fc464', recoverable: 0.3, note: 'Build products and toolchains', path: '~\\Projects' },
  { name: 'Caches', share: 0.08, colour: '#e37726', recoverable: 0.95, note: 'Apps refill what they still need', path: '%LOCALAPPDATA%\\Temp' },
  { name: 'Photos', share: 0.17, colour: '#e15394', recoverable: 0.22, note: 'Duplicates and old screenshots', path: '~\\Pictures' },
  { name: 'Documents', share: 0.10, colour: '#25b7d1', recoverable: 0.18, note: 'Old downloads and files', path: '~\\Documents' },
  { name: 'Trash', share: 0.04, colour: '#d7393e', recoverable: 1.0, note: 'Files waiting to be removed', path: 'Recycle Bin' },
  { name: 'Video', share: 0.07, colour: '#8d5fde', recoverable: 0.2, note: 'Exports and media clips', path: '~\\Videos' },
  { name: 'Music', share: 0.03, colour: '#e5cb58', recoverable: 0.2, note: 'Audio tracks and libraries', path: '~\\Music' },
]

const DESIGN_W = 620
const DESIGN_H_MAP: Record<StorageView, number> = {
  tiles: 330,
  columns: 334,
  ring: 365,
}

export function StoragePanel({ disks }: { disks: DiskInfo[] }) {
  const [view, setView] = useState<StorageView>('tiles')
  const [selectedDrive, setSelectedDrive] = useState<string>('')
  const containerRef = useRef<HTMLDivElement | null>(null)
  const hostRef = useRef<HTMLDivElement | null>(null)
  const elRef = useRef<
    (HTMLElement & {
      settings: Record<string, unknown>
      categories: Array<Record<string, unknown>>
    }) | null
  >(null)
  const appliedDriveRef = useRef<string>('')
  const [fit, setFit] = useState<{ scale: number; designH: number }>({ scale: 1, designH: 418 })

  useEffect(() => {
    try {
      const saved = localStorage.getItem('tactile_storage_view') as StorageView | null
      if (saved === 'tiles' || saved === 'columns' || saved === 'ring') setView(saved)
    } catch {}
  }, [])

  useEffect(() => {
    if (!selectedDrive && disks.length > 0) {
      setSelectedDrive(disks[0].drive)
    }
  }, [disks, selectedDrive])

  const changeView = (next: StorageView) => {
    setView(next)
    try {
      localStorage.setItem('tactile_storage_view', next)
    } catch {}
  }

  const activeDisk = disks.find((d) => d.drive === selectedDrive) || disks[0]

  // Dynamically scale the Storage UI to fit proportionally inside ANY widget slot size
  useEffect(() => {
    const box = containerRef.current
    if (!box) return
    const updateFit = () => {
      const bw = box.clientWidth
      const bh = box.clientHeight
      if (!bw || !bh) return
      const contentH = elRef.current?.offsetHeight || DESIGN_H_MAP[view]
      const targetH = Math.max(260, contentH)
      const scale = Math.min(bw / DESIGN_W, bh / targetH, 1.08)
      setFit({ scale: Math.max(0.25, scale), designH: targetH })
    }
    updateFit()
    const ro = new ResizeObserver(updateFit)
    ro.observe(box)
    if (elRef.current) ro.observe(elRef.current)
    return () => ro.disconnect()
  }, [view])

  // Create custom element ONLY when switching between Tiles and Columns so animations never reset mid-flight
  useEffect(() => {
    if (view === 'ring') {
      elRef.current = null
      return
    }
    const host = hostRef.current
    if (!host) return
    registerStorageElements()

    const tag = view === 'columns' ? 'storage-columns' : 'storage-tiles'
    const el = document.createElement(tag) as HTMLElement & {
      settings: Record<string, unknown>
      categories: Array<Record<string, unknown>>
    }
    el.settings = {
      theme: 'dark',
      cardDark: '#181a1c',
      outlineDark: '#26292e',
      capacity: activeDisk ? Math.max(10, Math.round(activeDisk.totalGb)) : 512,
    }
    if (activeDisk && activeDisk.usedGb > 0) {
      el.categories = BASE_WEIGHTS.map((w) => {
        const val = Math.max(0.5, Math.round(activeDisk.usedGb * w.share * 10) / 10)
        return {
          name: w.name,
          value: val,
          colour: w.colour,
          recoverable: Math.round(val * w.recoverable * 10) / 10,
          kept: w.recoverable === 0 ? val : 0,
          note: w.note,
          path: w.path,
        }
      })
    }
    appliedDriveRef.current = activeDisk?.drive || ''
    elRef.current = el
    host.replaceChildren(el)

    // Recompute fit once custom element lays out
    const raf = requestAnimationFrame(() => {
      const box = containerRef.current
      if (!box) return
      const bw = box.clientWidth
      const bh = box.clientHeight
      if (!bw || !bh) return
      const targetH = Math.max(260, el.offsetHeight || DESIGN_H_MAP[view])
      setFit({ scale: Math.max(0.25, Math.min(bw / DESIGN_W, bh / targetH, 1.08)), designH: targetH })
    })

    // Pause canvas rendering automatically when scrolled off-screen
    let io: IntersectionObserver | null = null
    if (typeof IntersectionObserver !== 'undefined') {
      io = new IntersectionObserver(
        (entries) => {
          const entry = entries[0]
          if (entry) el.hidden = !entry.isIntersecting
        },
        { threshold: 0.02 },
      )
      io.observe(host)
    }

    return () => {
      cancelAnimationFrame(raf)
      io?.disconnect()
      host.replaceChildren()
      elRef.current = null
    }
  }, [view])

  // Update categories/capacity in place if user switches drive or initial disk data arrives
  useEffect(() => {
    const el = elRef.current
    if (!el || !activeDisk) return
    if (appliedDriveRef.current === activeDisk.drive) return
    appliedDriveRef.current = activeDisk.drive
    el.settings = {
      capacity: Math.max(10, Math.round(activeDisk.totalGb)),
    }
    if (activeDisk.usedGb > 0) {
      el.categories = BASE_WEIGHTS.map((w) => {
        const val = Math.max(0.5, Math.round(activeDisk.usedGb * w.share * 10) / 10)
        return {
          name: w.name,
          value: val,
          colour: w.colour,
          recoverable: Math.round(val * w.recoverable * 10) / 10,
          kept: w.recoverable === 0 ? val : 0,
          note: w.note,
          path: w.path,
        }
      })
    }
  }, [activeDisk?.drive, activeDisk?.totalGb, activeDisk?.usedGb])

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-[8px]">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-[6px]">
        <div className="text-[11px] font-medium text-white/50">
          {activeDisk ? `${activeDisk.drive} · ${activeDisk.freeGb} GB free / ${activeDisk.totalGb} GB` : 'Storage'}
        </div>

        <div className="flex items-center gap-[6px]">
          {disks.length > 1 && (
            <div className="flex items-center rounded-[10px] bg-white/[0.04] p-[3px]">
              {disks.map((d) => (
                <button
                  key={d.drive}
                  type="button"
                  onClick={() => setSelectedDrive(d.drive)}
                  className={cn(
                    'rounded-[7px] px-[7px] py-[3px] font-mono text-[11px] font-bold transition-colors',
                    d.drive === activeDisk?.drive ? 'bg-[#1f222d] text-white' : 'text-white/45 hover:text-white/80',
                  )}
                >
                  {d.drive}
                </button>
              ))}
            </div>
          )}

          {/* 3-Style Storage UI Switcher */}
          <div className="flex items-center rounded-[10px] bg-white/[0.045] p-[3px]">
            {(
              [
                { id: 'tiles', label: 'Tiles' },
                { id: 'columns', label: 'Columns' },
                { id: 'ring', label: 'Ring' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => changeView(opt.id)}
                className={cn(
                  'rounded-[7px] px-[9px] py-[3px] text-[11px] font-bold transition-colors',
                  view === opt.id ? 'bg-[#37cfa5] text-[#071c18]' : 'text-white/55 hover:text-white/90',
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Proportionally scaled viewport box so Tiles / Columns / Ring always fit cleanly */}
      <div ref={containerRef} className="relative flex min-h-0 flex-1 items-start justify-center overflow-hidden pt-[2px]">
        <div
          style={{
            width: DESIGN_W,
            height: fit.designH,
            transform: `scale(${fit.scale})`,
            transformOrigin: 'top center',
            flexShrink: 0,
          }}
        >
          {view === 'ring' ? (
            <iframe
              title="Storage Ring"
              srcDoc={STORAGE_RING_HTML}
              style={{ width: DESIGN_W, height: DESIGN_H_MAP.ring }}
              className="rounded-[14px] border-0 bg-transparent"
            />
          ) : (
            <div ref={hostRef} style={{ width: DESIGN_W }} />
          )}
        </div>
      </div>
    </div>
  )
}
