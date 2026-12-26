import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pollAgentSessions } from './agent-watcher.mjs'
import { getCorsHeaders } from './security.mjs'

const sseClients = new Set()
const manualBridgeAt = new Map()
let lastPollAt = 0

const AGENT_META = {
  antigravity: { id: 'antigravity', name: 'Antigravity', color: '#46d4bb' },
  claude: { id: 'claude', name: 'Claude Code', color: '#e8825a' },
  codex: { id: 'codex', name: 'Codex', color: '#53a6ff' },
}

function createEmptyAgent(id) {
  const meta = AGENT_META[id] || { id, name: id, color: '#b9bcc4' }
  return {
    id: meta.id,
    name: meta.name,
    color: meta.color,
    connected: false,
    state: 'idle',
    title: '',
    runId: '',
    progress: 0,
    currentStep: 0,
    startedAt: 0,
    notice: '',
    retryAt: 0,
    steps: [],
    query: null,
    lastReply: null,
    updatedAt: 0,
  }
}

const AGENTS_FILE = path.resolve('server/data/agents.json')

const agentsStore = new Map([
  ['antigravity', createEmptyAgent('antigravity')],
  ['claude', createEmptyAgent('claude')],
  ['codex', createEmptyAgent('codex')],
])

try {
  if (fs.existsSync(AGENTS_FILE)) {
    const saved = JSON.parse(fs.readFileSync(AGENTS_FILE, 'utf8') || '{}')
    for (const id of Object.keys(AGENT_META)) {
      if (saved[id] && typeof saved[id] === 'object') {
        agentsStore.set(id, { ...createEmptyAgent(id), ...saved[id] })
      }
    }
  }
} catch {}

let saveTimer = null
function persistAgents(immediate = false) {
  const write = () => {
    try {
      fs.mkdirSync(path.dirname(AGENTS_FILE), { recursive: true })
      const obj = {}
      for (const [k, v] of agentsStore.entries()) obj[k] = v
      fs.writeFileSync(AGENTS_FILE, JSON.stringify(obj, null, 2))
    } catch {}
  }
  if (immediate) {
    if (saveTimer) {
      clearTimeout(saveTimer)
      saveTimer = null
    }
    write()
    return
  }
  if (saveTimer) return
  saveTimer = setTimeout(() => {
    saveTimer = null
    write()
  }, 200)
}

function normalizeAgentId(raw) {
  const clean = String(raw || '').trim().toLowerCase()
  if (!clean) return 'antigravity'
  if (
    clean === 'claude' ||
    clean === 'claude code' ||
    clean === 'claude-code' ||
    clean === 'claude_code' ||
    clean === 'claudecode'
  ) {
    return 'claude'
  }
  if (
    clean === 'codex' ||
    clean === 'codex cli' ||
    clean === 'codex-cli' ||
    clean === 'codex_cli' ||
    clean === 'openai-codex' ||
    clean === 'openai codex'
  ) {
    return 'codex'
  }
  if (clean === 'antigravity' || clean === 'agy' || clean === 'gemini') {
    return 'antigravity'
  }
  if (agentsStore.has(clean)) return clean
  return 'antigravity'
}

function broadcastAgents() {
  const payload = `data: ${JSON.stringify(getAgentsState())}\n\n`
  for (const client of sseClients) {
    try {
      client.write(payload)
    } catch {
      sseClients.delete(client)
    }
  }
}

export function getAgentsState() {
  const now = Date.now()
  if (now - lastPollAt > 1500) {
    lastPollAt = now
    pollAgentSessions({
      agentsStore,
      manualBridgeAt,
      onUpdate: () => persistAgents(false),
    })
  }
  return {
    ok: true,
    agents: Array.from(agentsStore.values()),
  }
}

setInterval(() => {
  if (sseClients.size === 0) return
  lastPollAt = Date.now()
  pollAgentSessions({
    agentsStore,
    manualBridgeAt,
    onUpdate: () => {
      persistAgents(false)
      broadcastAgents()
    },
  })
}, 2000)

export function subscribeAgents(req, res) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    ...getCorsHeaders(req),
  })
  res.write(`data: ${JSON.stringify(getAgentsState())}\n\n`)
  sseClients.add(res)
  const ping = setInterval(() => {
    try { res.write(': ping\n\n') } catch {}
  }, 15000)
  req.on('close', () => {
    clearInterval(ping)
    sseClients.delete(res)
  })
}

