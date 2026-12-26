'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Bot,
  Check,
  Copy,
  Link2,
  Play,
  RefreshCw,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react'
import { getApiBase, getApiCandidates, withAuthToken } from '@/lib/api'
import { cn } from '@/lib/utils'
import { Widget } from '../../ui'
import { WaypointsCard, type WaypointsAgentState } from './waypoints-card'

type AgentId = 'antigravity' | 'claude' | 'codex'
type AgentState = WaypointsAgentState

const AGENT_TABS: Array<{ id: AgentId; name: string; color: string }> = [
  { id: 'antigravity', name: 'Antigravity', color: '#46d4bb' },
  { id: 'claude', name: 'Claude Code', color: '#e8825a' },
  { id: 'codex', name: 'Codex', color: '#53a6ff' },
]

function buildConnectPrompt(agentId: AgentId, agentName: string, serverUrl: string): string {
  const base = serverUrl || 'http://127.0.0.1:3000'
  const cliLine = `Use your shell/command tool to POST JSON to ${base}/api/agents (Windows PowerShell: Invoke-RestMethod -Uri "${base}/api/agents" -Method Post -ContentType "application/json" -Body '<JSON>' | Bash/macOS/Linux: curl -sS -X POST "${base}/api/agents" -H "Content-Type: application/json" -d '<JSON>').`

  return `STANDING RULE — TACTILE AGENTS CONTROL PANEL (${agentName}):
You are live-connected to my TACTILE panel as agent "${agentId}" at ${base}/api/agents.
For EVERY task or request I send you, automatically stream detailed live progress — never wait for me to ask, and ALWAYS use "agent":"${agentId}" (never another agent's ID):

${cliLine}

1. Start immediately when beginning a task:
   {"agent":"${agentId}","action":"begin","title":"<short task title>","steps":["Inspect files","Implement changes","Verify & finish"]}
2. REQUIRED child branches — stream \`log\` on EVERY file read, edit, command, or test BEFORE advancing steps or finishing:
   {"agent":"${agentId}","action":"log","message":"Updated layout","path":"src/app.tsx","detail":"Added @container responsive grid","kind":"edit"}
   (kind: "read" | "edit" | "cmd" | "test" | "info")
3. Update overall progress smoothly (0.0 to 1.0):
   {"agent":"${agentId}","action":"progress","progress":0.35}
4. Advance step when moving to the next phase:
   {"agent":"${agentId}","action":"step","index":1,"status":"Editing","progress":0.5}
5. Ask for approval or choice before risky/uncertain actions:
   {"agent":"${agentId}","action":"confirm","message":"Allow running deploy?","choices":["Approve","Deny"]}
   Then poll GET ${base}/api/agents/reply?agent=${agentId} every 2s until {"hasReply":true,"value":"..."} returns.
6. Always finish before your final reply:
   {"agent":"${agentId}","action":"done","message":"All checks passed"}
   (Or {"agent":"${agentId}","action":"fail","message":"Error summary"} if blocked.)`
}

function tabStatusBadge(agent?: AgentState): string | null {
  if (!agent || agent.state === 'idle') return null
  if (agent.state === 'running') {
    const pct = Math.round((agent.progress || 0) * 100)
    return `${pct}%`
  }
  if (agent.state === 'waiting' || agent.state === 'approval') return 'Ask'
  if (agent.state === 'done') return 'Done'
  if (agent.state === 'failed') return 'Err'
  if (agent.state === 'stopped') return 'Stop'
  return agent.state
}

