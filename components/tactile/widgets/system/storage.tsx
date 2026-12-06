'use client'

import { useEffect, useRef, useState } from 'react'
import { HardDrive } from 'lucide-react'
import { getApiCandidates } from '@/lib/api'
import { cn } from '@/lib/utils'
import { Widget } from '../../ui'
import { STORAGE_RING_HTML, registerStorageElements } from './storage-engines'

type StorageView = 'tiles' | 'columns' | 'ring'

type DiskInfo = {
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

export function StorageWidget() {
  const [view, setView] = useState<StorageView>('tiles')
  const [disks, setDisks] = useState<DiskInfo[]>([])
  const [selectedDrive, setSelectedDrive] = useState<string>('')
  const hostRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    try {
      const saved = localStorage.getItem('tactile_storage_view') as StorageView | null
      if (saved === 'tiles' || saved === 'columns' || saved === 'ring') setView(saved)
    } catch {}
  }, [])

  const changeView = (next: StorageView) => {
    setView(next)
    try {
      localStorage.setItem('tactile_storage_view', next)
    } catch {}
  }

  useEffect(() => {
    let closed = false
    const load = async () => {
      for (const base of getApiCandidates()) {
        try {
          const res = await fetch(`${base}/api/system`, { cache: 'no-store', signal: AbortSignal.timeout(3500) })
          if (!res.ok) continue
          const data = await res.json()
          if (!closed && Array.isArray(data?.disks) && data.disks.length > 0) {
            setDisks(data.disks)
            setSelectedDrive((prev) => prev || data.disks[0].drive)
          }
          return
        } catch {}
      }
    }
    void load()
    const id = setInterval(() => void load(), 15000)
    return () => {
      closed = true
      clearInterval(id)
    }
  }, [])

  const activeDisk = disks.find((d) => d.drive === selectedDrive) || disks[0]

  useEffect(() => {
    if (view === 'ring') return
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
      cardDark: '#141417',
      outlineDark: 'rgba(255,255,255,0.08)',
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
    host.replaceChildren(el)
    return () => {
      host.replaceChildren()
    }
  }, [view, activeDisk?.drive, activeDisk?.totalGb, activeDisk?.usedGb])

  return (
    <Widget className="flex flex-col px-[18px] pb-[16px] pt-[16px]">
      <div className="flex flex-wrap items-center justify-between gap-[8px]">
        <div className="flex items-center gap-[8px]">
          <div className="flex size-[34px] shrink-0 items-center justify-center rounded-full bg-white/[0.06] text-[#37cfa5]">
            <HardDrive className="size-[17px]" />
          </div>
          <div>
            <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-white/40">
              {activeDisk ? `${activeDisk.drive} · ${activeDisk.freeGb} GB free` : 'Disk Breakdown'}
            </div>
            <div className="text-[16px] font-bold leading-tight text-white">Storage</div>
          </div>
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
                    'rounded-[7px] px-[7px] py-[4px] font-mono text-[11px] font-bold transition-colors',
                    d.drive === activeDisk?.drive ? 'bg-[#1f222d] text-white' : 'text-white/45 hover:text-white/80',
                  )}
                >
                  {d.drive}
                </button>
              ))}
            </div>
          )}

          {/* 3-Style Storage UI Switcher */}
          <div className="flex items-center rounded-[11px] bg-white/[0.045] p-[3px]">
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
                  'rounded-[8px] px-[10px] py-[4px] text-[11px] font-bold transition-colors',
                  view === opt.id ? 'bg-[#37cfa5] text-[#071c18]' : 'text-white/55 hover:text-white/90',
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="tc-noscroll mt-[12px] min-h-0 flex-1 overflow-y-auto">
        {view === 'ring' ? (
          <iframe
            title="Storage Ring"
            srcDoc={STORAGE_RING_HTML}
            className="h-full min-h-[340px] w-full rounded-[14px] border-0 bg-transparent"
          />
        ) : (
          <div ref={hostRef} className="w-full" />
        )}
      </div>
    </Widget>
  )
}
