'use client'

import { useEffect, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, Cpu, HardDrive, MemoryStick, Monitor, Wifi } from 'lucide-react'
import { getApiCandidates, startVisibilityAwarePoll } from '@/lib/api'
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
  title?: string | null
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
    const duration = 650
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
  if (pct >= 68) return '#fbbf24'
  return baseColor
}

/**
 * Continuous 60fps interpolated Canvas waveform so telemetry glides smoothly between 2s backend polls
 */
function LiveWaveCanvas({ value, color }: { value: number; color: string }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const targetRef = useRef(value)
  targetRef.current = value

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const POINTS = 42
    const buf = new Array(POINTS).fill(targetRef.current)
    let smoothVal = targetRef.current
    let lastSampleAt = 0
    let raf = 0

    const resize = () => {
      const rect = canvas.getBoundingClientRect()
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      const w = Math.max(1, Math.round(rect.width * dpr))
      const h = Math.max(1, Math.round(rect.height * dpr))
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w
        canvas.height = h
      }
    }
    resize()
    const ro = new ResizeObserver(resize)
    ro.observe(canvas)

    const draw = (now: number) => {
      if (document.hidden) {
        raf = requestAnimationFrame(draw)
        return
      }
      // Smoothly chase target with subtle micro-jitter so the line feels alive
      smoothVal += (targetRef.current - smoothVal) * 0.08
      if (now - lastSampleAt >= 120) {
        lastSampleAt = now
        buf.shift()
        buf.push(Math.max(0, Math.min(100, smoothVal)))
      }

      const w = canvas.width
      const h = canvas.height
      ctx.clearRect(0, 0, w, h)

      const padY = Math.max(3, h * 0.14)
      const usableH = Math.max(2, h - padY * 2)
      const pts = buf.map((v, i) => ({
        x: (i / (POINTS - 1)) * (w - 6),
        y: h - padY - (v / 100) * usableH,
      }))

      // Area gradient
      const grad = ctx.createLinearGradient(0, 0, 0, h)
      grad.addColorStop(0, `${color}55`)
      grad.addColorStop(1, `${color}03`)

      ctx.beginPath()
      ctx.moveTo(pts[0].x, h)
      ctx.lineTo(pts[0].x, pts[0].y)
      for (let i = 1; i < pts.length; i++) {
        const cx = (pts[i - 1].x + pts[i].x) / 2
        const cy = (pts[i - 1].y + pts[i].y) / 2
        ctx.quadraticCurveTo(pts[i - 1].x, pts[i - 1].y, cx, cy)
      }
      const last = pts[pts.length - 1]
      ctx.lineTo(last.x, last.y)
      ctx.lineTo(last.x, h)
      ctx.closePath()
      ctx.fillStyle = grad
      ctx.fill()

      // Stroke
      ctx.beginPath()
      ctx.moveTo(pts[0].x, pts[0].y)
      for (let i = 1; i < pts.length; i++) {
        const cx = (pts[i - 1].x + pts[i].x) / 2
        const cy = (pts[i - 1].y + pts[i].y) / 2
        ctx.quadraticCurveTo(pts[i - 1].x, pts[i - 1].y, cx, cy)
      }
      ctx.lineTo(last.x, last.y)
      ctx.strokeStyle = color
      ctx.lineWidth = Math.max(1.5, h * 0.065)
      ctx.lineCap = 'round'
      ctx.stroke()

      // Pulsing head dot
      const pulse = 0.5 + 0.5 * Math.sin(now * 0.005)
      ctx.beginPath()
      ctx.arc(last.x, last.y, (3.2 + pulse * 2.2) * Math.min(2, window.devicePixelRatio || 1), 0, Math.PI * 2)
      ctx.fillStyle = `${color}40`
      ctx.fill()

      ctx.beginPath()
      ctx.arc(last.x, last.y, 2.2 * Math.min(2, window.devicePixelRatio || 1), 0, Math.PI * 2)
      ctx.fillStyle = '#ffffff'
      ctx.fill()

      raf = requestAnimationFrame(draw)
    }

    raf = requestAnimationFrame(draw)
    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
    }
  }, [color])

  return <canvas ref={canvasRef} className="h-[clamp(28px,3.6cqw,46px)] w-full" aria-hidden="true" />
}

