'use client'

import { useEffect, useState } from 'react'
import {
  AlertCircle,
  Bot,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Link2,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Square,
  WifiOff,
  X,
} from 'lucide-react'
import { getApiBase, getApiCandidates } from '@/lib/api'
import { cn } from '@/lib/utils'
import { Widget, useTick } from '../../ui'

type AgentId = 'antigravity' | 'claude' | 'codex'

type AgentLog = {
  message: string
  path?: string
  ts: number
}

type AgentStep = {
  id: string
  label: string
  status: 'pending' | 'active' | 'done' | 'failed'
  statusText?: string
  startedAt: number
  endedAt: number
  logs: AgentLog[]
}

type AgentState = {
  id: AgentId
  name: string
  color: string
  connected: boolean
  state: 'idle' | 'running' | 'waiting' | 'approval' | 'failed' | 'offline' | 'busy' | 'stopped' | 'done'
  title: string
  runId: string
  progress: number
  currentStep: number
  startedAt: number
  notice: string
  retryAt: number
  steps: AgentStep[]
  query: { kind: 'waiting' | 'approval'; message: string; choices: string[] } | null
  updatedAt: number
}

const AGENT_TABS: Array<{ id: AgentId; name: string; color: string }> = [
  { id: 'antigravity', name: 'Antigravity', color: '#46d4bb' },
  { id: 'claude', name: 'Claude Code', color: '#e8825a' },
  { id: 'codex', name: 'Codex', color: '#53a6ff' },
]

function formatElapsed(ms: number): string {
  const sec = Math.max(0, Math.floor(ms / 1000))
  const m = Math.floor(sec / 60)
  const s = sec % 60
  return m > 0 ? `${m}m ${s}s` : `${s}s`
}

function buildConnectPrompt(agentId: AgentId, agentName: string, serverUrl: string): string {
  const base = serverUrl || 'http://127.0.0.1:3000'
  return `You are connected to my TACTILE Agents Control Panel (${agentName}).
Report your live progress to ${base}/api/agents using HTTP POST (Content-Type: application/json):

1. Start a run:
   {"agent":"${agentId}","action":"begin","title":"<short task title>","steps":["Step 1","Step 2","Step 3"]}
2. Update step & progress (0..1):
   {"agent":"${agentId}","action":"step","index":1,"status":"Working...","progress":0.4}
3. Add a log line under current step:
   {"agent":"${agentId}","action":"log","message":"Updated file","path":"src/app.tsx"}
4. Ask me for approval or a choice:
   {"agent":"${agentId}","action":"confirm","message":"Allow running deploy?"}
   Then poll GET ${base}/api/agents/reply?agent=${agentId} until {"hasReply":true,"value":"..."} returns.
5. Finish run:
   {"agent":"${agentId}","action":"done","message":"All checks passed"}`
}

