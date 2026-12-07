'use client'

import { useEffect, useState } from 'react'
import { Activity, Cpu, MemoryStick, Monitor } from 'lucide-react'
import { getApiCandidates } from '@/lib/api'
import { Widget } from '../../ui'
import { StoragePanel, type DiskInfo } from './storage'

type GpuInfo = {
  name: string
  pct: number
  tempC: number
  memUsedMb: number
  memTotalMb: number
}

type SystemPayload = {
  ok: boolean
  hostname?: string
  cpuPct?: number
  cpuCores?: number
  cpuModel?: string
  ramUsedGb?: number
  ramTotalGb?: number
  ramPct?: number
  disks?: DiskInfo[]
  gpu?: GpuInfo | null
  uptimeSec?: number
}

function formatUptime(sec: number): string {
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  return h > 0 ? `${h}h ${m}m` : `${m}m`
}

function Sparkline({ values, color }: { values: number[]; color: string }) {
  const pts = values.length > 1 ? values : [0, values[0] ?? 0]
  const w = 120
  const h = 24
  const coords = pts.map((v, i) => {
    const x = (i / Math.max(1, pts.length - 1)) * w
    const y = h - (Math.min(100, Math.max(0, v)) / 100) * (h - 4) - 2
    return `${x.toFixed(1)},${y.toFixed(1)}`
  })
  const line = `M ${coords.join(' L ')}`
  const area = `${line} L ${w},${h} L 0,${h} Z`
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-[24px] w-full overflow-visible" preserveAspectRatio="none">
      <path d={area} fill={color} fillOpacity={0.14} />
      <path d={line} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export function SystemMonitorWidget() {
  const [stats, setStats] = useState<SystemPayload | null>(null)
  const [cpuHistory, setCpuHistory] = useState<number[]>([])
  const [ramHistory, setRamHistory] = useState<number[]>([])

  useEffect(() => {
    let closed = false
    const poll = async () => {
      for (const base of getApiCandidates()) {
        try {
          const res = await fetch(`${base}/api/system`, { cache: 'no-store', signal: AbortSignal.timeout(3000) })
          if (!res.ok) continue
          const data = (await res.json()) as SystemPayload
          if (!closed && data?.ok) {
            setStats(data)
            setCpuHistory((prev) => [...prev.slice(-23), data.cpuPct ?? 0])
            setRamHistory((prev) => [...prev.slice(-23), data.ramPct ?? 0])
          }
          return
        } catch {}
      }
    }
    void poll()
    const id = setInterval(() => void poll(), 2000)
    return () => {
      closed = true
      clearInterval(id)
    }
  }, [])

  const cpuPct = stats?.cpuPct ?? 0
  const ramPct = stats?.ramPct ?? 0
  const disks = stats?.disks || []
  const gpu = stats?.gpu

  return (
    <Widget className="flex flex-col overflow-hidden px-[18px] pb-[14px] pt-[14px]">
      <div className="flex shrink-0 items-center justify-between gap-[10px]">
        <div className="flex min-w-0 items-center gap-[8px]">
          <div className="flex size-[32px] shrink-0 items-center justify-center rounded-full bg-white/[0.06] text-[#53a6ff]">
            <Activity className="size-[16px]" />
          </div>
          <div className="min-w-0">
            <div className="truncate text-[10px] font-bold uppercase tracking-[0.16em] text-white/40">
              {stats?.hostname || 'Host PC'} · {stats?.uptimeSec ? `Up ${formatUptime(stats.uptimeSec)}` : 'Live'}
              {stats?.cpuCores ? ` · ${stats.cpuCores}T` : ''}
            </div>
            <div className="text-[16px] font-bold leading-tight text-white">System Monitor</div>
          </div>
        </div>
      </div>

      {/* Compact Top Telemetry Row (auto-fits 2 or 3 columns on one row) */}
      <div className={`mt-[10px] grid shrink-0 gap-[8px] ${gpu ? 'grid-cols-3' : 'grid-cols-2'}`}>
        <div className="rounded-[13px] border border-white/[0.07] bg-white/[0.03] px-[10px] py-[8px]">
          <div className="flex items-center justify-between text-[11px] font-semibold text-white/60">
            <span className="flex items-center gap-[4px]">
              <Cpu className="size-[12px] text-[#53a6ff]" />
              CPU
            </span>
            <span className="font-mono text-[14px] font-bold tabular-nums text-white">{cpuPct}%</span>
          </div>
          <div className="mt-[4px]">
            <Sparkline values={cpuHistory} color="#53a6ff" />
          </div>
        </div>

        <div className="rounded-[13px] border border-white/[0.07] bg-white/[0.03] px-[10px] py-[8px]">
          <div className="flex items-center justify-between text-[11px] font-semibold text-white/60">
            <span className="flex items-center gap-[4px]">
              <MemoryStick className="size-[12px] text-[#46d4bb]" />
              RAM
            </span>
            <span className="font-mono text-[14px] font-bold tabular-nums text-white">{ramPct}%</span>
          </div>
          <div className="mt-[4px]">
            <Sparkline values={ramHistory} color="#46d4bb" />
          </div>
          <div className="mt-[2px] truncate font-mono text-[10px] tabular-nums text-white/45">
            {stats?.ramUsedGb ?? 0} / {stats?.ramTotalGb ?? 0} GB
          </div>
        </div>

        {gpu && (
          <div className="rounded-[13px] border border-white/[0.07] bg-white/[0.03] px-[10px] py-[8px]">
            <div className="flex items-center justify-between text-[11px] font-semibold text-white/60">
              <span className="flex items-center gap-[4px]">
                <Monitor className="size-[12px] text-[#f2b53a]" />
                GPU
              </span>
              <span className="font-mono text-[14px] font-bold tabular-nums text-[#f2b53a]">{gpu.pct}%</span>
            </div>
            <div className="mt-[8px] h-[5px] overflow-hidden rounded-full bg-white/[0.08]">
              <div
                className="h-full rounded-full bg-[#f2b53a] transition-all duration-300"
                style={{ width: `${gpu.pct}%` }}
              />
            </div>
            <div className="mt-[6px] flex items-center justify-between font-mono text-[10px] tabular-nums text-white/45">
              <span>{gpu.tempC}°C</span>
              <span className="truncate">{gpu.memUsedMb}M</span>
            </div>
          </div>
        )}
      </div>

      {/* Dynamic Storage Section filling remaining card height cleanly */}
      <div className="mt-[10px] flex min-h-0 flex-1 flex-col overflow-hidden rounded-[14px] border border-white/[0.07] bg-white/[0.02] p-[10px]">
        <StoragePanel disks={disks} />
      </div>
    </Widget>
  )
}
