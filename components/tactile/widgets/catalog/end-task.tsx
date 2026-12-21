'use client'

import { useCallback, useEffect, useState } from 'react'
import { Activity, RefreshCw, ShieldCheck, SlidersHorizontal } from 'lucide-react'
import { Widget, WidgetHeader } from '../../ui'
import { cn } from '@/lib/utils'
import { getApiCandidates } from '@/lib/api'

type ProcessItem = { name: string; title?: string | null; memoryMb: number; count: number }

export function EndTaskWidget() {
  const [processes, setProcesses] = useState<ProcessItem[]>([])
  const [loading, setLoading] = useState(true)
  const [advanced, setAdvanced] = useState(false)
  const [killing, setKilling] = useState<string | null>(null)
  const [statusMsg, setStatusMsg] = useState('')
  const [apiBase, setApiBase] = useState('')

  const refresh = useCallback(async (modeOverride?: boolean) => {
    const useAdv = modeOverride ?? advanced
    setLoading(true)
    for (const base of getApiCandidates()) {
      try {
        const res = await fetch(`${base}/api/processes?mode=${useAdv ? 'advanced' : 'apps'}`, {
          cache: 'no-store',
          signal: AbortSignal.timeout(6000),
        })
        if (!res.ok) continue
        const data = await res.json()
        setApiBase(base)
        setProcesses(Array.isArray(data.processes) ? data.processes : [])
        setLoading(false)
        return
      } catch {}
    }
    setLoading(false)
  }, [advanced])

  useEffect(() => {
    void refresh()
    const id = setInterval(() => void refresh(), 7000)
    return () => clearInterval(id)
  }, [refresh])

  const killProcess = async (name: string) => {
    setKilling(name)
    setStatusMsg('')
    let killed = false
    let errText = ''
    try {
      const candidates = [...new Set([...(apiBase ? [apiBase] : []), ...getApiCandidates()])]
      for (const base of candidates) {
        try {
          const res = await fetch(`${base}/api/processes/kill`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name }),
            signal: AbortSignal.timeout(12000),
          })
          const data = await res.json().catch(() => null)
          if (res.ok && data?.ok !== false) {
            setProcesses((prev) => prev.filter((p) => p.name !== name))
            killed = true
            break
          }
          errText = String(data?.error || `HTTP ${res.status}`)
          break
        } catch (err) {
          errText = err instanceof Error ? err.message : 'Request failed'
        }
      }
      if (!killed) {
        setStatusMsg(errText || `Could not end ${name}`)
        setTimeout(() => setStatusMsg(''), 4000)
      }
    } finally {
      setKilling(null)
      await refresh()
    }
  }

  const fmtMem = (mb: number) => (mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${mb} MB`)

  return (
    <Widget className="flex flex-col px-[28px] pb-[24px] pt-[28px]">
      <WidgetHeader
        icon={<ShieldCheck />}
        label={advanced ? 'ADVANCED PROCESSES' : 'OPEN APPS'}
        title="End Task"
        right={
          <div className="flex items-center gap-[8px]">
            <button
              type="button"
              onClick={() => {
                const next = !advanced
                setAdvanced(next)
                void refresh(next)
              }}
              className={cn(
                'flex h-[42px] items-center gap-[6px] rounded-full px-[14px] text-[13px] font-semibold transition-colors',
                advanced ? 'bg-[#f36d66] text-white' : 'bg-white/[0.06] text-white/70 hover:bg-white/[0.12]',
              )}
            >
              <SlidersHorizontal className="size-[15px]" />
              Advanced
            </button>
            <button
              type="button"
              aria-label="Refresh processes"
              onClick={() => void refresh()}
              className="flex size-[42px] items-center justify-center rounded-full bg-white/[0.06] text-white/70 hover:bg-white/[0.12]"
            >
              <RefreshCw className={`size-[18px] ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        }
      />
      <div className="tc-noscroll mt-[18px] flex min-h-0 flex-1 flex-col gap-[10px] overflow-y-auto">
        {statusMsg && (
          <div className="shrink-0 rounded-[12px] border border-[#f36d66]/35 bg-[#f36d66]/15 px-[14px] py-[8px] text-[12px] font-semibold text-[#ff9b96]">
            {statusMsg}
          </div>
        )}
        {processes.length > 0 ? (
          processes.map((proc) => (
            <div key={proc.name} className="flex shrink-0 items-center gap-[16px] rounded-[18px] bg-[#1b1c22] px-[18px] py-[14px]">
              <Activity className="size-[20px] shrink-0 text-[#f36d66]" />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[18px] font-semibold">
                  {proc.name}
                  {proc.count > 1 && <span className="ml-[8px] text-[13px] font-normal text-white/40">({proc.count})</span>}
                </div>
                <div className="truncate text-[13px] text-white/40">
                  {fmtMem(proc.memoryMb)}
                  {proc.title ? ` · ${proc.title}` : ''}
                </div>
              </div>
              <button
                type="button"
                disabled={killing === proc.name}
                onClick={() => void killProcess(proc.name)}
                className="shrink-0 rounded-[12px] bg-white/[0.06] px-[15px] py-[9px] text-[14px] font-semibold text-white/75 transition-colors hover:bg-[#f36d66]/25 hover:text-white disabled:opacity-40"
              >
                {killing === proc.name ? 'Ending…' : 'End'}
              </button>
            </div>
          ))
        ) : (
          <div className="flex flex-1 items-center justify-center rounded-[18px] bg-[#1b1c22] text-[16px] text-white/45">
            {loading ? 'Loading open apps…' : 'No open apps found'}
          </div>
        )}
      </div>
      <div className="mt-[10px] text-[13px] text-white/35">
        {advanced
          ? `Showing all background & system processes (${processes.length})`
          : `Showing top open apps (${processes.length}) · Tap Advanced for background tasks`}
      </div>
    </Widget>
  )
}