function RadialGauge({ pct, color }: { pct: number; color: string }) {
  const r = 16
  const c = 2 * Math.PI * r
  const offset = c - (Math.min(100, Math.max(0, pct)) / 100) * c
  return (
    <svg viewBox="0 0 40 40" className="size-[clamp(28px,2.8cqw,38px)] shrink-0 -rotate-90" aria-hidden="true">
      <circle cx="20" cy="20" r={r} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="4" />
      <circle
        cx="20"
        cy="20"
        r={r}
        fill="none"
        stroke={color}
        strokeWidth="4"
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={offset}
        style={{ transition: 'stroke-dashoffset 600ms cubic-bezier(0.22, 1, 0.36, 1), stroke 300ms ease' }}
      />
    </svg>
  )
}

export function SystemMonitorWidget() {
  const [stats, setStats] = useState<SystemPayload | null>(null)
  const [procs, setProcs] = useState<ProcessItem[]>([])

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
            if (!closed && data?.ok) setStats(data)
          }
          if (procRes.ok) {
            const pData = await procRes.json()
            if (!closed && Array.isArray(pData?.processes)) {
              const visibleApps = (pData.processes as ProcessItem[])
                .filter((p) => Boolean(p.title && p.title.trim()))
                .slice(0, 25)
              setProcs(visibleApps)
            }
          }
          if (sysRes.ok || procRes.ok) return
        } catch {}
      }
    }
    const stopPoll = startVisibilityAwarePoll(poll, 2000)
    return () => {
      closed = true
      stopPoll()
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
    <Widget className="flex flex-col overflow-hidden p-[clamp(10px,1.4cqw,18px)]">
      <div className="tc-noscroll flex min-h-0 flex-1 flex-col gap-[clamp(8px,1cqw,12px)] overflow-y-auto @[680px]:grid @[680px]:grid-cols-12">
        {/* Left Column: CPU + Memory */}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-[clamp(8px,1cqw,12px)] @[680px]:col-span-7">
          {/* CPU */}
          <div className="flex min-h-0 flex-1 flex-col justify-between rounded-[16px] border border-white/[0.07] bg-white/[0.03] p-[clamp(12px,1.3cqw,18px)]">
            <div className="flex items-center justify-between gap-[10px]">
              <div className="flex items-center gap-[8px]">
                <span className="flex size-[clamp(24px,2.2cqw,30px)] items-center justify-center rounded-[9px] bg-[#38bdf8]/12 text-[#38bdf8]">
                  <Cpu className="size-[clamp(14px,1.3cqw,16px)]" />
                </span>
                <div>
                  <div className="text-[clamp(13px,1.3cqw,17px)] font-bold text-white">CPU</div>
                  <div className="truncate text-[clamp(10px,0.9cqw,11px)] text-white/40">
                    {stats?.cpuCores ? `${stats.cpuCores} Threads` : 'Processor'}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-[10px]">
                <span className="font-mono text-[clamp(18px,2.1cqw,28px)] font-bold tabular-nums" style={{ color: cpuTint }}>
                  {animCpu}%
                </span>
                <RadialGauge pct={cpuPct} color={cpuTint} />
              </div>
            </div>

            <div className="my-auto py-[4px]">
              <LiveWaveCanvas value={cpuPct} color={cpuTint} />
            </div>

            <div className="grid grid-cols-3 gap-[8px] border-t border-white/[0.06] pt-[7px]">
              <div>
                <div className="text-[10px] text-white/40">System</div>
                <div className="font-mono text-[clamp(12px,1.2cqw,15px)] font-semibold tabular-nums text-[#38bdf8]">
                  {animSys}%
                </div>
              </div>
              <div>
                <div className="text-[10px] text-white/40">User</div>
                <div className="font-mono text-[clamp(12px,1.2cqw,15px)] font-semibold tabular-nums text-[#818cf8]">
                  {animUsr}%
                </div>
              </div>
              <div>
                <div className="text-[10px] text-white/40">Idle</div>
                <div className="font-mono text-[clamp(12px,1.2cqw,15px)] font-semibold tabular-nums text-white/80">
                  {animIdle}%
                </div>
              </div>
            </div>
          </div>

          {/* Memory */}
          <div className="flex min-h-0 flex-[1.45] flex-col justify-between rounded-[16px] border border-white/[0.07] bg-white/[0.03] p-[clamp(12px,1.3cqw,18px)]">
            <div className="flex items-center justify-between gap-[10px]">
              <div className="flex items-center gap-[8px]">
                <span className="flex size-[clamp(24px,2.2cqw,30px)] items-center justify-center rounded-[9px] bg-[#34d399]/12 text-[#34d399]">
                  <MemoryStick className="size-[clamp(14px,1.3cqw,16px)]" />
                </span>
                <span className="text-[clamp(13px,1.3cqw,17px)] font-bold text-white">Memory</span>
              </div>
              <div className="flex items-center gap-[10px]">
                <span className="font-mono text-[clamp(18px,2.1cqw,28px)] font-bold tabular-nums" style={{ color: ramTint }}>
                  {animRamPct}%
                </span>
                <RadialGauge pct={ramPct} color={ramTint} />
              </div>
            </div>

            <div className="my-[6px] h-[7px] w-full shrink-0 overflow-hidden rounded-full bg-white/[0.08]">
              <div
                className="tc-shimmer-bar h-full rounded-full transition-[width,background-color] duration-700 ease-out"
                style={{
                  width: `${ramPct}%`,
                  background: `linear-gradient(90deg, #10b981, ${ramTint})`,
                }}
              />
            </div>

            <div className="grid shrink-0 grid-cols-3 gap-[8px] border-t border-white/[0.06] pt-[7px]">
              <div>
                <div className="text-[10px] text-white/40">Usage</div>
                <div className="font-mono text-[clamp(12px,1.2cqw,15px)] font-semibold tabular-nums text-[#34d399]">
                  {ramUsed.toFixed(1)} GB
                </div>
              </div>
              <div>
                <div className="text-[10px] text-white/40">Free</div>
                <div className="font-mono text-[clamp(12px,1.2cqw,15px)] font-semibold tabular-nums text-white">
                  {ramFree.toFixed(1)} GB
                </div>
              </div>
              <div>
                <div className="text-[10px] text-white/40">Total</div>
                <div className="font-mono text-[clamp(12px,1.2cqw,15px)] font-semibold tabular-nums text-white/75">
                  {ramTotal.toFixed(1)} GB
                </div>
              </div>
            </div>

            {procs.length > 0 && (
              <div className="tc-noscroll mt-[6px] flex min-h-0 flex-1 flex-col justify-around gap-[3px] overflow-y-auto border-t border-white/[0.06] pt-[6px]">
                {procs.map((p) => {
                  const pct = Math.max(5, Math.round((p.memoryMb / maxProcMem) * 100))
                  return (
                    <div key={p.name} className="relative flex items-center justify-between gap-[8px] overflow-hidden rounded-[6px] px-[6px] py-[2px] text-[clamp(11px,1.05cqw,13px)]">
                      <div
                        className="pointer-events-none absolute inset-y-0 left-0 rounded-[6px] bg-[#34d399]/[0.12] transition-[width] duration-500 ease-out"
                        style={{ width: `${pct}%` }}
                      />
                      <span className="relative z-10 min-w-0 truncate text-white/80">{p.name}</span>
                      <span className="relative z-10 shrink-0 font-mono tabular-nums text-white/90">
                        {p.memoryMb >= 1024 ? `${(p.memoryMb / 1024).toFixed(1)} GB` : `${p.memoryMb} MB`}
                      </span>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Network + Disk + GPU */}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-[clamp(8px,1cqw,12px)] @[680px]:col-span-5">
          {/* Network */}
          <div className="flex min-h-0 flex-[0.72] flex-col justify-center rounded-[16px] border border-white/[0.07] bg-white/[0.03] p-[clamp(12px,1.3cqw,18px)]">
            <div className="flex items-center justify-between gap-[10px]">
              <span className="flex items-center gap-[8px] text-[clamp(13px,1.3cqw,17px)] font-bold text-white">
                <span className="flex size-[clamp(24px,2.2cqw,30px)] items-center justify-center rounded-[9px] bg-[#a78bfa]/12 text-[#a78bfa]">
                  <Wifi className="size-[clamp(14px,1.3cqw,16px)]" />
                </span>
                Network
              </span>
              <div className="flex items-center gap-[clamp(12px,1.6cqw,20px)] font-mono tabular-nums">
                <div>
                  <div className="flex items-center gap-[3px] text-[10px] text-[#a78bfa]">
                    <ArrowUp className={cn('size-[11px]', txKbps > 0 && 'tc-flow-up')} /> Out
                  </div>
                  <div className="text-[clamp(13px,1.4cqw,17px)] font-bold text-white">{formatRate(txKbps)}</div>
                </div>
                <div>
                  <div className="flex items-center gap-[3px] text-[10px] text-[#38bdf8]">
                    <ArrowDown className={cn('size-[11px]', rxKbps > 0 && 'tc-flow-down')} /> In
                  </div>
                  <div className="text-[clamp(13px,1.4cqw,17px)] font-bold text-white">{formatRate(rxKbps)}</div>
                </div>
              </div>
            </div>
          </div>

          {/* Disk */}
          <div className="flex min-h-0 flex-[1.35] flex-col justify-between rounded-[16px] border border-white/[0.07] bg-white/[0.03] p-[clamp(12px,1.3cqw,18px)]">
            <div className="flex shrink-0 items-center justify-between gap-[8px]">
              <span className="flex items-center gap-[8px] text-[clamp(13px,1.3cqw,17px)] font-bold text-white">
                <span className="flex size-[clamp(24px,2.2cqw,30px)] items-center justify-center rounded-[9px] bg-[#2dd4bf]/12 text-[#2dd4bf]">
                  <HardDrive className="size-[clamp(14px,1.3cqw,16px)]" />
                </span>
                Disk
              </span>
              <span className="font-mono text-[11px] text-white/45">
                {disks.length} {disks.length === 1 ? 'drive' : 'drives'}
              </span>
            </div>
            <div className="tc-noscroll mt-[8px] flex min-h-0 flex-1 flex-col justify-around gap-[6px] overflow-y-auto">
              {disks.map((d) => {
                const barColor = loadColor(d.pct, '#2dd4bf')
                return (
                  <div key={d.drive} className="flex flex-col gap-[4px]">
                    <div className="flex items-center justify-between gap-[8px] text-[clamp(11px,1.1cqw,13px)]">
                      <span className="font-mono font-bold text-white">{d.drive}</span>
                      <div className="flex items-center gap-[10px] font-mono tabular-nums">
                        <span>
                          <span className="text-white/40">U </span>
                          <span className="text-white">{Math.round(d.usedGb)} GB</span>
                        </span>
                        <span>
                          <span className="text-white/40">F </span>
                          <span style={{ color: barColor }}>{Math.round(d.freeGb)} GB</span>
                        </span>
                      </div>
                    </div>
                    <div className="h-[5px] w-full overflow-hidden rounded-full bg-white/[0.08]">
                      <div
                        className="tc-shimmer-bar h-full rounded-full transition-[width,background-color] duration-700 ease-out"
                        style={{ width: `${d.pct}%`, backgroundColor: barColor }}
                      />
                    </div>
                  </div>
                )
              })}
            </div>
          </div>

          {/* GPU */}
          <div className="flex min-h-0 flex-1 flex-col justify-between rounded-[16px] border border-white/[0.07] bg-white/[0.03] p-[clamp(12px,1.3cqw,18px)]">
            <div className="flex items-center justify-between gap-[8px]">
              <span className="flex items-center gap-[8px] text-[clamp(13px,1.3cqw,17px)] font-bold text-white">
                <span className="flex size-[clamp(24px,2.2cqw,30px)] items-center justify-center rounded-[9px] bg-[#fb923c]/12 text-[#fb923c]">
                  <Monitor className="size-[clamp(14px,1.3cqw,16px)]" />
                </span>
                GPU
              </span>
              <div className="flex items-center gap-[8px]">
                {gpu && (
                  <span className="font-mono text-[clamp(11px,1.1cqw,13px)] tabular-nums text-[#fbbf24]">
                    {gpu.tempC}°C
                  </span>
                )}
                <span className="font-mono text-[clamp(18px,2.1cqw,28px)] font-bold tabular-nums" style={{ color: gpu ? gpuTint : 'rgba(255,255,255,0.45)' }}>
                  {gpu ? `${animGpuPct}%` : '—'}
                </span>
                {gpu && <RadialGauge pct={gpu.pct} color={gpuTint} />}
              </div>
            </div>

            {gpu && (
              <div className="my-[4px]">
                <LiveWaveCanvas value={gpu.pct} color={gpuTint} />
              </div>
            )}

            <div className="flex items-center justify-between gap-[8px] border-t border-white/[0.06] pt-[7px] text-[clamp(11px,1.05cqw,13px)]">
              <span className="min-w-0 truncate text-white/75">{gpu ? gpu.name : 'Integrated'}</span>
              {gpu && (
                <span className="shrink-0 font-mono tabular-nums text-white/55">
                  {gpu.memUsedMb}/{gpu.memTotalMb}M
                </span>
              )}
            </div>
          </div>
        </div>
      </div>
    </Widget>
  )
}
