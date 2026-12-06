import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const sseClients = new Set()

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

const agentsStore = new Map([
  ['antigravity', createEmptyAgent('antigravity')],
  ['claude', createEmptyAgent('claude')],
  ['codex', createEmptyAgent('codex')],
])

function normalizeAgentId(raw) {
  const clean = String(raw || 'antigravity').trim().toLowerCase()
  if (clean === 'claude code' || clean === 'claude-code') return 'claude'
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
  return {
    ok: true,
    agents: Array.from(agentsStore.values()),
  }
}

export function subscribeAgents(req, res) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'Access-Control-Allow-Origin': '*',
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

export function updateAgentFromBridge(body = {}) {
  const id = normalizeAgentId(body.agent || body.id)
  const a = agentsStore.get(id) || createEmptyAgent(id)
  const action = String(body.action || 'begin').trim().toLowerCase()
  const now = Date.now()
  a.connected = true
  a.updatedAt = now

  if (action === 'begin') {
    const rawSteps = Array.isArray(body.steps) ? body.steps : []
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
    a.progress = a.steps.length > 0 ? Math.min(1, Math.max(0, Number(body.progress ?? 0))) : 0
    a.startedAt = now
    a.state = 'running'
    a.notice = ''
    a.retryAt = 0
    a.query = null
    a.lastReply = null
  } else if (action === 'step') {
    const idx = Number.isInteger(Number(body.index)) ? Number(body.index) : a.currentStep + 1
    if (a.steps[idx]) {
      for (let i = 0; i < a.steps.length; i++) {
        if (i < idx) {
          if (a.steps[i].status !== 'done') {
            a.steps[i].status = 'done'
            a.steps[i].endedAt = a.steps[i].endedAt || now
          }
        } else if (i === idx) {
          a.steps[i].status = 'active'
          a.steps[i].startedAt = a.steps[i].startedAt || now
          if (body.status) a.steps[i].statusText = String(body.status)
        }
      }
      a.currentStep = idx
      a.state = 'running'
      a.notice = ''
      a.query = null
    }
    if (typeof body.progress === 'number') {
      a.progress = Math.min(1, Math.max(0, body.progress))
    } else if (a.steps.length > 0) {
      a.progress = Math.min(1, idx / a.steps.length)
    }
  } else if (action === 'progress') {
    if (typeof body.progress === 'number') {
      a.progress = Math.min(1, Math.max(0, body.progress))
    }
  } else if (action === 'log') {
    const idx = Number.isInteger(Number(body.stepIndex)) ? Number(body.stepIndex) : a.currentStep
    const step = a.steps[idx]
    if (step && body.message) {
      step.logs = [
        ...step.logs,
        { message: String(body.message), path: String(body.path || ''), ts: now },
      ].slice(-25)
    }
  } else if (action === 'ask' || action === 'confirm') {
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
  } else if (action === 'resume') {
    a.state = a.query?.kind || 'running'
    a.notice = ''
    a.retryAt = 0
  } else if (action === 'done') {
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
    broadcastAgents()
    return { ok: true, agent: agentsStore.get(id) }
  }

  agentsStore.set(id, a)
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
  if (!peek) a.lastReply.consumed = true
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

export function installAgentRule(body = {}) {
  const rawAgent = String(body.agent || body.id || '').trim().toLowerCase()
  const targets = rawAgent === 'all' ? Object.keys(AGENT_META) : [normalizeAgentId(rawAgent)]
  const base = String(body.serverUrl || 'http://127.0.0.1:3000').replace(/\/+$/, '')
  const written = []

  for (const id of targets) {
    const meta = AGENT_META[id] || { id, name: id }
    const targetPath = getRuleFilePath(id)
    const block = `${RULE_START}
## TACTILE Agents Control Panel (${meta.name})
For every multi-step task or user request, automatically stream live progress to ${base}/api/agents (HTTP POST, Content-Type: application/json) without waiting to be asked:
- Start: {"agent":"${id}","action":"begin","title":"<short task title>","steps":["Inspect","Implement","Verify"]}
- Log: {"agent":"${id}","action":"log","message":"<note>","path":"<file>"}
- Progress (0..1): {"agent":"${id}","action":"progress","progress":0.4}
- Step: {"agent":"${id}","action":"step","index":1,"status":"Working","progress":0.5}
- Confirm/Ask: {"agent":"${id}","action":"confirm","message":"<question>"} then poll GET ${base}/api/agents/reply?agent=${id} until {"hasReply":true}
- Finish: {"agent":"${id}","action":"done","message":"<summary>"} (or "fail" on error)
${RULE_END}`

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