function ensureActiveRun(a, now, body = {}) {
  if (a.steps.length === 0) {
    a.title = String(body.title || a.title || 'Live Task')
    a.runId = a.runId || String(now).slice(-4)
    a.startedAt = a.startedAt || now
    a.currentStep = 0
    a.steps = [
      {
        id: '0',
        label: String(body.label || body.status || 'Working'),
        status: 'active',
        statusText: String(body.status || 'Running'),
        startedAt: now,
        endedAt: 0,
        logs: [],
      },
    ]
  }
  if (a.state === 'idle') {
    a.state = 'running'
    a.startedAt = a.startedAt || now
  }
}

export function updateAgentFromBridge(body = {}) {
  const id = normalizeAgentId(body.agent || body.id)
  const a = agentsStore.get(id) || createEmptyAgent(id)
  const action = String(body.action || 'begin').trim().toLowerCase()
  const now = Date.now()
  manualBridgeAt.set(id, now)
  a.connected = true
  a.updatedAt = now

  if (action === 'begin') {
    const rawSteps = Array.isArray(body.steps) && body.steps.length > 0 ? body.steps : ['Working']
    a.title = String(body.title || 'Agent Run')
    a.runId = String(body.runId || body.run || String(now).slice(-4))
    a.steps = rawSteps.map((s, idx) => {
      const spec = typeof s === 'string' ? { label: s } : s || {}
      return {
        id: String(spec.id ?? idx),
        label: String(spec.label ?? spec.title ?? `Step ${idx + 1}`),
        status: idx === 0 ? 'active' : 'pending',
        statusText: idx === 0 ? String(spec.status || 'Running') : '',
        startedAt: idx === 0 ? now : 0,
        endedAt: 0,
        logs: [],
      }
    })
    a.currentStep = 0
    a.progress = Math.min(1, Math.max(0, Number(body.progress ?? 0)))
    a.startedAt = now
    a.state = 'running'
    a.notice = ''
    a.retryAt = 0
    a.query = null
    a.lastReply = null
  } else if (action === 'step') {
    ensureActiveRun(a, now, body)
    const idx = Math.max(0, Number.isInteger(Number(body.index)) ? Number(body.index) : a.currentStep + 1)
    while (a.steps.length <= idx) {
      const n = a.steps.length
      a.steps.push({
        id: String(n),
        label: n === idx ? String(body.label || body.title || body.status || `Step ${n + 1}`) : `Step ${n + 1}`,
        status: 'pending',
        statusText: '',
        startedAt: 0,
        endedAt: 0,
        logs: [],
      })
    }
    for (let i = 0; i < a.steps.length; i++) {
      if (i < idx) {
        if (a.steps[i].status !== 'done') {
          a.steps[i].status = 'done'
          a.steps[i].endedAt = a.steps[i].endedAt || now
        }
      } else if (i === idx) {
        a.steps[i].status = 'active'
        a.steps[i].startedAt = a.steps[i].startedAt || now
        if (body.label || body.title) a.steps[i].label = String(body.label || body.title)
        if (body.status) a.steps[i].statusText = String(body.status)
      }
    }
    a.currentStep = idx
    a.state = 'running'
    a.notice = ''
    a.query = null
    if (typeof body.progress === 'number') {
      a.progress = Math.min(1, Math.max(0, body.progress))
    } else if (a.steps.length > 0) {
      a.progress = Math.min(1, idx / a.steps.length)
    }
  } else if (action === 'progress') {
    ensureActiveRun(a, now, body)
    if (typeof body.progress === 'number') {
      a.progress = Math.min(1, Math.max(0, body.progress))
    }
  } else if (action === 'log') {
    ensureActiveRun(a, now, body)
    const rawStep = body.stepIndex ?? body.step
    const idx = Math.max(0, Math.min(a.steps.length - 1, Number.isInteger(Number(rawStep)) ? Number(rawStep) : a.currentStep))
    const step = a.steps[idx]
    const logMsg = String(body.message || body.text || body.title || '').trim()
    if (step && logMsg) {
      step.logs = [
        ...step.logs,
        {
          message: logMsg,
          path: String(body.path || body.file || body.tool || ''),
          detail: String(body.detail || body.context || ''),
          kind: String(body.kind || ''),
          ts: now,
        },
      ].slice(-25)
    }
  } else if (action === 'ask' || action === 'confirm') {
    ensureActiveRun(a, now, body)
    const kind = action === 'confirm' ? 'approval' : 'waiting'
    const choices = Array.isArray(body.choices) && body.choices.length > 0
      ? body.choices.map(String)
      : kind === 'approval'
        ? ['Approve', 'Deny']
        : ['Continue']
    a.state = kind
    a.notice = ''
    a.query = {
      kind,
      message: String(body.message || 'Needs your input'),
      choices,
    }
    a.lastReply = null
  } else if (action === 'fail') {
    ensureActiveRun(a, now, body)
    a.state = 'failed'
    a.notice = String(body.message || 'This step could not be completed.')
    if (a.steps[a.currentStep]) a.steps[a.currentStep].status = 'failed'
  } else if (action === 'offline' || action === 'busy') {
    a.state = action
    a.notice = String(body.message || (action === 'offline' ? 'Connection lost.' : 'Model is busy right now.'))
    a.retryAt = now + Math.max(1, Number(body.seconds || 5)) * 1000
  } else if (action === 'stop') {
    a.state = 'stopped'
    a.notice = String(body.message || 'Stopped by user.')
    if (a.steps[a.currentStep]) {
      a.steps[a.currentStep].statusText = 'Stopped'
      a.steps[a.currentStep].endedAt = a.steps[a.currentStep].endedAt || now
    }
  } else if (action === 'resume') {
    a.state = a.query?.kind || 'running'
    a.notice = ''
    a.retryAt = 0
  } else if (action === 'done') {
    ensureActiveRun(a, now, body)
    a.state = 'done'
    a.progress = 1
    a.notice = String(body.message || 'Run complete')
    a.query = null
    for (const st of a.steps) {
      if (st.status !== 'failed') st.status = 'done'
      st.endedAt = st.endedAt || now
    }
  } else if (action === 'reset') {
    agentsStore.set(id, createEmptyAgent(id))
    persistAgents(true)
    broadcastAgents()
    return { ok: true, agent: agentsStore.get(id) }
  } else {
    return { ok: false, error: `Unknown agent action: ${String(action || '')}` }
  }

  agentsStore.set(id, a)
  persistAgents(action === 'begin' || action === 'done' || action === 'fail' || action === 'stop')
  broadcastAgents()
  return { ok: true, agent: a }
}