export function AgentsWidget() {
  const [agents, setAgents] = useState<Record<string, AgentState>>({})
  const [selectedId, setSelectedId] = useState<AgentId>(() => {
    if (typeof window !== 'undefined') {
      const saved = window.sessionStorage.getItem('tactile-agents-tab')
      if (saved === 'antigravity' || saved === 'claude' || saved === 'codex') return saved
    }
    return 'antigravity'
  })
  const [showConnect, setShowConnect] = useState(false)
  const [copiedPrompt, setCopiedPrompt] = useState(false)
  const [sseStatus, setSseStatus] = useState<'connecting' | 'live' | 'reconnecting'>('connecting')
  const [refreshing, setRefreshing] = useState(false)
  const [ruleStatus, setRuleStatus] = useState<{ installed: Record<string, boolean>; paths: Record<string, string> }>({
    installed: {},
    paths: {},
  })
  const [installingRule, setInstallingRule] = useState(false)
  const [ruleError, setRuleError] = useState('')

  const demoTimersRef = useRef<Array<ReturnType<typeof setTimeout>>>([])
  const demoRunRef = useRef<{ agentId: AgentId; runId: string } | null>(null)
  const autoPickedRef = useRef(false)
  const apiBaseRef = useRef<string | null>(null)
  const lastHashRef = useRef('')
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const autoScrollRef = useRef(true)

  const clearDemoTimers = useCallback(() => {
    for (const t of demoTimersRef.current) clearTimeout(t)
    demoTimersRef.current = []
    demoRunRef.current = null
  }, [])

  useEffect(() => {
    try {
      window.sessionStorage.setItem('tactile-agents-tab', selectedId)
    } catch {}
  }, [selectedId])

  const serverOrigin = 'http://127.0.0.1:3000'

  const applyList = useCallback((list: AgentState[]) => {
    const hash = JSON.stringify(list)
    if (hash === lastHashRef.current) return
    lastHashRef.current = hash
    const map: Record<string, AgentState> = {}
    for (const a of list) map[a.id] = a
    setAgents(map)

    // Cancel demo timers if a real external run replaced the demo runId
    const activeDemo = demoRunRef.current
    if (activeDemo) {
      const target = map[activeDemo.agentId]
      if (target && target.runId && target.runId !== activeDemo.runId) {
        clearDemoTimers()
      }
    }

    // On first load, jump to an actively running/waiting agent if current tab is idle
    if (!autoPickedRef.current) {
      autoPickedRef.current = true
      const current = map[selectedId]
      if (!current || current.state === 'idle' || current.steps.length === 0) {
        const busy = list.find((a) => a.state === 'running' || a.state === 'approval' || a.state === 'waiting')
        if (busy && (busy.id === 'antigravity' || busy.id === 'claude' || busy.id === 'codex')) {
          setSelectedId(busy.id)
        }
      }
    }
  }, [clearDemoTimers, selectedId])

  const loadSnapshot = useCallback(async (manual = false) => {
    if (manual) setRefreshing(true)
    const bases = apiBaseRef.current !== null ? [apiBaseRef.current, ...getApiCandidates()] : getApiCandidates()
    for (const candidate of bases) {
      try {
        const res = await fetch(`${candidate}/api/agents`, { cache: 'no-store', signal: AbortSignal.timeout(4000) })
        if (!res.ok) continue
        const data = await res.json()
        apiBaseRef.current = candidate
        if (Array.isArray(data?.agents)) {
          applyList(data.agents as AgentState[])
        }
        break
      } catch {}
    }
    if (manual) setTimeout(() => setRefreshing(false), 300)
  }, [applyList])

  useEffect(() => {
    let closed = false
    let es: EventSource | null = null
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null
    let backoffMs = 1000

    let candidateIdx = 0
    const connectSse = () => {
      if (closed) return
      const candidates = getApiCandidates()
      const base = apiBaseRef.current ?? candidates[candidateIdx % candidates.length] ?? getApiBase()
      setSseStatus((prev) => (prev === 'live' ? 'live' : 'connecting'))
      es = new EventSource(withAuthToken(`${base}/api/agents/stream`))
      es.onopen = () => {
        if (closed) return
        apiBaseRef.current = base
        backoffMs = 1000
        setSseStatus('live')
      }
      es.onmessage = (ev) => {
        try {
          const data = JSON.parse(ev.data)
          if (!closed && Array.isArray(data?.agents)) {
            applyList(data.agents as AgentState[])
          }
        } catch {}
      }
      es.onerror = () => {
        if (closed) return
        es?.close()
        es = null
        apiBaseRef.current = null
        candidateIdx += 1
        setSseStatus('reconnecting')
        if (reconnectTimer) clearTimeout(reconnectTimer)
        reconnectTimer = setTimeout(() => {
          void loadSnapshot()
          connectSse()
        }, backoffMs)
        backoffMs = Math.min(5000, backoffMs + 1000)
      }
    }

    void loadSnapshot().then(() => {
      if (!closed && (!es || es.readyState === EventSource.CLOSED)) {
        connectSse()
      }
    })

    const pollId = setInterval(() => {
      if (!document.hidden && (!es || es.readyState !== EventSource.OPEN)) void loadSnapshot()
    }, 5000)

    const onVisible = () => {
      if (!document.hidden) {
        void loadSnapshot()
        if (!es || es.readyState === EventSource.CLOSED) {
          connectSse()
        }
      }
    }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', onVisible)

    return () => {
      closed = true
      clearDemoTimers()
      clearInterval(pollId)
      if (reconnectTimer) clearTimeout(reconnectTimer)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', onVisible)
      es?.close()
    }
  }, [applyList, clearDemoTimers, loadSnapshot])

  const postAgent = async (endpoint: string, body: Record<string, unknown>) => {
    const bases = apiBaseRef.current !== null ? [apiBaseRef.current, ...getApiCandidates()] : getApiCandidates()
    for (const base of bases) {
      try {
        const res = await fetch(`${base}${endpoint}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(4000),
        })
        if (res.ok) {
          apiBaseRef.current = base
          return await res.json()
        }
      } catch {}
    }
    return null
  }

  const activeMeta = AGENT_TABS.find((t) => t.id === selectedId) || AGENT_TABS[0]
  const activeAgent: AgentState | undefined = agents[selectedId]
  const connectPrompt = buildConnectPrompt(selectedId, activeMeta.name, serverOrigin)

  useEffect(() => {
    autoScrollRef.current = true
  }, [selectedId])

  useEffect(() => {
    if (showConnect || !autoScrollRef.current) return
    const id = requestAnimationFrame(() => {
      const el = scrollRef.current
      if (el && autoScrollRef.current) {
        el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })
      }
    })
    return () => cancelAnimationFrame(id)
  }, [showConnect, selectedId, activeAgent?.updatedAt, activeAgent?.currentStep, activeAgent?.state])

  // Auto-close the Connect AI prompt view when a live run or approval arrives
  useEffect(() => {
    if (
      showConnect &&
      activeAgent &&
      (activeAgent.state === 'running' || activeAgent.state === 'approval' || activeAgent.state === 'waiting')
    ) {
      setShowConnect(false)
    }
  }, [showConnect, activeAgent?.state, activeAgent?.updatedAt])

  // Fetch permanent rule installation status on mount and when Connect AI opens
  useEffect(() => {
    let cancelled = false
    const loadSetup = async () => {
      const bases = apiBaseRef.current !== null ? [apiBaseRef.current, ...getApiCandidates()] : getApiCandidates()
      for (const candidate of bases) {
        try {
          const res = await fetch(`${candidate}/api/agents/setup`, { cache: 'no-store', signal: AbortSignal.timeout(3000) })
          if (!res.ok) continue
          const data = await res.json()
          if (!cancelled && data?.ok) {
            setRuleStatus({ installed: data.installed || {}, paths: data.paths || {} })
          }
          return
        } catch {}
      }
    }
    void loadSetup()
    return () => {
      cancelled = true
    }
  }, [showConnect])

  const installPermanentRule = async () => {
    setInstallingRule(true)
    setRuleError('')
    const res = await postAgent('/api/agents/setup', { agent: 'all', serverUrl: serverOrigin })
    if (res?.ok) {
      setRuleStatus({ installed: res.installed || {}, paths: res.paths || {} })
    } else {
      setRuleError('Could not reach /api/agents/setup — restart TACTILE server.')
    }
    setInstallingRule(false)
  }

  const copyConnectPrompt = async () => {
    let copied = false
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(connectPrompt)
        copied = true
      }
    } catch {}
    const hostRes = await postAgent('/api/clipboard', { text: connectPrompt })
    if (hostRes) copied = true
    if (copied) {
      setCopiedPrompt(true)
      setTimeout(() => setCopiedPrompt(false), 1800)
    }
  }

  const runDemoSequence = async () => {
    clearDemoTimers()
    setShowConnect(false)
    const targetId = selectedId
    const runId = `demo-${String(Date.now()).slice(-4)}`
    demoRunRef.current = { agentId: targetId, runId }

    await postAgent('/api/agents', {
      agent: targetId,
      action: 'begin',
      title: `${activeMeta.name} · Build & Verify`,
      runId,
      steps: [
        { label: 'Inspect workspace & dependencies', status: 'Scanning' },
        { label: 'Apply code changes', status: 'Pending' },
        { label: 'Run verification & confirm deploy', status: 'Pending' },
      ],
    })

    const schedule = (ms: number, fn: () => void) => {
      const t = setTimeout(() => {
        if (demoRunRef.current?.runId !== runId) return
        fn()
      }, ms)
      demoTimersRef.current.push(t)
    }

    schedule(650, () => {
      void postAgent('/api/agents', {
        agent: targetId,
        action: 'log',
        stepIndex: 0,
        message: 'Read project config & registry',
        path: 'components/tactile/registry.tsx',
        detail: 'Checked registered widget definitions and order',
        kind: 'read',
      })
    })
    schedule(1150, () => {
      void postAgent('/api/agents', {
        agent: targetId,
        action: 'progress',
        progress: 0.28,
      })
    })
    schedule(1750, () => {
      void postAgent('/api/agents', {
        agent: targetId,
        action: 'step',
        index: 1,
        status: 'Editing',
        progress: 0.5,
      })
    })
    schedule(2400, () => {
      void postAgent('/api/agents', {
        agent: targetId,
        action: 'log',
        stepIndex: 1,
        message: 'Updated Waypoints animation engine',
        path: 'waypoints-card.tsx',
        detail: 'Added pulsing child nodes, kind badges & timestamps',
        kind: 'edit',
      })
    })
    schedule(3200, () => {
      void postAgent('/api/agents', {
        agent: targetId,
        action: 'confirm',
        message: `Allow ${activeMeta.name} to run production build?`,
        choices: ['Approve', 'Deny'],
      })
      demoRunRef.current = null
    })
  }

  const handleWaypointAction = async (
    action: 'answer' | 'stop' | 'resume' | 'retry' | 'restart',
    value?: string,
  ) => {
    if (action === 'stop' || action === 'restart') {
      clearDemoTimers()
    }
    if (action === 'restart') {
      await postAgent('/api/agents/reply', { agent: selectedId, action: 'reset' })
      return
    }
    await postAgent('/api/agents/reply', {
      agent: selectedId,
      action,
      ...(value ? { value } : {}),
    })
  }

  return (
    <Widget className="flex flex-col p-3.5 sm:px-[20px] sm:pb-[18px] sm:pt-[18px]">
      {/* Header + Agent Switcher */}
      <div className="flex items-center justify-between gap-[10px]">
        <div className="flex items-center gap-[10px]">
          <div className="flex size-[40px] shrink-0 items-center justify-center rounded-full bg-white/[0.06]">
            <Bot className="size-[20px]" style={{ color: activeMeta.color }} />
          </div>
          <div>
            <div className="flex items-center gap-[6px]">
              <span className="text-[11px] font-bold uppercase tracking-[0.16em] text-white/45">AI Waypoints</span>
              <span
                className={cn(
                  'inline-flex items-center gap-[4px] rounded-full px-[7px] py-[2px] text-[10px] font-semibold',
                  sseStatus === 'live'
                    ? 'bg-[#3fd07a]/15 text-[#3fd07a]'
                    : 'bg-[#f2b53a]/15 text-[#f2b53a]',
                )}
              >
                <span className={cn('size-[6px] rounded-full', sseStatus === 'live' ? 'bg-[#3fd07a]' : 'bg-[#f2b53a] animate-pulse')} />
                {sseStatus === 'live' ? 'Live' : 'Syncing'}
              </span>
            </div>
            <div className="text-[18px] font-bold leading-tight text-white">Agents</div>
          </div>
        </div>

        <div className="flex items-center gap-[6px]">
          <button
            type="button"
            aria-label="Refresh agents"
            onClick={() => void loadSnapshot(true)}
            className="flex size-[38px] items-center justify-center rounded-full bg-white/[0.06] text-white/70 hover:bg-white/[0.12] hover:text-white"
          >
            <RefreshCw className={cn('size-[16px]', refreshing && 'animate-spin')} />
          </button>
          <button
            type="button"
            onClick={() => setShowConnect((v) => !v)}
            className={cn(
              'flex h-[38px] items-center gap-[6px] rounded-full px-[14px] text-[13px] font-bold transition-colors',
              showConnect ? 'bg-[#46d4bb] text-[#071c18]' : 'bg-white/[0.07] text-white/90 hover:bg-white/[0.14]',
            )}
          >
            <Link2 className="size-[14px]" />
            Connect AI
          </button>
          {activeAgent && activeAgent.state !== 'idle' && (
            <button
              type="button"
              aria-label="Reset agent run"
              onClick={() => {
                clearDemoTimers()
                void postAgent('/api/agents/reply', { agent: selectedId, action: 'reset' })
              }}
              className="flex size-[38px] items-center justify-center rounded-full bg-white/[0.06] text-white/70 hover:bg-white/[0.12] hover:text-white"
            >
              <RotateCcw className="size-[16px]" />
            </button>
          )}
        </div>
      </div>

      {/* Agent Selector Pills */}
      <div className="mt-[10px] grid grid-cols-3 gap-[6px] rounded-[14px] bg-white/[0.035] p-[4px]">
        {AGENT_TABS.map((tab) => {
          const ag = agents[tab.id]
          const st = ag?.state || 'idle'
          const badge = tabStatusBadge(ag)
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
                'flex h-[40px] items-center justify-center gap-[6px] rounded-[10px] px-[8px] text-[13px] font-bold transition-colors',
                active ? 'bg-[#1f222d] text-white shadow-sm' : 'text-white/60 hover:text-white/90',
              )}
            >
              <span
                className={cn('size-[8px] shrink-0 rounded-full', st === 'running' && 'animate-pulse')}
                style={{ background: dotColor }}
              />
              <span className="truncate">{tab.name}</span>
              {badge && (
                <span className="shrink-0 rounded bg-white/[0.1] px-[5px] py-[1px] font-mono text-[10px] font-semibold text-white/85">
                  {badge}
                </span>
              )}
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
                Paste this prompt at the start of any chat so {activeMeta.name} streams live waypoints.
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

          <pre className="tc-scrollbar max-h-[140px] overflow-auto whitespace-pre-wrap rounded-[12px] border border-white/[0.07] bg-black/45 p-[10px] font-mono text-[11px] leading-relaxed text-white/85">
            {connectPrompt}
          </pre>

          <div className="rounded-[12px] border border-white/[0.08] bg-white/[0.03] p-[10px]">
            <div className="flex items-center justify-between gap-[8px]">
              <div className="min-w-0">
                <div className="flex items-center gap-[6px] text-[12px] font-bold text-white">
                  <span>Auto-Connect Rules</span>
                  <div className="flex items-center gap-[4px]">
                    {AGENT_TABS.map((t) => (
                      <span
                        key={t.id}
                        className={cn(
                          'rounded-full px-[6px] py-[1px] text-[9px] font-semibold',
                          ruleStatus.installed[t.id] ? 'bg-[#3fd07a]/15 text-[#3fd07a]' : 'bg-white/[0.06] text-white/40',
                        )}
                      >
                        {t.id === 'antigravity' ? 'AGY' : t.id === 'claude' ? 'Claude' : 'Codex'} {ruleStatus.installed[t.id] ? '✓' : '·'}
                      </span>
                    ))}
                  </div>
                </div>
                <div className="mt-[3px] text-[11px] text-white/50">
                  Target: <code className="font-mono text-white/75">{ruleStatus.paths[selectedId] || '~/.gemini/GEMINI.md'}</code>
                </div>
                {ruleError && <div className="mt-[4px] text-[11px] font-medium text-[#ff827b]">{ruleError}</div>}
              </div>
              <button
                type="button"
                disabled={installingRule}
                onClick={() => void installPermanentRule()}
                className="shrink-0 rounded-[9px] bg-white/[0.12] px-[10px] py-[6px] text-[11px] font-bold text-white hover:bg-white/[0.2] disabled:opacity-50"
              >
                {installingRule
                  ? 'Setting up…'
                  : AGENT_TABS.every((t) => ruleStatus.installed[t.id])
                    ? 'Sync All 3'
                    : 'Install All 3'}
              </button>
            </div>
          </div>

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
            <div className="flex items-center justify-center gap-[6px]">
              <span className="text-[16px] font-bold text-white">{activeMeta.name} is idle</span>
              {ruleStatus.installed[selectedId] && (
                <span className="rounded-full bg-[#3fd07a]/15 px-[7px] py-[2px] text-[10px] font-semibold text-[#3fd07a]">
                  Auto-linked
                </span>
              )}
            </div>
            <div className="mt-[4px] max-w-[280px] text-[12px] text-white/45">
              {ruleStatus.installed[selectedId]
                ? `Auto-setup is active. Start any task in ${activeMeta.name} and live steps will appear here.`
                : `Tap Connect to link ${activeMeta.name} automatically or run a live demo.`}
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
        /* Animated Waypoints Card (keyed per agent so trail state stays clean) */
        <div
          ref={scrollRef}
          onScroll={(e) => {
            const el = e.currentTarget
            autoScrollRef.current = el.scrollHeight - el.scrollTop - el.clientHeight <= 40
          }}
          className="tc-noscroll mt-[12px] min-h-0 flex-1 overflow-y-auto"
        >
          <WaypointsCard key={selectedId} agent={activeAgent} onAction={handleWaypointAction} />
        </div>
      )}
    </Widget>
  )
}
