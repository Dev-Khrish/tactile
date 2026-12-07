'use client'

import { useEffect, useState } from 'react'
import { Activity, Cpu, HardDrive, MemoryStick, Monitor } from 'lucide-react'
import { getApiCandidates } from '@/lib/api'
import { cn } from '@/lib/utils'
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
  diskPct?: number
  diskFreeGb?: number
  diskTotalGb?: number
  diskUsedGb?: number
  disks?: DiskInfo[]
  gpu?: GpuInfo | null
  uptimeHours?: number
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
  const h = 32
  const coords = pts.map((v, i) => {
    const x = (i / Math.max(1, pts.length - 1)) * w
    const y = h - (Math.min(100, Math.max(0, v)) / 100) * (h - 4) - 2
    return `${x.toFixed(1)},${y.toFixed(1)}`
  })
  const line = `M ${coords.join(' L ')}`
  const area = `${line} L ${w},${h} L 0,${h} Z`
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-[32px] w-full overflow-visible" preserveAspectRatio="none">
      <path d={area} fill={color} fillOpacity={0.14} />
      <path d={line} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export function SystemMonitorWidget() {
  const [tab, setTab] = useState<'overview' | 'storage'>('overview')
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
    <Widget className="flex flex-col px-[20px] pb-[18px] pt-[18px]">
      <div className="flex flex-wrap items-center justify-between gap-[10px]">
        <div className="flex items-center gap-[8px]">
          <div className="flex size-[36px] shrink-0 items-center justify-center rounded-full bg-white/[0.06] text-[#53a6ff]">
            <Activity className="size-[18px]" />
          </div>
          <div className="min-w-0">
            <div className="truncate text-[10px] font-bold uppercase tracking-[0.16em] text-white/40">
              {stats?.hostname || 'Host PC'} · {stats?.uptimeSec ? `Up ${formatUptime(stats.uptimeSec)}` : 'Live'}
              {stats?.cpuCores ? ` · ${stats.cpuCores}T` : ''}
            </div>
            <div className="text-[17px] font-bold leading-tight text-white">System Monitor</div>
          </div>
        </div>

        {/* Overview | Storage Tab Switcher */}
        <div className="flex items-center rounded-[12px] bg-white/[0.045] p-[3px]">
          <button
            type="button"
            onClick={() => setTab('overview')}
            className={cn(
              'rounded-[9px] px-[11px] py-[5px] text-[12px] font-bold transition-colors',
              tab === 'overview' ? 'bg-[#53a6ff] text-[#071320]' : 'text-white/55 hover:text-white/90',
            )}
          >
            Overview
          </button>
          <button
            type="button"
            onClick={() => setTab('storage')}
            className={cn(
              'rounded-[9px] px-[11px] py-[5px] text-[12px] font-bold transition-colors',
              tab === 'storage' ? 'bg-[#37cfa5] text-[#071c18]' : 'text-white/55 hover:text-white/90',
            )}
          >
            Storage
          </button>
        </div>
      </div>

      {tab === 'storage' ? (
        <div className="mt-[12px] flex min-h-0 flex-1 flex-col">
          <StoragePanel disks={disks} />
        </div>
      ) : (
        <div className="tc-noscroll mt-[12px] flex min-h-0 flex-1 flex-col gap-[10px] overflow-y-auto">
          {/* CPU + RAM Grid */}
          <div className="grid grid-cols-2 gap-[10px]">
            <div className="rounded-[15px] border border-white/[0.07] bg-white/[0.03] p-[12px]">
              <div className="flex items-center justify-between text-[11px] font-semibold text-white/55">
                <span className="flex items-center gap-[5px]">
                  <Cpu className="size-[13px] text-[#53a6ff]" />
                  CPU
                </span>
                <span className="font-mono text-[15px] font-bold tabular-nums text-white">{cpuPct}%</span>
              </div>
              <div className="mt-[8px]">
                <Sparkline values={cpuHistory} color="#53a6ff" />
              </div>
              {stats?.cpuModel && (
                <div className="mt-[4px] truncate text-[10px] text-white/40">{stats.cpuModel}</div>
              )}
            </div>

            <div className="rounded-[15px] border border-white/[0.07] bg-white/[0.03] p-[12px]">
              <div className="flex items-center justify-between text-[11px] font-semibold text-white/55">
                <span className="flex items-center gap-[5px]">
                  <MemoryStick className="size-[13px] text-[#46d4bb]" />
                  Memory
                </span>
                <span className="font-mono text-[15px] font-bold tabular-nums text-white">{ramPct}%</span>
              </div>
              <div className="mt-[8px]">
                <Sparkline values={ramHistory} color="#46d4bb" />
              </div>
              <div className="mt-[4px] truncate font-mono text-[10px] tabular-nums text-white/45">
                {stats?.ramUsedGb ?? 0} / {stats?.ramTotalGb ?? 0} GB
              </div>
            </div>
          </div>

          {/* GPU Card (if NVIDIA GPU detected) */}
          {gpu && (
            <div className="rounded-[15px] border border-white/[0.07] bg-white/[0.03] p-[12px]">
              <div className="flex items-center justify-between gap-[8px]">
                <span className="flex min-w-0 items-center gap-[6px] text-[12px] font-bold text-white">
                  <Monitor className="size-[14px] shrink-0 text-[#f2b53a]" />
                  <span className="truncate">{gpu.name}</span>
                </span>
                <div className="flex shrink-0 items-center gap-[8px] font-mono text-[12px] font-bold tabular-nums">
                  <span className="text-[#f2b53a]">{gpu.pct}%</span>
                  <span className="text-white/55">{gpu.tempC}°C</span>
                </div>
              </div>
              <div className="mt-[8px] h-[5px] overflow-hidden rounded-full bg-white/[0.08]">
                <div
                  className="h-full rounded-full bg-[#f2b53a] transition-all duration-300"
                  style={{ width: `${gpu.pct}%` }}
                />
              </div>
              <div className="mt-[5px] font-mono text-[10px] tabular-nums text-white/45">
                VRAM {gpu.memUsedMb} / {gpu.memTotalMb} MB
              </div>
            </div>
          )}

          {/* Fixed Disks */}
          <div className="rounded-[15px] border border-white/[0.07] bg-white/[0.03] p-[12px]">
            <div className="mb-[8px] flex items-center gap-[6px] text-[11px] font-bold uppercase tracking-[0.12em] text-white/45">
              <HardDrive className="size-[12px] text-[#37cfa5]" />
              Drives
            </div>
            <div className="flex flex-col gap-[8px]">
              {disks.length === 0 ? (
                <div className="text-[12px] text-white/40">Reading drives…</div>
              ) : (
                disks.map((d) => (
                  <div key={d.drive}>
                    <div className="flex items-center justify-between text-[12px]">
                      <span className="font-mono font-bold text-white">{d.drive}</span>
                      <span className="font-mono text-[11px] tabular-nums text-white/60">
                        {d.usedGb} / {d.totalGb} GB ({d.pct}%)
                      </span>
                    </div>
                    <div className="mt-[4px] h-[5px] overflow-hidden rounded-full bg-white/[0.08]">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${d.pct}%`,
                          background: d.pct > 85 ? '#f0504f' : d.pct > 70 ? '#f2b53a' : '#37cfa5',
                        }}
                      />
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </Widget>
  )
}