export function replyToAgent({ agent, action = 'answer', value = '' } = {}) {
  const id = normalizeAgentId(agent)
  const a = agentsStore.get(id) || createEmptyAgent(id)
  const now = Date.now()

  if (action === 'stop') {
    a.state = 'stopped'
    a.notice = 'Stopped from TACTILE.'
    a.lastReply = { action: 'stop', value: 'stop', ts: now, consumed: false }
  } else if (action === 'resume' || action === 'retry') {
    a.state = a.query?.kind || 'running'
    a.notice = ''
    a.retryAt = 0
    if (a.steps[a.currentStep]?.status === 'failed') a.steps[a.currentStep].status = 'active'
    a.lastReply = { action, value: action, ts: now, consumed: false }
  } else if (action === 'reset') {
    agentsStore.set(id, createEmptyAgent(id))
    persistAgents(true)
    broadcastAgents()
    return { ok: true, agent: agentsStore.get(id) }
  } else {
    const text = String(value || '').trim()
    if (!text) return { ok: false, error: 'Empty reply' }
    if (a.steps[a.currentStep]) {
      a.steps[a.currentStep].logs = [
        ...a.steps[a.currentStep].logs,
        { message: text, path: 'you', ts: now },
      ].slice(-25)
    }
    a.query = null
    a.state = 'running'
    a.notice = ''
    a.lastReply = { action: 'answer', value: text, ts: now, consumed: false }
  }

  a.updatedAt = now
  agentsStore.set(id, a)
  persistAgents(true)
  broadcastAgents()
  return { ok: true, agent: a }
}

export function pollAgentReply(agent, peek = false) {
  const id = normalizeAgentId(agent)
  const a = agentsStore.get(id)
  if (!a || !a.lastReply || a.lastReply.consumed) {
    return { ok: true, hasReply: false, state: a?.state || 'idle', value: '' }
  }
  const reply = { ...a.lastReply }
  if (!peek) {
    a.lastReply.consumed = true
    persistAgents(false)
  }
  return { ok: true, hasReply: true, action: reply.action, value: reply.value, ts: reply.ts, state: a.state }
}