export function AgentsWidget() {
  const tick = useTick(1000)
  const [agents, setAgents] = useState<Record<string, AgentState>>({})
  const [selectedId, setSelectedId] = useState<AgentId>('antigravity')
  const [showConnect, setShowConnect] = useState(false)
  const [copiedPrompt, setCopiedPrompt] = useState(false)
  const [collapsedSteps, setCollapsedSteps] = useState<Record<string, boolean>>({})
  const [customInput, setCustomInput] = useState('')
  const [showCustomEntry, setShowCustomEntry] = useState(false)

  const serverOrigin =
    typeof window !== 'undefined' && window.location.origin.startsWith('http')
      ? window.location.origin
      : 'http://127.0.0.1:3000'

  useEffect(() => {
    let closed = false
    let es: EventSource | null = null
    const base = getApiBase()

    const loadInitial = async () => {
      for (const candidate of getApiCandidates()) {
        try {
          const res = await fetch(`${candidate}/api/agents`, { cache: 'no-store', signal: AbortSignal.timeout(4000) })
          if (!res.ok) continue
          const data = await res.json()
          if (!closed && Array.isArray(data?.agents)) {
            const map: Record<string, AgentState> = {}
            for (const a of data.agents as AgentState[]) map[a.id] = a
            setAgents(map)
          }
          return
        } catch {}
      }
    }

    void loadInitial()
    const pollId = setInterval(() => void loadInitial(), 3000)
    es = new EventSource(`${base}/api/agents/stream`)
    es.onmessage = (ev) => {
      try {
        const data = JSON.parse(ev.data)
        if (!closed && Array.isArray(data?.agents)) {
          const map: Record<string, AgentState> = {}
          for (const a of data.agents as AgentState[]) map[a.id] = a
          setAgents(map)
        }
      } catch {}
    }

    return () => {
      closed = true
      clearInterval(pollId)
      es?.close()
    }
  }, [])

  const postAgent = async (endpoint: string, body: Record<string, unknown>) => {
    for (const base of getApiCandidates()) {
      try {
        const res = await fetch(`${base}${endpoint}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(4000),
        })
        if (res.ok) return await res.json()
      } catch {}
    }
    return null
  }

  const activeMeta = AGENT_TABS.find((t) => t.id === selectedId) || AGENT_TABS[0]
  const activeAgent: AgentState | undefined = agents[selectedId]
  const connectPrompt = buildConnectPrompt(selectedId, activeMeta.name, serverOrigin)

  // Auto-close the Connect AI prompt view as soon as a live run or approval arrives
  useEffect(() => {
    if (showConnect && activeAgent && (activeAgent.state === 'running' || activeAgent.state === 'approval' || activeAgent.state === 'waiting')) {
      setShowConnect(false)
    }
  }, [showConnect, activeAgent?.state, activeAgent?.updatedAt])

  const copyConnectPrompt = async () => {
    try {
      await navigator.clipboard?.writeText(connectPrompt)
    } catch {}
    await postAgent('/api/clipboard', { text: connectPrompt })
    setCopiedPrompt(true)
    setTimeout(() => setCopiedPrompt(false), 1800)
  }

  const runDemoSequence = async () => {
    setShowConnect(false)
    await postAgent('/api/agents', {
      agent: selectedId,
      action: 'begin',
      title: `${activeMeta.name} · Build & Verify`,
      runId: String(Date.now()).slice(-4),
      steps: [
        { label: 'Inspect workspace & dependencies', status: 'Scanning' },
        { label: 'Apply code changes', status: 'Pending' },
        { label: 'Run verification & confirm deploy', status: 'Pending' },
      ],
    })
    setTimeout(() => {
      void postAgent('/api/agents', {
        agent: selectedId,
        action: 'log',
        stepIndex: 0,
        message: 'Read project config & registry',
        path: 'components/tactile/registry.tsx',
      })
    }, 600)
    setTimeout(() => {
      void postAgent('/api/agents', {
        agent: selectedId,
        action: 'step',
        index: 1,
        status: 'Editing',
        progress: 0.45,
      })
    }, 1500)
    setTimeout(() => {
      void postAgent('/api/agents', {
        agent: selectedId,
        action: 'confirm',
        message: `Allow ${activeMeta.name} to run production build?`,
        choices: ['Approve', 'Deny'],
      })
    }, 2500)
  }

  const sendReply = async (value: string) => {
    const clean = value.trim()
    if (!clean) return
    setCustomInput('')
    setShowCustomEntry(false)
    await postAgent('/api/agents/reply', { agent: selectedId, action: 'answer', value: clean })
  }

  const now = tick ? Date.now() : Date.now()
  const totalElapsed =
    activeAgent?.startedAt && activeAgent.state !== 'idle'
      ? formatElapsed(now - activeAgent.startedAt)
      : '0s'
  const pct = Math.round((activeAgent?.progress ?? 0) * 100)

  return (
    <Widget className="flex flex-col px-[20px] pb-[18px] pt-[18px]">
      {/* Header + Agent Switcher */}
      <div className="flex items-center justify-between gap-[10px]">
        <div className="flex items-center gap-[8px]">
          <div className="flex size-[36px] shrink-0 items-center justify-center rounded-full bg-white/[0.06]">
            <Bot className="size-[18px]" style={{ color: activeMeta.color }} />
          </div>
          <div>
            <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-white/40">AI Waypoints</div>
            <div className="text-[17px] font-bold leading-tight text-white">Agents</div>
          </div>
        </div>

        <div className="flex items-center gap-[6px]">
          <button
            type="button"
            onClick={() => setShowConnect((v) => !v)}
            className={cn(
              'flex h-[34px] items-center gap-[6px] rounded-full px-[12px] text-[12px] font-bold transition-colors',
              showConnect ? 'bg-[#46d4bb] text-[#071c18]' : 'bg-white/[0.07] text-white/85 hover:bg-white/[0.14]',
            )}
          >
            <Link2 className="size-[13px]" />
            Connect AI
          </button>
          {activeAgent && activeAgent.state !== 'idle' && (
            <button
              type="button"
              aria-label="Reset agent run"
              onClick={() => void postAgent('/api/agents/reply', { agent: selectedId, action: 'reset' })}
              className="flex size-[34px] items-center justify-center rounded-full bg-white/[0.06] text-white/60 hover:bg-white/[0.12] hover:text-white"
            >
              <RotateCcw className="size-[14px]" />
            </button>
          )}
        </div>
      </div>

      {/* Agent Selector Pills */}
      <div className="mt-[10px] grid grid-cols-3 gap-[6px] rounded-[14px] bg-white/[0.035] p-[4px]">
        {AGENT_TABS.map((tab) => {
          const st = agents[tab.id]?.state || 'idle'
          const active = selectedId === tab.id
          const dotColor =
            st === 'running'
              ? tab.color
              : st === 'waiting' || st === 'approval'
                ? '#f2b53a'
                : st === 'done'
                  ? '#3fd07a'
                  : st === 'failed'
                    ? '#f0504f'
                    : 'rgba(255,255,255,0.2)'
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSelectedId(tab.id)}
              className={cn(
                'flex h-[34px] items-center justify-center gap-[6px] rounded-[10px] px-[8px] text-[12px] font-bold transition-colors',
                active ? 'bg-[#1f222d] text-white shadow-sm' : 'text-white/55 hover:text-white/85',
              )}
            >
              <span
                className={cn('size-[7px] shrink-0 rounded-full', st === 'running' && 'animate-pulse')}
                style={{ background: dotColor }}
              />
              <span className="truncate">{tab.name}</span>
            </button>
          )
        })}
      </div>

      {/* Connect AI Prompt View */}
      {showConnect ? (
        <div className="tc-noscroll mt-[12px] flex min-h-0 flex-1 flex-col gap-[10px] overflow-y-auto rounded-[16px] border border-white/10 bg-[#171922] p-[14px]">
          <div className="flex items-center justify-between gap-[8px]">
            <div>
              <div className="text-[13px] font-bold text-white">Connect {activeMeta.name}</div>
              <div className="text-[11px] text-white/50">
                Copy and paste this prompt into {activeMeta.name} so it streams live waypoints here.
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowConnect(false)}
              className="flex size-[28px] shrink-0 items-center justify-center rounded-full bg-white/[0.06] text-white/60 hover:text-white"
            >
              <X className="size-[14px]" />
            </button>
          </div>

          <pre className="tc-scrollbar max-h-[170px] overflow-auto whitespace-pre-wrap rounded-[12px] border border-white/[0.07] bg-black/45 p-[10px] font-mono text-[11px] leading-relaxed text-white/85">
            {connectPrompt}
          </pre>

          <div className="mt-auto flex items-center gap-[8px]">
            <button
              type="button"
              onClick={() => void copyConnectPrompt()}
              className="flex h-[38px] flex-1 items-center justify-center gap-[6px] rounded-[11px] bg-[#46d4bb] text-[12px] font-bold text-[#071c18] active:scale-[0.98]"
            >
              {copiedPrompt ? <Check className="size-[14px]" /> : <Copy className="size-[14px]" />}
              {copiedPrompt ? 'Copied to Clipboard' : 'Copy Connect Prompt'}
            </button>
            <button
              type="button"
              onClick={() => void runDemoSequence()}
              className="flex h-[38px] shrink-0 items-center gap-[6px] rounded-[11px] bg-white/[0.08] px-[12px] text-[12px] font-semibold text-white/85 hover:bg-white/[0.14]"
            >
              <Sparkles className="size-[13px] text-[#f2b53a]" />
              Try Demo
            </button>
          </div>
        </div>
      ) : !activeAgent || activeAgent.state === 'idle' || activeAgent.steps.length === 0 ? (
        /* Idle / Ready to Connect State */
        <div className="mt-[12px] flex min-h-0 flex-1 flex-col items-center justify-center gap-[12px] rounded-[18px] border border-dashed border-white/10 bg-white/[0.02] p-[20px] text-center">
          <div
            className="flex size-[48px] items-center justify-center rounded-full bg-white/[0.05]"
            style={{ color: activeMeta.color }}
          >
            <Bot className="size-[24px]" />
          </div>
          <div>
            <div className="text-[16px] font-bold text-white">{activeMeta.name} is idle</div>
            <div className="mt-[4px] max-w-[280px] text-[12px] text-white/45">
              Tap Connect AI to copy the bridge prompt and send it to {activeMeta.name}, or run a live demo.
            </div>
          </div>
          <div className="flex items-center gap-[8px]">
            <button
              type="button"
              onClick={() => setShowConnect(true)}
              className="flex h-[38px] items-center gap-[6px] rounded-[12px] px-[16px] text-[12px] font-bold text-[#071c18]"
              style={{ background: activeMeta.color }}
            >
              <Link2 className="size-[14px]" />
              Connect {activeMeta.name}
            </button>
            <button
              type="button"
              onClick={() => void runDemoSequence()}
              className="flex h-[38px] items-center gap-[6px] rounded-[12px] bg-white/[0.07] px-[14px] text-[12px] font-semibold text-white/80 hover:bg-white/[0.14]"
            >
              <Play className="size-[13px]" />
              Demo Run
            </button>
          </div>
        </div>
      ) : (
        /* Waypoints Progress Run UI */
        <div className="mt-[12px] flex min-h-0 flex-1 flex-col rounded-[18px] border border-white/[0.08] bg-[#17181f] p-[14px]">
          {/* Waypoints Header + Progress Bar */}
          <div className="flex items-center justify-between gap-[8px]">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-[6px]">
                <span className="truncate text-[14px] font-bold text-white">{activeAgent.title}</span>
                {activeAgent.runId && (
                  <span className="shrink-0 rounded-[6px] bg-white/[0.07] px-[6px] py-[2px] font-mono text-[10px] text-white/55">
                    #{activeAgent.runId}
                  </span>
                )}
              </div>
              <div className="mt-[2px] flex items-center gap-[8px] text-[11px] text-white/45">
                <span className="capitalize">{activeAgent.state}</span>
                <span>·</span>
                <span className="tabular-nums">{totalElapsed}</span>
                <span>·</span>
                <span className="tabular-nums">{pct}%</span>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-[6px]">
              {activeAgent.state === 'stopped' ? (
                <button
                  type="button"
                  onClick={() => void postAgent('/api/agents/reply', { agent: selectedId, action: 'resume' })}
                  className="flex h-[30px] items-center gap-[4px] rounded-[9px] bg-[#46d4bb] px-[10px] text-[11px] font-bold text-[#071c18]"
                >
                  <Play className="size-[11px]" /> Resume
                </button>
              ) : activeAgent.state !== 'done' ? (
                <button
                  type="button"
                  onClick={() => void postAgent('/api/agents/reply', { agent: selectedId, action: 'stop' })}
                  className="flex h-[30px] items-center gap-[4px] rounded-[9px] bg-white/[0.08] px-[10px] text-[11px] font-semibold text-white/80 hover:bg-[#f0504f]/20 hover:text-[#ff8786]"
                >
                  <Square className="size-[10px] fill-current" /> Stop
                </button>
              ) : null}
            </div>
          </div>

          <div className="mt-[10px] h-[4px] w-full overflow-hidden rounded-full bg-white/[0.07]">
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{
                width: `${pct}%`,
                background:
                  activeAgent.state === 'failed'
                    ? '#f0504f'
                    : activeAgent.state === 'done'
                      ? '#3fd07a'
                      : activeMeta.color,
              }}
            />
          </div>

          {/* Waypoints Vertical Steps List */}
          <div className="tc-noscroll mt-[12px] flex min-h-0 flex-1 flex-col gap-[4px] overflow-y-auto pr-[2px]">
            {activeAgent.steps.map((step, idx) => {
              const isDone = step.status === 'done'
              const isActive = step.status === 'active'
              const isFailed = step.status === 'failed'
              const isCollapsed = collapsedSteps[`${selectedId}-${idx}`] ?? isDone
              const hasLogs = step.logs.length > 0
              const stepAge =
                step.startedAt && !step.endedAt && activeAgent.state !== 'stopped'
                  ? `${Math.max(0, Math.floor((now - step.startedAt) / 1000))}s`
                  : step.startedAt && step.endedAt
                    ? `${Math.max(0, Math.floor((step.endedAt - step.startedAt) / 1000))}s`
                    : ''

              return (
                <div key={step.id} className="relative flex flex-col">
                  <button
                    type="button"
                    onClick={() =>
                      hasLogs &&
                      setCollapsedSteps((prev) => ({
                        ...prev,
                        [`${selectedId}-${idx}`]: !isCollapsed,
                      }))
                    }
                    className="flex items-center gap-[10px] rounded-[10px] px-[6px] py-[6px] text-left hover:bg-white/[0.03]"
                  >
                    {/* Waypoint Node */}
                    <span
                      className={cn(
                        'flex size-[20px] shrink-0 items-center justify-center rounded-full border text-[10px] font-bold',
                        isDone
                          ? 'border-[#3fd07a]/40 bg-[#3fd07a]/15 text-[#3fd07a]'
                          : isFailed
                            ? 'border-[#f0504f]/50 bg-[#f0504f]/15 text-[#f0504f]'
                            : isActive
                              ? 'animate-pulse border-transparent text-[#071c18]'
                              : 'border-white/20 bg-transparent text-white/35',
                      )}
                      style={isActive ? { background: activeMeta.color } : undefined}
                    >
                      {isDone ? <Check className="size-[11px]" /> : isFailed ? '!' : idx + 1}
                    </span>

                    <span
                      className={cn(
                        'min-w-0 flex-1 truncate text-[13px] font-semibold',
                        isDone ? 'text-white/60' : isActive ? 'text-white' : 'text-white/40',
                      )}
                    >
                      {step.label}
                    </span>

                    {step.statusText && isActive && (
                      <span className="shrink-0 text-[11px] font-medium" style={{ color: activeMeta.color }}>
                        {step.statusText}
                      </span>
                    )}
                    {stepAge && <span className="shrink-0 font-mono text-[11px] text-white/35">{stepAge}</span>}
                    {hasLogs && (
                      <span className="shrink-0 text-white/35">
                        {isCollapsed ? <ChevronRight className="size-[13px]" /> : <ChevronDown className="size-[13px]" />}
                      </span>
                    )}
                  </button>

                  {hasLogs && !isCollapsed && (
                    <div className="ml-[16px] flex flex-col gap-[4px] border-l border-white/10 pl-[14px] pb-[6px]">
                      {step.logs.map((lg, lIdx) => (
                        <div key={`${lg.ts}-${lIdx}`} className="flex items-center justify-between gap-[8px] text-[12px]">
                          <span className="truncate text-white/70">{lg.message}</span>
                          {lg.path && (
                            <span className="shrink-0 rounded-[5px] bg-white/[0.06] px-[6px] py-[1px] font-mono text-[10px] text-white/45">
                              {lg.path}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )
            })}
          </div>

          {/* Inline Approval / Question Bubble */}
          {activeAgent.query && (
            <div className="mt-[10px] rounded-[14px] border border-[#f2b53a]/45 bg-[#2a2210] p-[12px]">
              <div className="text-[13px] font-bold text-white">{activeAgent.query.message}</div>
              {showCustomEntry ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault()
                    void sendReply(customInput)
                  }}
                  className="mt-[8px] flex gap-[6px]"
                >
                  <input
                    value={customInput}
                    onChange={(e) => setCustomInput(e.target.value)}
                    placeholder="Type your reply…"
                    autoFocus
                    className="h-[34px] min-w-0 flex-1 rounded-[9px] bg-black/40 px-[10px] text-[12px] text-white outline-none"
                  />
                  <button
                    type="submit"
                    className="h-[34px] rounded-[9px] bg-[#46d4bb] px-[12px] text-[12px] font-bold text-[#071c18]"
                  >
                    Send
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowCustomEntry(false)}
                    className="h-[34px] rounded-[9px] bg-white/[0.08] px-[10px] text-[11px] font-semibold text-white/70"
                  >
                    Back
                  </button>
                </form>
              ) : (
                <div className="mt-[8px] flex flex-wrap items-center gap-[6px]">
                  {activeAgent.query.choices.map((ch, idx) => (
                    <button
                      key={ch}
                      type="button"
                      onClick={() => void sendReply(ch)}
                      className={cn(
                        'h-[32px] rounded-[9px] px-[12px] text-[12px] font-bold',
                        idx === 0
                          ? 'bg-[#46d4bb] text-[#071c18]'
                          : 'bg-white/[0.08] text-white/85 hover:bg-white/[0.15]',
                      )}
                    >
                      {ch}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setShowCustomEntry(true)}
                    className="h-[32px] rounded-[9px] bg-white/[0.06] px-[10px] text-[11px] font-semibold text-white/70 hover:text-white"
                  >
                    Other…
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Status Notice Banner (failed / offline / busy / stopped / done) */}
          {activeAgent.notice && (
            <div
              className={cn(
                'mt-[10px] flex items-center justify-between gap-[8px] rounded-[12px] border px-[12px] py-[8px] text-[12px]',
                activeAgent.state === 'failed'
                  ? 'border-[#f0504f]/40 bg-[#f0504f]/10 text-[#ff8a8a]'
                  : activeAgent.state === 'done'
                    ? 'border-[#3fd07a]/35 bg-[#3fd07a]/10 text-[#3fd07a]'
                    : 'border-white/10 bg-white/[0.04] text-white/75',
              )}
            >
              <span className="flex min-w-0 items-center gap-[6px] truncate font-medium">
                {activeAgent.state === 'offline' ? (
                  <WifiOff className="size-[13px] shrink-0" />
                ) : activeAgent.state === 'stopped' ? (
                  <Pause className="size-[13px] shrink-0" />
                ) : activeAgent.state === 'done' ? (
                  <Check className="size-[13px] shrink-0" />
                ) : (
                  <AlertCircle className="size-[13px] shrink-0" />
                )}
                <span className="truncate">{activeAgent.notice}</span>
              </span>
              {activeAgent.state === 'failed' && (
                <button
                  type="button"
                  onClick={() => void postAgent('/api/agents/reply', { agent: selectedId, action: 'retry' })}
                  className="shrink-0 rounded-[8px] bg-white/10 px-[9px] py-[4px] text-[11px] font-bold text-white hover:bg-white/20"
                >
                  Retry
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </Widget>
  )
}
