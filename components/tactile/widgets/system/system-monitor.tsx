'use client'

import { useEffect, useState } from 'react'
import { ArrowDown, ArrowUp, Cpu, HardDrive, MemoryStick, Monitor } from 'lucide-react'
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
  cpuUserPct?: number
  cpuSysPct?: number
  cpuIdlePct?: number
  cpuCores?: number
  cpuModel?: string
  ramUsedGb?: number
  ramTotalGb?: number
  ramFreeGb?: number
  ramPct?: number
  disks?: DiskInfo[]
  gpu?: GpuInfo | null
  net?: { rxKbps: number; txKbps: number }
  uptimeSec?: number
}

type ProcessItem = {
  name: string
  memoryMb: number
  count: number
}

function formatRate(kbps: number): string {
  if (!Number.isFinite(kbps) || kbps <= 0) return '0 KB/s'
  if (kbps >= 1024) return `${(kbps / 1024).toFixed(1)} MB/s`
  return `${Math.round(kbps)} KB/s`
}

function EulSilhouette({ values }: { values: number[] }) {
  const pts = values.length > 1 ? values : [0, values[0] ?? 0]
  const w = 52
  const h = 15
  const coords = pts.map((v, i) => {
    const x = (i / Math.max(1, pts.length - 1)) * w
    const y = h - (Math.min(100, Math.max(0, v)) / 100) * (h - 2) - 1
    return `${x.toFixed(1)},${y.toFixed(1)}`
  })
  const area = `M 0,${h} L ${coords.join(' L ')} L ${w},${h} Z`
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-[15px] w-[52px] shrink-0 overflow-visible" aria-hidden="true">
      <line x1="0" y1={h - 0.5} x2={w} y2={h - 0.5} stroke="rgba(255,255,255,0.22)" strokeWidth="1" />
      <path d={area} fill="rgba(255,255,255,0.88)" />
    </svg>
  )
}