const RULE_START = '<!-- BEGIN:tactile-agent-bridge -->'
const RULE_END = '<!-- END:tactile-agent-bridge -->'

function getRuleFilePath(id) {
  const home = os.homedir()
  if (id === 'claude') return path.join(home, '.claude', 'CLAUDE.md')
  if (id === 'codex') return path.join(home, '.codex', 'AGENTS.md')
  return path.join(home, '.gemini', 'GEMINI.md')
}

export function getAgentsRuleStatus() {
  const installed = {}
  const paths = {}
  for (const id of Object.keys(AGENT_META)) {
    const file = getRuleFilePath(id)
    paths[id] = file
    try {
      const content = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : ''
      installed[id] = content.includes(RULE_START)
    } catch {
      installed[id] = false
    }
  }
  return { ok: true, installed, paths }
}

function buildRuleBlock(id, name, base) {
  const winCmd = `Invoke-RestMethod -Uri "${base}/api/agents" -Method Post -ContentType "application/json" -Body '<JSON>'`
  const shCmd = `curl -sS -X POST "${base}/api/agents" -H "Content-Type: application/json" -d '<JSON>'`

  return `${RULE_START}
## TACTILE Agents Control Panel (${name})
For EVERY multi-step task or user request, automatically stream live progress as agent "${id}" without waiting to be asked.
Use your shell/command tool to POST live JSON events to ${base}/api/agents (Windows PowerShell: \`${winCmd}\` | macOS/Linux/Git Bash: \`${shCmd}\`).
- Start immediately: \`{"agent":"${id}","action":"begin","title":"<short task title>","steps":["Inspect","Implement","Verify"]}\`
- REQUIRED child branches — call \`log\` on EVERY file read, edit, command, or test BEFORE advancing steps or finishing (renders the animated child nodes under the active step): \`{"agent":"${id}","action":"log","message":"<what happened>","path":"<file or tool>","detail":"<short context>","kind":"read|edit|cmd|test|info"}\`
- Progress (0..1): \`{"agent":"${id}","action":"progress","progress":0.4}\`
- Advance step: \`{"agent":"${id}","action":"step","index":1,"status":"Working","progress":0.5}\`
- Ask/Confirm before risky or ambiguous actions: \`{"agent":"${id}","action":"confirm","message":"<question>","choices":["Approve","Deny"]}\` then poll \`GET ${base}/api/agents/reply?agent=${id}\` every 2s until \`{"hasReply":true}\`
- Finish before final reply: \`{"agent":"${id}","action":"done","message":"<summary>"}\` (or \`"fail"\` on error)
- Always keep \`"agent":"${id}"\`; never post using another agent's ID and never skip \`log\` child nodes.
${RULE_END}`
}

export function installAgentRule(body = {}) {
  const rawAgent = String(body.agent || body.id || '').trim().toLowerCase()
  const targets = rawAgent === 'all' || !rawAgent ? Object.keys(AGENT_META) : [normalizeAgentId(rawAgent)]
  // Always use PC-local loopback for CLI agents running on the host machine
  const base = 'http://127.0.0.1:3000'
  const written = []

  for (const id of targets) {
    const meta = AGENT_META[id] || { id, name: id }
    const targetPath = getRuleFilePath(id)
    const block = buildRuleBlock(id, meta.name, base)

    fs.mkdirSync(path.dirname(targetPath), { recursive: true })
    let existing = ''
    if (fs.existsSync(targetPath)) {
      existing = fs.readFileSync(targetPath, 'utf8')
    }
    const startIdx = existing.indexOf(RULE_START)
    const endIdx = existing.indexOf(RULE_END)
    let nextContent = ''
    if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
      nextContent =
        existing.slice(0, startIdx) +
        block +
        existing.slice(endIdx + RULE_END.length)
    } else {
      nextContent = existing.trimEnd() ? `${existing.trimEnd()}\n\n${block}\n` : `${block}\n`
    }
    fs.writeFileSync(targetPath, nextContent, 'utf8')
    written.push(targetPath)
  }

  return { ok: true, agent: rawAgent || targets[0], pathsWritten: written, ...getAgentsRuleStatus() }
}
