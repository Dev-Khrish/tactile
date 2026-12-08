'use client'

import { useEffect, useState } from 'react'
import { Check, Copy, ExternalLink, RefreshCw, Search, Server, Trash2 } from 'lucide-react'
import { getApiCandidates } from '@/lib/api'
import { cn } from '@/lib/utils'
import { Widget } from '../../ui'

type PortEntry = {
  port: number
  pid: number
  addr: string
  process: string
  isSelf: boolean
  isDev: boolean
}

export function PortsWidget() {
  const [ports, setPorts] = useState<PortEntry[]>([])
  const [filterMode, setFilterMode] = useState<'dev' | 'all'>('dev')
  const [query, setQuery] = useState('')
  const [copiedPort, setCopiedPort] = useState<number | null>(null)
  const [busyPid, setBusyPid] = useState<number | null>(null)
  const [refreshing, setRefreshing] = useState(false)

  const loadPorts = async (force = false) => {
    if (force) setRefreshing(true)
    for (const base of getApiCandidates()) {
      try {
        const res = await fetch(`${base}/api/ports${force ? '?refresh=1' : ''}`, {
          cache: 'no-store',
          signal: AbortSignal.timeout(3500),
        })
        if (!res.ok) continue
        const data = await res.json()
        if (Array.isArray(data?.ports)) {
          setPorts(data.ports as PortEntry[])
        }
        break
      } catch {}
    }
    if (force) setTimeout(() => setRefreshing(false), 300)
  }

  useEffect(() => {
    void loadPorts()
    const id = setInterval(() => void loadPorts(false), 4000)
    return () => clearInterval(id)
  }, [])

  const postAction = async (endpoint: string, body: Record<string, unknown>) => {
    for (const base of getApiCandidates()) {
      try {
        const res = await fetch(`${base}${endpoint}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(3500),
        })
        if (res.ok) return await res.json()
      } catch {}
    }
    return null
  }

  const openPort = async (port: number) => {
    const url = `http://localhost:${port}`
    await postAction('/api/open-url', { url })
  }

  const copyUrl = async (port: number) => {
    const url = `http://localhost:${port}`
    try {
      await navigator.clipboard?.writeText(url)
    } catch {}
    await postAction('/api/clipboard', { text: url })
    setCopiedPort(port)
    setTimeout(() => setCopiedPort((cur) => (cur === port ? null : cur)), 1500)
  }

  const killPort = async (pid: number) => {
    setBusyPid(pid)
    await postAction('/api/ports/kill', { pid })
    await loadPorts(true)
    setBusyPid(null)
  }

  const q = query.trim().toLowerCase()
  const visible = ports.filter((p) => {
    if (filterMode === 'dev' && !p.isDev) return false
    if (!q) return true
    return String(p.port).includes(q) || p.process.toLowerCase().includes(q) || p.addr.includes(q)
  })

  return (
    <Widget className="flex flex-col overflow-hidden px-[18px] pb-[16px] pt-[16px]">
      {/* Header */}
      <div className="flex shrink-0 items-center justify-between gap-[10px]">
        <div className="flex min-w-0 items-center gap-[8px]">
          <div className="flex size-[34px] shrink-0 items-center justify-center rounded-full bg-white/[0.06] text-[#46d4bb]">
            <Server className="size-[17px]" />
          </div>
          <div className="min-w-0">
            <div className="truncate text-[10px] font-bold uppercase tracking-[0.16em] text-white/40">
              {visible.length} active {filterMode === 'dev' ? 'dev' : 'TCP'}
            </div>
            <div className="text-[16px] font-bold leading-tight text-white">Local Servers</div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-[6px]">
          <div className="flex items-center rounded-[10px] bg-white/[0.05] p-[3px]">
            <button
              type="button"
              onClick={() => setFilterMode('dev')}
              className={cn(
                'rounded-[7px] px-[9px] py-[4px] text-[11px] font-bold transition-colors',
                filterMode === 'dev' ? 'bg-[#46d4bb] text-[#071c18]' : 'text-white/55 hover:text-white',
              )}
            >
              Dev
            </button>
            <button
              type="button"
              onClick={() => setFilterMode('all')}
              className={cn(
                'rounded-[7px] px-[9px] py-[4px] text-[11px] font-bold transition-colors',
                filterMode === 'all' ? 'bg-[#46d4bb] text-[#071c18]' : 'text-white/55 hover:text-white',
              )}
            >
              All
            </button>
          </div>

          <button
            type="button"
            aria-label="Refresh ports"
            onClick={() => void loadPorts(true)}
            className="flex size-[32px] items-center justify-center rounded-full bg-white/[0.06] text-white/65 hover:bg-white/[0.12] hover:text-white"
          >
            <RefreshCw className={cn('size-[14px]', refreshing && 'animate-spin text-[#46d4bb]')} />
          </button>
        </div>
      </div>

      {/* Search Bar */}
      <div className="mt-[10px] flex shrink-0 items-center gap-[8px] rounded-[12px] border border-white/[0.07] bg-white/[0.03] px-[10px] py-[6px]">
        <Search className="size-[14px] shrink-0 text-white/40" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Filter by port or process (e.g. 3000, node)…"
          className="min-w-0 flex-1 bg-transparent text-[12px] text-white outline-none placeholder:text-white/35"
        />
      </div>

      {/* Listening Ports List */}
      <div className="tc-noscroll mt-[10px] flex min-h-0 flex-1 flex-col gap-[7px] overflow-y-auto">
        {visible.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-[6px] rounded-[14px] border border-dashed border-white/10 text-center text-[12px] text-white/40">
            <Server className="size-[22px] opacity-40" />
            <span>{query ? 'No matching ports' : 'No active dev ports listening'}</span>
          </div>
        ) : (
          visible.map((item) => {
            const copied = copiedPort === item.port
            const killing = busyPid === item.pid
            return (
              <div
                key={`${item.port}-${item.pid}`}
                className="flex items-center justify-between gap-[10px] rounded-[13px] border border-white/[0.06] bg-white/[0.03] px-[11px] py-[9px] transition-colors hover:border-white/[0.14]"
              >
                <div className="flex min-w-0 items-center gap-[10px]">
                  <span
                    className={cn(
                      'shrink-0 rounded-[8px] px-[8px] py-[4px] font-mono text-[12px] font-bold tabular-nums',
                      item.isSelf
                        ? 'bg-[#46d4bb]/20 text-[#46d4bb]'
                        : item.isDev
                          ? 'bg-[#53a6ff]/15 text-[#7cc0ff]'
                          : 'bg-white/[0.08] text-white/75',
                    )}
                  >
                    :{item.port}
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-[6px] text-[13px] font-semibold text-white">
                      <span className="truncate">{item.process}</span>
                      {item.isSelf && (
                        <span className="shrink-0 rounded-full bg-[#46d4bb]/15 px-[6px] py-[1px] text-[9px] font-bold uppercase text-[#46d4bb]">
                          TACTILE
                        </span>
                      )}
                    </div>
                    <div className="truncate font-mono text-[10px] text-white/40">
                      {item.addr} · PID {item.pid}
                    </div>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-[5px]">
                  <button
                    type="button"
                    aria-label={`Open localhost:${item.port}`}
                    onClick={() => void openPort(item.port)}
                    className="flex size-[30px] items-center justify-center rounded-[9px] bg-white/[0.06] text-white/75 hover:bg-[#53a6ff]/20 hover:text-[#7cc0ff]"
                    title={`Open http://localhost:${item.port}`}
                  >
                    <ExternalLink className="size-[13px]" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Copy localhost:${item.port}`}
                    onClick={() => void copyUrl(item.port)}
                    className={cn(
                      'flex size-[30px] items-center justify-center rounded-[9px] transition-colors',
                      copied ? 'bg-[#3fd07a]/20 text-[#3fd07a]' : 'bg-white/[0.06] text-white/75 hover:bg-white/[0.14] hover:text-white',
                    )}
                    title={`Copy http://localhost:${item.port}`}
                  >
                    {copied ? <Check className="size-[13px]" /> : <Copy className="size-[13px]" />}
                  </button>
                  {!item.isSelf && (
                    <button
                      type="button"
                      disabled={killing}
                      aria-label={`Kill PID ${item.pid}`}
                      onClick={() => void killPort(item.pid)}
                      className="flex size-[30px] items-center justify-center rounded-[9px] bg-[#f0504f]/15 text-[#ff7b7b] hover:bg-[#f0504f]/30 disabled:opacity-45"
                      title={`Stop ${item.process} (PID ${item.pid})`}
                    >
                      <Trash2 className="size-[13px]" />
                    </button>
                  )}
                </div>
              </div>
            )
          })
        )}
      </div>
    </Widget>
  )
}
