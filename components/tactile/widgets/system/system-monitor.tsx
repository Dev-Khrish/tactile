'use client'

import { useEffect, useState } from 'react'
import { Activity, Cpu, HardDrive, MemoryStick, Monitor } from 'lucide-react'
import { getApiCandidates } from '@/lib/api'
import { Widget } from '../../ui'

type DiskInfo = {
  drive: string
  totalGb: number
  usedGb: number
  freeGb: number
  pct: number
}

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
  const w = 160
  const h = 42
  const coords = pts.map((v, i) => {
    const x = (i / Math.max(1, pts.length - 1)) * w
    const y = h - (Math.min(100, Math.max(0, v)) / 100) * (h - 6) - 3
    return `${x.toFixed(1)},${y.toFixed(1)}`
  })
  const line = `M ${coords.join(' L ')}`
  const area = `${line} L ${w},${h} L 0,${h} Z`
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-[40px] w-full overflow-visible" preserveAspectRatio="none">
      <path d={area} fill={color} fillOpacity={0.14} />
      <path d={line} fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export function SystemMonitorWidget() {
  const [stats, setStats] = useState<SystemPayload | null>(null)
  const [cpuHistory, setCpuHistory] = useState<number[]>([])
  const [ramHistory, setRamHistory] = useState<number[]>([])
  const [gpuHistory, setGpuHistory] = useState<number[]>([])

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
            setGpuHistory((prev) => [...prev.slice(-23), data.gpu?.pct ?? 0])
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
  const gpu = stats?.gpu
  const disks = stats?.disks || []

  return (
    <Widget className="flex flex-col overflow-hidden px-[18px] pb-[16px] pt-[16px]">
      {/* Header */}
      <div className="flex shrink-0 items-center justify-between gap-[10px]">
        <div className="flex min-w-0 items-center gap-[9px]">
          <div className="flex size-[34px] shrink-0 items-center justify-center rounded-full bg-white/[0.06] text-[#53a6ff]">
            <Activity className="size-[17px]" />
          </div>
          <div className="min-w-0">
            <div className="truncate text-[10px] font-bold uppercase tracking-[0.16em] text-white/40">
              {stats?.hostname || 'Host PC'} · {stats?.uptimeSec ? `Up ${formatUptime(stats.uptimeSec)}` : 'Live'}
            </div>
            <div className="text-[17px] font-bold leading-tight text-white">System Monitor</div>
          </div>
        </div>
        {stats?.cpuCores ? (
          <span className="shrink-0 rounded-full bg-white/[0.06] px-[10px] py-[4px] font-mono text-[11px] font-semibold text-white/65">
            {stats.cpuCores}T
          </span>
        ) : null}
      </div>

      {/* Responsive 4-Card Grid: 1 col on narrow, 2x2 on standard/quad/half, 4-col on ultra-wide */}
      <div className="tc-noscroll mt-[12px] grid min-h-0 flex-1 grid-cols-1 gap-[10px] overflow-y-auto @[460px]:grid-cols-2 @[460px]:grid-rows-2 @[1080px]:grid-cols-4 @[1080px]:grid-rows-1">
        {/* Card 1: CPU */}
        <div className="flex min-h-0 flex-col justify-between rounded-[16px] border border-white/[0.07] bg-white/[0.03] p-[13px] transition-colors duration-200 hover:border-white/[0.14]">
          <div className="flex items-center justify-between gap-[6px]">
            <span className="flex items-center gap-[6px] text-[12px] font-bold text-white/75">
              <Cpu className="size-[14px] text-[#53a6ff]" />
              CPU
            </span>
            <span className="font-mono text-[18px] font-bold tabular-nums text-white">{cpuPct}%</span>
          </div>
          <div className="my-auto py-[6px]">
            <Sparkline values={cpuHistory} color="#53a6ff" />
          </div>
          <div className="truncate text-[11px] text-white/45">
            {stats?.cpuModel || 'Processor'}
          </div>
        </div>

        {/* Card 2: RAM */}
        <div className="flex min-h-0 flex-col justify-between rounded-[16px] border border-white/[0.07] bg-white/[0.03] p-[13px] transition-colors duration-200 hover:border-white/[0.14]">
          <div className="flex items-center justify-between gap-[6px]">
            <span className="flex items-center gap-[6px] text-[12px] font-bold text-white/75">
              <MemoryStick className="size-[14px] text-[#46d4bb]" />
              Memory
            </span>
            <span className="font-mono text-[18px] font-bold tabular-nums text-white">{ramPct}%</span>
          </div>
          <div className="my-auto py-[6px]">
            <Sparkline values={ramHistory} color="#46d4bb" />
          </div>
          <div className="truncate font-mono text-[11px] tabular-nums text-white/50">
            {stats?.ramUsedGb ?? 0} / {stats?.ramTotalGb ?? 0} GB used
          </div>
        </div>

        {/* Card 3: GPU */}
        <div className="flex min-h-0 flex-col justify-between rounded-[16px] border border-white/[0.07] bg-white/[0.03] p-[13px] transition-colors duration-200 hover:border-white/[0.14]">
          <div className="flex items-center justify-between gap-[6px]">
            <span className="flex items-center gap-[6px] text-[12px] font-bold text-white/75">
              <Monitor className="size-[14px] text-[#f2b53a]" />
              GPU
            </span>
            <span className="font-mono text-[18px] font-bold tabular-nums text-[#f2b53a]">
              {gpu ? `${gpu.pct}%` : '—'}
            </span>
          </div>
          <div className="my-auto py-[6px]">
            {gpu ? (
              <Sparkline values={gpuHistory} color="#f2b53a" />
            ) : (
              <div className="text-[11px] text-white/35">Integrated Graphics</div>
            )}
          </div>
          <div className="flex items-center justify-between gap-[6px] font-mono text-[11px] tabular-nums text-white/50">
            <span className="truncate">{gpu ? gpu.name : 'No dGPU'}</span>
            {gpu && (
              <span className="shrink-0">
                {gpu.tempC}°C · {gpu.memUsedMb}/{gpu.memTotalMb}M
              </span>
            )}
          </div>
        </div>

        {/* Card 4: Disks */}
        <div className="flex min-h-0 flex-col justify-between rounded-[16px] border border-white/[0.07] bg-white/[0.03] p-[13px] transition-colors duration-200 hover:border-white/[0.14]">
          <div className="flex shrink-0 items-center justify-between gap-[6px]">
            <span className="flex items-center gap-[6px] text-[12px] font-bold text-white/75">
              <HardDrive className="size-[14px] text-[#37cfa5]" />
              Disks
            </span>
            <span className="font-mono text-[11px] font-semibold text-white/45">
              {disks.length} {disks.length === 1 ? 'drive' : 'drives'}
            </span>
          </div>

          <div className="tc-noscroll mt-[8px] flex min-h-0 flex-1 flex-col justify-center gap-[8px] overflow-y-auto">
            {disks.length === 0 ? (
              <div className="text-[11px] text-white/35">Reading drives…</div>
            ) : (
              disks.map((d) => (
                <div key={d.drive}>
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-mono font-bold text-white">{d.drive}</span>
                    <span className="font-mono tabular-nums text-white/55">
                      {d.usedGb}/{d.totalGb} GB · {d.pct}%
                    </span>
                  </div>
                  <div className="mt-[4px] h-[6px] overflow-hidden rounded-full bg-white/[0.08]">
                    <div
                      className="h-full rounded-full transition-[width] duration-500 ease-out"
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
    </Widget>
  )
}
