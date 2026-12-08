'use client'

import { useEffect, useState } from 'react'
import {
  Bot,
  Check,
  Copy,
  Link2,
  Play,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react'
import { getApiBase, getApiCandidates } from '@/lib/api'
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
  const cliLine =
    agentId === 'antigravity'
      ? `Stream live JSON events via HTTP POST to ${base}/api/agents (Content-Type: application/json).`
      : `Use your shell tool (Windows PowerShell: Invoke-RestMethod -Uri "${base}/api/agents" -Method Post -ContentType "application/json" -Body '<JSON>' | Bash/macOS/Linux: curl -sS -X POST "${base}/api/agents" -H "Content-Type: application/json" -d '<JSON>').`

  return `STANDING RULE — TACTILE AGENTS CONTROL PANEL (${agentName}):
You are live-connected to my TACTILE panel as agent "${agentId}" at ${base}/api/agents.
For EVERY task or request I send you, automatically stream detailed live progress — never wait for me to ask, and ALWAYS use "agent":"${agentId}" (never another agent's ID):

${cliLine}

1. Start immediately when beginning a task:
   {"agent":"${agentId}","action":"begin","title":"<short task title>","steps":["Inspect files","Implement changes","Verify & finish"]}
2. Stream detailed child-node logs on every file read, edit, command, or test:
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

export function AgentsWidget() {
  const [agents, setAgents] = useState<Record<string, AgentState>>({})
  const [selectedId, setSelectedId] = useState<AgentId>('antigravity')
  const [showConnect, setShowConnect] = useState(false)
  const [copiedPrompt, setCopiedPrompt] = useState(false)
  const [ruleStatus, setRuleStatus] = useState<{ installed: Record<string, boolean>; paths: Record<string, string> }>({
    installed: {},
    paths: {},
  })
  const [installingRule, setInstallingRule] = useState(false)
  const [ruleError, setRuleError] = useState('')

  const serverOrigin =
    typeof window !== 'undefined' && window.location.origin.startsWith('http')
      ? window.location.origin
      : 'http://127.0.0.1:3000'

  useEffect(() => {
    let closed = false
    let es: EventSource | null = null
    let lastHash = ''
    const base = getApiBase()

    const applyList = (list: AgentState[]) => {
      const hash = JSON.stringify(list)
      if (hash === lastHash) return
      lastHash = hash
      const map: Record<string, AgentState> = {}
      for (const a of list) map[a.id] = a
      setAgents(map)
    }

    const loadInitial = async () => {
      for (const candidate of getApiCandidates()) {
        try {
          const res = await fetch(`${candidate}/api/agents`, { cache: 'no-store', signal: AbortSignal.timeout(4000) })
          if (!res.ok) continue
          const data = await res.json()
          if (!closed && Array.isArray(data?.agents)) {
            applyList(data.agents as AgentState[])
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
          applyList(data.agents as AgentState[])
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
    if (
      showConnect &&
      activeAgent &&
      (activeAgent.state === 'running' || activeAgent.state === 'approval' || activeAgent.state === 'waiting')
    ) {
      setShowConnect(false)
    }
  }, [showConnect, activeAgent?.state, activeAgent?.updatedAt])

  // Fetch permanent rule installation status when Connect AI opens
  useEffect(() => {
    if (!showConnect) return
    let cancelled = false
    const loadSetup = async () => {
      for (const candidate of getApiCandidates()) {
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
        detail: 'Checked registered widget definitions and order',
        kind: 'read',
      })
    }, 650)
    setTimeout(() => {
      void postAgent('/api/agents', {
        agent: selectedId,
        action: 'progress',
        progress: 0.25,
      })
    }, 1150)
    setTimeout(() => {
      void postAgent('/api/agents', {
        agent: selectedId,
        action: 'step',
        index: 1,
        status: 'Editing',
        progress: 0.45,
      })
    }, 1750)
    setTimeout(() => {
      void postAgent('/api/agents', {
        agent: selectedId,
        action: 'log',
        stepIndex: 1,
        message: 'Updated Waypoints animation engine',
        path: 'waypoints-card.tsx',
        detail: 'Added pulsing child nodes, kind badges & timestamps',
        kind: 'edit',
      })
    }, 2400)
    setTimeout(() => {
      void postAgent('/api/agents', {
        agent: selectedId,
        action: 'confirm',
        message: `Allow ${activeMeta.name} to run production build?`,
        choices: ['Approve', 'Deny'],
      })
    }, 3200)
  }

  const handleWaypointAction = async (
    action: 'answer' | 'stop' | 'resume' | 'retry' | 'restart',
    value?: string,
  ) => {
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
                  <span>Permanent Auto-Setup</span>
                  {ruleStatus.installed[selectedId] && (
                    <span className="rounded-full bg-[#3fd07a]/20 px-[7px] py-[1px] text-[10px] font-semibold text-[#3fd07a]">
                      Installed ✓
                    </span>
                  )}
                </div>
                <div className="mt-[2px] text-[11px] text-white/50">
                  Configures Antigravity, Claude Code &amp; Codex globally (
                  <code className="font-mono text-white/75">
                    {ruleStatus.paths[selectedId] ||
                      (selectedId === 'claude'
                        ? '~/.claude/CLAUDE.md'
                        : selectedId === 'codex'
                          ? '~/.codex/AGENTS.md'
                          : '~/.gemini/GEMINI.md')}
                  </code>
                  ) so every new chat auto-connects.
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
                  : ruleStatus.installed[selectedId]
                    ? 'Update All'
                    : 'Install All'}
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
        /* Animated Waypoints Card */
        <div className="tc-noscroll mt-[12px] min-h-0 flex-1 overflow-y-auto">
          <WaypointsCard agent={activeAgent} onAction={handleWaypointAction} />
        </div>
      )}
    </Widget>
  )
}
