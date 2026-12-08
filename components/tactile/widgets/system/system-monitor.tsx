'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, Cpu, HardDrive, MemoryStick, Monitor, Wifi } from 'lucide-react'
import { getApiCandidates } from '@/lib/api'
import { cn } from '@/lib/utils'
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

function useAnimatedValue(target: number, decimals = 0): string {
  const [display, setDisplay] = useState(target)
  const currentRef = useRef(target)

  useEffect(() => {
    let raf = 0
    const start = currentRef.current
    const diff = target - start
    if (Math.abs(diff) < 0.05) {
      currentRef.current = target
      setDisplay(target)
      return
    }
    const t0 = performance.now()
    const duration = 520
    const step = (now: number) => {
      const p = Math.min(1, (now - t0) / duration)
      const ease = 1 - Math.pow(1 - p, 3)
      const next = start + diff * ease
      currentRef.current = next
      setDisplay(next)
      if (p < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [target])

  return decimals > 0 ? display.toFixed(decimals) : String(Math.round(display))
}

function formatRate(kbps: number): string {
  if (!Number.isFinite(kbps) || kbps <= 0) return '0 KB/s'
  if (kbps >= 1024) return `${(kbps / 1024).toFixed(1)} MB/s`
  return `${Math.round(kbps)} KB/s`
}

function loadColor(pct: number, baseColor: string): string {
  if (pct >= 85) return '#fb7185'
  if (pct >= 65) return '#fbbf24'
  return baseColor
}

function tempColor(c: number): string {
  if (c >= 78) return '#fb7185'
  if (c >= 62) return '#fbbf24'
  return '#34d399'
}

function EulGlowGraph({ values, color, idSuffix }: { values: number[]; color: string; idSuffix: string }) {
  const uid = useId().replace(/:/g, '')
  const gradId = `eul-grad-${idSuffix}-${uid}`
  const pts = values.length > 1 ? values : [0, values[0] ?? 0]
  const w = 96
  const h = 28
  const coords = pts.map((v, i) => {
    const x = (i / Math.max(1, pts.length - 1)) * w
    const y = h - (Math.min(100, Math.max(0, v)) / 100) * (h - 6) - 3
    return { x, y }
  })
  const line = `M ${coords.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' L ')}`
  const area = `${line} L ${w},${h} L 0,${h} Z`
  const last = coords[coords.length - 1] || { x: w, y: h - 3 }

  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      className="h-[clamp(20px,2.8cqw,32px)] w-[clamp(68px,8.5cqw,116px)] shrink-0 overflow-visible"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.45" />
          <stop offset="100%" stopColor={color} stopOpacity="0.02" />
        </linearGradient>
      </defs>
      <line x1="0" y1={h - 0.5} x2={w} y2={h - 0.5} stroke="rgba(255,255,255,0.12)" strokeWidth="1" />
      <path d={area} fill={`url(#${gradId})`} />
      <path
        d={line}
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        style={{ filter: `drop-shadow(0 0 6px ${color}66)` }}
      />
      <circle cx={last.x} cy={last.y} r="5.5" fill={color} fillOpacity="0.22" className="animate-pulse" />
      <circle cx={last.x} cy={last.y} r="2.6" fill="#ffffff" stroke={color} strokeWidth="1.5" />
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

  const animCpu = useAnimatedValue(cpuPct)
  const animSys = useAnimatedValue(stats?.cpuSysPct ?? 0, 1)
  const animUsr = useAnimatedValue(stats?.cpuUserPct ?? 0, 1)
  const animIdle = useAnimatedValue(stats?.cpuIdlePct ?? 100, 1)
  const animRamPct = useAnimatedValue(ramPct)
  const animGpuPct = useAnimatedValue(gpu?.pct ?? 0)

  const cpuTint = loadColor(cpuPct, '#38bdf8')
  const ramTint = loadColor(ramPct, '#34d399')
  const gpuTint = loadColor(gpu?.pct ?? 0, '#fb923c')
  const maxProcMem = Math.max(1, procs[0]?.memoryMb || 1)
  const gpuVramPct = gpu && gpu.memTotalMb > 0 ? Math.round((gpu.memUsedMb / gpu.memTotalMb) * 100) : 0

  return (
    <Widget className="flex flex-col overflow-hidden bg-[#12131a] p-[clamp(10px,1.5cqw,18px)]">
      <div className="tc-noscroll flex min-h-0 flex-1 flex-col gap-[clamp(8px,1cqw,14px)] overflow-y-auto @[680px]:grid @[680px]:grid-cols-12">
        {/* Left Column (CPU + Memory) */}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-[clamp(8px,1cqw,14px)] @[680px]:col-span-7">
          {/* CPU Section */}
          <div
            className="relative flex min-h-0 flex-[1.45] flex-col justify-between overflow-hidden rounded-[16px] border border-[#38bdf8]/20 bg-[#171b26] p-[clamp(12px,1.4cqw,20px)] transition-colors duration-300 hover:border-[#38bdf8]/40"
            style={{ backgroundImage: 'radial-gradient(circle at 92% 10%, rgba(56,189,248,0.14), transparent 52%)' }}
          >
            <div className="flex items-center justify-between gap-[10px]">
              <span className="flex items-center gap-[8px] text-[clamp(13px,1.35cqw,18px)] font-semibold text-white">
                <span className="flex size-[clamp(22px,2.2cqw,28px)] items-center justify-center rounded-[8px] bg-[#38bdf8]/15 text-[#38bdf8]">
                  <Cpu className="size-[clamp(13px,1.3cqw,16px)]" />
                </span>
                CPU
                <span className="size-[6px] animate-pulse rounded-full bg-[#38bdf8]" />
              </span>
              <div className="flex items-center gap-[12px]">
                <span
                  className="font-mono text-[clamp(17px,2.1cqw,28px)] font-bold tabular-nums transition-colors duration-300"
                  style={{ color: cpuTint }}
                >
                  {animCpu}%
                </span>
                <EulGlowGraph values={cpuHistory} color={cpuTint} idSuffix="cpu" />
              </div>
            </div>

            <div className="mt-[8px] grid grid-cols-4 gap-[8px] border-t border-white/[0.08] pt-[8px]">
              <div>
                <div className="text-[clamp(10px,0.95cqw,12px)] text-[#38bdf8]/75">System</div>
                <div className="font-mono text-[clamp(12px,1.25cqw,16px)] font-semibold tabular-nums text-white">
                  {animSys}%
                </div>
              </div>
              <div>
                <div className="text-[clamp(10px,0.95cqw,12px)] text-[#818cf8]/85">User</div>
                <div className="font-mono text-[clamp(12px,1.25cqw,16px)] font-semibold tabular-nums text-white">
                  {animUsr}%
                </div>
              </div>
              <div>
                <div className="text-[clamp(10px,0.95cqw,12px)] text-white/45">Idle</div>
                <div className="font-mono text-[clamp(12px,1.25cqw,16px)] font-semibold tabular-nums text-white/85">
                  {animIdle}%
                </div>
              </div>
              <div>
                <div className="text-[clamp(10px,0.95cqw,12px)] text-white/45">Threads</div>
                <div className="font-mono text-[clamp(12px,1.25cqw,16px)] font-semibold tabular-nums text-white">
                  {stats?.cpuCores ?? '—'}
                </div>
              </div>
            </div>

            {/* Top Processes list with animated proportional heat bars */}
            {procs.length > 0 && (
              <div className="tc-noscroll mt-[8px] flex min-h-0 flex-1 flex-col justify-around gap-[4px] overflow-y-auto border-t border-white/[0.08] pt-[8px]">
                {procs.map((p) => {
                  const pct = Math.max(6, Math.round((p.memoryMb / maxProcMem) * 100))
                  return (
                    <div
                      key={p.name}
                      className="relative flex items-center justify-between gap-[10px] overflow-hidden rounded-[7px] px-[6px] py-[2px] text-[clamp(11px,1.1cqw,14px)]"
                    >
                      <div
                        className="pointer-events-none absolute inset-y-0 left-0 rounded-[7px] bg-[#38bdf8]/[0.1] transition-[width] duration-500 ease-out"
                        style={{ width: `${pct}%` }}
                      />
                      <span className="relative z-10 min-w-0 truncate text-white/85">{p.name}</span>
                      <span className="relative z-10 shrink-0 font-mono tabular-nums text-[#7dd3fc]">
                        {p.memoryMb >= 1024 ? `${(p.memoryMb / 1024).toFixed(1)} GB` : `${p.memoryMb} MB`}
                      </span>
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          {/* Memory Section */}
          <div
            className="relative flex min-h-0 flex-1 flex-col justify-between overflow-hidden rounded-[16px] border border-[#34d399]/20 bg-[#151d1e] p-[clamp(12px,1.4cqw,20px)] transition-colors duration-300 hover:border-[#34d399]/40"
            style={{ backgroundImage: 'radial-gradient(circle at 92% 15%, rgba(52,211,153,0.14), transparent 54%)' }}
          >
            <div className="flex flex-wrap items-center justify-between gap-[10px]">
              <span className="flex items-center gap-[8px] text-[clamp(13px,1.35cqw,18px)] font-semibold text-white">
                <span className="flex size-[clamp(22px,2.2cqw,28px)] items-center justify-center rounded-[8px] bg-[#34d399]/15 text-[#34d399]">
                  <MemoryStick className="size-[clamp(13px,1.3cqw,16px)]" />
                </span>
                Memory
              </span>
              <span
                className="font-mono text-[clamp(17px,2.1cqw,28px)] font-bold tabular-nums transition-colors duration-300"
                style={{ color: ramTint }}
              >
                {animRamPct}%
              </span>
            </div>

            <div className="my-[6px] flex items-center gap-[12px]">
              <div className="h-[7px] flex-1 overflow-hidden rounded-full bg-white/10">
                <div
                  className="tc-shimmer-bar h-full rounded-full transition-[width,background-color] duration-700 ease-out"
                  style={{
                    width: `${ramPct}%`,
                    background: `linear-gradient(90deg, #10b981, ${ramTint})`,
                    boxShadow: `0 0 12px ${ramTint}55`,
                  }}
                />
              </div>
              <div className="flex shrink-0 items-center gap-[10px] font-mono text-[clamp(11px,1.1cqw,14px)] tabular-nums">
                <span>
                  <span className="text-white/45">Usage </span>
                  <span className="font-semibold text-[#6ee7b7]">{ramUsed.toFixed(1)} GB</span>
                </span>
                <span>
                  <span className="text-white/45">Free </span>
                  <span className="font-semibold text-white">{ramFree.toFixed(1)} GB</span>
                </span>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-[8px] border-t border-white/[0.08] pt-[8px]">
              <div>
                <div className="text-[clamp(10px,0.95cqw,12px)] text-[#34d399]/80">Used</div>
                <div className="font-mono text-[clamp(12px,1.25cqw,16px)] font-semibold tabular-nums text-white">{ramUsed.toFixed(1)} GB</div>
              </div>
              <div>
                <div className="text-[clamp(10px,0.95cqw,12px)] text-white/45">Total</div>
                <div className="font-mono text-[clamp(12px,1.25cqw,16px)] font-semibold tabular-nums text-white">{ramTotal.toFixed(1)} GB</div>
              </div>
              <div>
                <div className="text-[clamp(10px,0.95cqw,12px)] text-white/45">Free</div>
                <div className="font-mono text-[clamp(12px,1.25cqw,16px)] font-semibold tabular-nums text-white">{ramFree.toFixed(1)} GB</div>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column (Network + Disk + GPU) */}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-[clamp(8px,1cqw,14px)] @[680px]:col-span-5">
          {/* Network Section */}
          <div
            className="relative flex min-h-0 flex-[0.72] flex-col justify-center overflow-hidden rounded-[16px] border border-[#a78bfa]/20 bg-[#191826] p-[clamp(12px,1.4cqw,20px)] transition-colors duration-300 hover:border-[#a78bfa]/40"
            style={{ backgroundImage: 'radial-gradient(circle at 90% 20%, rgba(167,139,250,0.14), transparent 55%)' }}
          >
            <div className="flex items-center justify-between gap-[10px]">
              <span className="flex items-center gap-[8px] text-[clamp(13px,1.35cqw,18px)] font-semibold text-white">
                <span className="flex size-[clamp(22px,2.2cqw,28px)] items-center justify-center rounded-[8px] bg-[#a78bfa]/15 text-[#a78bfa]">
                  <Wifi className="size-[clamp(13px,1.3cqw,16px)]" />
                </span>
                Network
              </span>
              <div className="flex items-center gap-[clamp(12px,1.8cqw,22px)] font-mono tabular-nums">
                <div>
                  <div className="flex items-center gap-[3px] text-[clamp(10px,0.95cqw,12px)] text-[#c4b5fd]">
                    <ArrowUp className={cn('size-[12px]', txKbps > 0 && 'tc-flow-up')} /> Out
                  </div>
                  <div className="text-[clamp(13px,1.45cqw,18px)] font-bold text-white">{formatRate(txKbps)}</div>
                </div>
                <div>
                  <div className="flex items-center gap-[3px] text-[clamp(10px,0.95cqw,12px)] text-[#38bdf8]">
                    <ArrowDown className={cn('size-[12px]', rxKbps > 0 && 'tc-flow-down')} /> In
                  </div>
                  <div className="text-[clamp(13px,1.45cqw,18px)] font-bold text-white">{formatRate(rxKbps)}</div>
                </div>
              </div>
            </div>
          </div>

          {/* Disk Section */}
          <div
            className="relative flex min-h-0 flex-[1.35] flex-col justify-between overflow-hidden rounded-[16px] border border-[#2dd4bf]/20 bg-[#151b1f] p-[clamp(12px,1.4cqw,20px)] transition-colors duration-300 hover:border-[#2dd4bf]/40"
            style={{ backgroundImage: 'radial-gradient(circle at 92% 10%, rgba(45,212,191,0.12), transparent 52%)' }}
          >
            <div className="flex shrink-0 items-center justify-between gap-[8px]">
              <span className="flex items-center gap-[8px] text-[clamp(13px,1.35cqw,18px)] font-semibold text-white">
                <span className="flex size-[clamp(22px,2.2cqw,28px)] items-center justify-center rounded-[8px] bg-[#2dd4bf]/15 text-[#2dd4bf]">
                  <HardDrive className="size-[clamp(13px,1.3cqw,16px)]" />
                </span>
                Disk
              </span>
              <span className="rounded-full bg-white/[0.06] px-[8px] py-[2px] font-mono text-[clamp(10px,1cqw,12px)] text-white/60">
                {disks.length} {disks.length === 1 ? 'drive' : 'drives'}
              </span>
            </div>
            <div className="tc-noscroll mt-[8px] flex min-h-0 flex-1 flex-col justify-around gap-[6px] overflow-y-auto">
              {disks.length === 0 ? (
                <div className="text-[12px] text-white/40">Reading drives…</div>
              ) : (
                disks.map((d) => {
                  const barColor = loadColor(d.pct, '#2dd4bf')
                  return (
                    <div key={d.drive} className="flex flex-col gap-[4px]">
                      <div className="flex items-center justify-between gap-[8px] text-[clamp(11px,1.15cqw,14px)]">
                        <span className="font-mono font-bold text-white">{d.drive}</span>
                        <div className="flex items-center gap-[10px] font-mono text-[clamp(11px,1.05cqw,13px)] tabular-nums">
                          <span>
                            <span className="text-white/45">U </span>
                            <span className="font-medium text-white">{Math.round(d.usedGb)} GB</span>
                          </span>
                          <span>
                            <span className="text-white/45">F </span>
                            <span className="font-medium" style={{ color: barColor }}>{Math.round(d.freeGb)} GB</span>
                          </span>
                        </div>
                      </div>
                      <div className="h-[5px] w-full overflow-hidden rounded-full bg-white/10">
                        <div
                          className="tc-shimmer-bar h-full rounded-full transition-[width,background-color] duration-700 ease-out"
                          style={{
                            width: `${d.pct}%`,
                            backgroundColor: barColor,
                            boxShadow: `0 0 10px ${barColor}55`,
                          }}
                        />
                      </div>
                    </div>
                  )
                })
              )}
            </div>
          </div>

          {/* GPU Section */}
          <div
            className="relative flex min-h-0 flex-1 flex-col justify-between overflow-hidden rounded-[16px] border border-[#fb923c]/20 bg-[#1e1819] p-[clamp(12px,1.4cqw,20px)] transition-colors duration-300 hover:border-[#fb923c]/40"
            style={{ backgroundImage: 'radial-gradient(circle at 92% 15%, rgba(251,146,60,0.14), transparent 55%)' }}
          >
            <div className="flex items-center justify-between gap-[8px]">
              <span className="flex items-center gap-[8px] text-[clamp(13px,1.35cqw,18px)] font-semibold text-white">
                <span className="flex size-[clamp(22px,2.2cqw,28px)] items-center justify-center rounded-[8px] bg-[#fb923c]/15 text-[#fb923c]">
                  <Monitor className="size-[clamp(13px,1.3cqw,16px)]" />
                </span>
                GPU
              </span>
              <div className="flex items-center gap-[10px]">
                {gpu && (
                  <span
                    className="rounded-full px-[8px] py-[2px] font-mono text-[clamp(10px,1.05cqw,13px)] font-semibold tabular-nums"
                    style={{ background: `${tempColor(gpu.tempC)}20`, color: tempColor(gpu.tempC) }}
                  >
                    {gpu.tempC}°C
                  </span>
                )}
                <EulGlowGraph values={gpuHistory} color={gpuTint} idSuffix="gpu" />
              </div>
            </div>

            <div className="flex items-center justify-between gap-[8px]">
              <span className="min-w-0 truncate text-[clamp(12px,1.2cqw,15px)] font-medium text-white/85">
                {gpu ? gpu.name : 'Integrated Graphics'}
              </span>
              <span
                className="shrink-0 font-mono text-[clamp(17px,2.1cqw,28px)] font-bold tabular-nums transition-colors duration-300"
                style={{ color: gpu ? gpuTint : 'rgba(255,255,255,0.45)' }}
              >
                {gpu ? `${animGpuPct}%` : '—'}
              </span>
            </div>

            {gpu && (
              <div className="flex flex-col gap-[5px] border-t border-white/[0.08] pt-[7px]">
                <div className="h-[4px] w-full overflow-hidden rounded-full bg-white/10">
                  <div
                    className="tc-shimmer-bar h-full rounded-full transition-[width] duration-700 ease-out"
                    style={{ width: `${gpuVramPct}%`, background: 'linear-gradient(90deg, #f59e0b, #fb923c)' }}
                  />
                </div>
                <div className="flex items-center justify-between font-mono text-[clamp(10px,1cqw,12px)] tabular-nums text-white/55">
                  <span>VRAM</span>
                  <span>
                    {gpu.memUsedMb} / {gpu.memTotalMb} MB ({gpuVramPct}%)
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </Widget>
  )
}