export function SystemMonitorWidget() {
  const [stats, setStats] = useState<SystemPayload | null>(null)
  const [procs, setProcs] = useState<ProcessItem[]>([])
  const [cpuHistory, setCpuHistory] = useState<number[]>([])
  const [gpuHistory, setGpuHistory] = useState<number[]>([])

  useEffect(() => {
    let closed = false
    const poll = async () => {
      for (const base of getApiCandidates()) {
        try {
          const [sysRes, procRes] = await Promise.all([
            fetch(`${base}/api/system`, { cache: 'no-store', signal: AbortSignal.timeout(3000) }),
            fetch(`${base}/api/processes`, { cache: 'no-store', signal: AbortSignal.timeout(3000) }),
          ])
          if (sysRes.ok) {
            const data = (await sysRes.json()) as SystemPayload
            if (!closed && data?.ok) {
              setStats(data)
              setCpuHistory((prev) => [...prev.slice(-19), data.cpuPct ?? 0])
              setGpuHistory((prev) => [...prev.slice(-19), data.gpu?.pct ?? 0])
            }
          }
          if (procRes.ok) {
            const pData = await procRes.json()
            if (!closed && Array.isArray(pData?.processes)) {
              setProcs((pData.processes as ProcessItem[]).slice(0, 5))
            }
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
  const ramUsed = stats?.ramUsedGb ?? 0
  const ramTotal = stats?.ramTotalGb ?? 0
  const ramFree = stats?.ramFreeGb ?? Math.max(0, Math.round((ramTotal - ramUsed) * 10) / 10)
  const gpu = stats?.gpu
  const disks = stats?.disks || []
  const rxKbps = stats?.net?.rxKbps ?? 0
  const txKbps = stats?.net?.txKbps ?? 0

  return (
    <Widget className="flex flex-col overflow-hidden bg-[#16171d] px-[14px] pb-[14px] pt-[14px]">
      <div className="tc-noscroll flex min-h-0 flex-1 flex-col gap-[8px] overflow-y-auto @[680px]:grid @[680px]:grid-cols-12 @[680px]:gap-[10px]">
        {/* Left Column (eul CPU + Memory) */}
        <div className="flex min-w-0 flex-col gap-[8px] @[680px]:col-span-7">
          {/* CPU Section */}
          <div className="rounded-[12px] border border-white/[0.08] bg-white/[0.04] px-[13px] py-[10px]">
            <div className="flex items-center justify-between gap-[8px]">
              <span className="flex items-center gap-[6px] text-[13px] font-semibold text-white/90">
                <Cpu className="size-[13px] text-white/55" />
                CPU
              </span>
              <div className="flex items-center gap-[8px]">
                <span className="font-mono text-[13px] font-semibold tabular-nums text-white">{cpuPct}%</span>
                <EulSilhouette values={cpuHistory} />
              </div>
            </div>

            <div className="mt-[9px] grid grid-cols-4 gap-[6px] border-t border-white/[0.06] pt-[8px]">
              <div>
                <div className="text-[10px] text-white/45">System</div>
                <div className="font-mono text-[12px] font-medium tabular-nums text-white">
                  {(stats?.cpuSysPct ?? 0).toFixed(1)}%
                </div>
              </div>
              <div>
                <div className="text-[10px] text-white/45">User</div>
                <div className="font-mono text-[12px] font-medium tabular-nums text-white">
                  {(stats?.cpuUserPct ?? 0).toFixed(1)}%
                </div>
              </div>
              <div>
                <div className="text-[10px] text-white/45">Idle</div>
                <div className="font-mono text-[12px] font-medium tabular-nums text-white">
                  {(stats?.cpuIdlePct ?? 100).toFixed(1)}%
                </div>
              </div>
              <div>
                <div className="text-[10px] text-white/45">Threads</div>
                <div className="font-mono text-[12px] font-medium tabular-nums text-white">
                  {stats?.cpuCores ?? '—'}
                </div>
              </div>
            </div>

            {/* Top Processes list (eul style) */}
            {procs.length > 0 && (
              <div className="mt-[8px] flex flex-col gap-[4px] border-t border-white/[0.06] pt-[7px]">
                {procs.map((p) => (
                  <div key={p.name} className="flex items-center justify-between gap-[8px] text-[11px]">
                    <span className="min-w-0 truncate text-white/75">{p.name}</span>
                    <span className="shrink-0 font-mono tabular-nums text-white/85">
                      {p.memoryMb >= 1024 ? `${(p.memoryMb / 1024).toFixed(1)} GB` : `${p.memoryMb} MB`}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Memory Section */}
          <div className="rounded-[12px] border border-white/[0.08] bg-white/[0.04] px-[13px] py-[10px]">
            <div className="flex flex-wrap items-center justify-between gap-[8px]">
              <span className="flex items-center gap-[6px] text-[13px] font-semibold text-white/90">
                <MemoryStick className="size-[13px] text-white/55" />
                Memory
              </span>
              <div className="flex items-center gap-[10px]">
                <div className="h-[4px] w-[72px] overflow-hidden rounded-full bg-white/15">
                  <div
                    className="h-full rounded-full bg-white/90 transition-[width] duration-300"
                    style={{ width: `${ramPct}%` }}
                  />
                </div>
                <div className="flex items-center gap-[8px] font-mono text-[11px] tabular-nums">
                  <span>
                    <span className="text-white/45">Usage </span>
                    <span className="font-semibold text-white">{ramUsed.toFixed(1)} GB</span>
                  </span>
                  <span>
                    <span className="text-white/45">Free </span>
                    <span className="font-semibold text-white">{ramFree.toFixed(1)} GB</span>
                  </span>
                </div>
              </div>
            </div>

            <div className="mt-[8px] grid grid-cols-3 gap-[6px] border-t border-white/[0.06] pt-[7px]">
              <div>
                <div className="text-[10px] text-white/45">Used</div>
                <div className="font-mono text-[12px] font-medium tabular-nums text-white">{ramPct}%</div>
              </div>
              <div>
                <div className="text-[10px] text-white/45">Total</div>
                <div className="font-mono text-[12px] font-medium tabular-nums text-white">{ramTotal.toFixed(1)} GB</div>
              </div>
              <div>
                <div className="text-[10px] text-white/45">Free</div>
                <div className="font-mono text-[12px] font-medium tabular-nums text-white">{ramFree.toFixed(1)} GB</div>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column (eul Network + Disk + GPU) */}
        <div className="flex min-w-0 flex-col gap-[8px] @[680px]:col-span-5">
          {/* Network Section */}
          <div className="rounded-[12px] border border-white/[0.08] bg-white/[0.04] px-[13px] py-[10px]">
            <div className="flex items-center justify-between gap-[8px]">
              <span className="text-[13px] font-semibold text-white/90">Network</span>
              <div className="flex items-center gap-[12px] font-mono tabular-nums">
                <div>
                  <div className="flex items-center gap-[2px] text-[10px] text-white/45">
                    <ArrowUp className="size-[9px]" /> Out
                  </div>
                  <div className="text-[12px] font-semibold text-white">{formatRate(txKbps)}</div>
                </div>
                <div>
                  <div className="flex items-center gap-[2px] text-[10px] text-white/45">
                    <ArrowDown className="size-[9px]" /> In
                  </div>
                  <div className="text-[12px] font-semibold text-white">{formatRate(rxKbps)}</div>
                </div>
              </div>
            </div>
          </div>

          {/* Disk Section */}
          <div className="rounded-[12px] border border-white/[0.08] bg-white/[0.04] px-[13px] py-[10px]">
            <div className="flex items-center gap-[6px] text-[13px] font-semibold text-white/90">
              <HardDrive className="size-[13px] text-white/55" />
              Disk
            </div>
            <div className="mt-[8px] flex flex-col gap-[7px]">
              {disks.length === 0 ? (
                <div className="text-[11px] text-white/40">Reading drives…</div>
              ) : (
                disks.map((d) => (
                  <div key={d.drive} className="flex flex-col gap-[4px]">
                    <div className="flex items-center justify-between gap-[8px] text-[12px]">
                      <span className="font-medium text-white/80">{d.drive}</span>
                      <div className="flex items-center gap-[8px] font-mono text-[11px] tabular-nums">
                        <span>
                          <span className="text-white/45">U </span>
                          <span className="text-white">{Math.round(d.usedGb)} GB</span>
                        </span>
                        <span>
                          <span className="text-white/45">F </span>
                          <span className="text-white">{Math.round(d.freeGb)} GB</span>
                        </span>
                      </div>
                    </div>
                    <div className="h-[3px] w-full overflow-hidden rounded-full bg-white/15">
                      <div
                        className="h-full rounded-full bg-white/85 transition-[width] duration-400"
                        style={{ width: `${d.pct}%` }}
                      />
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* GPU Section */}
          <div className="rounded-[12px] border border-white/[0.08] bg-white/[0.04] px-[13px] py-[10px]">
            <div className="flex items-center justify-between gap-[8px]">
              <span className="flex items-center gap-[6px] text-[13px] font-semibold text-white/90">
                <Monitor className="size-[13px] text-white/55" />
                GPU
              </span>
              <div className="flex items-center gap-[8px]">
                {gpu && (
                  <span className="font-mono text-[11px] tabular-nums text-white/60">{gpu.tempC}°C</span>
                )}
                <EulSilhouette values={gpuHistory} />
              </div>
            </div>
            <div className="mt-[7px] flex items-center justify-between gap-[8px] text-[12px]">
              <span className="min-w-0 truncate text-white/75">{gpu ? gpu.name : 'Integrated Graphics'}</span>
              <span className="shrink-0 font-mono font-semibold tabular-nums text-white">
                {gpu ? `${gpu.pct}%` : '—'}
              </span>
            </div>
            {gpu && (
              <div className="mt-[3px] font-mono text-[10px] tabular-nums text-white/45">
                VRAM {gpu.memUsedMb} / {gpu.memTotalMb} MB
              </div>
            )}
          </div>
        </div>
      </div>
    </Widget>
  )
}
