import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

function readTailLines(filePath, maxBytes = 64 * 1024) {
  try {
    const st = fs.statSync(filePath)
    if (!st.size) return { mtimeMs: st.mtimeMs, lines: [] }
    const start = Math.max(0, st.size - maxBytes)
    const len = st.size - start
    const fd = fs.openSync(filePath, 'r')
    const buf = Buffer.allocUnsafe(len)
    try {
      fs.readSync(fd, buf, 0, len, start)
    } finally {
      fs.closeSync(fd)
    }
    let text = buf.toString('utf8')
    if (start > 0) {
      const nl = text.indexOf('\n')
      if (nl !== -1) text = text.slice(nl + 1)
    }
    return { mtimeMs: st.mtimeMs, lines: text.split('\n').filter(Boolean) }
  } catch {
    return { mtimeMs: 0, lines: [] }
  }
}

function findNewestFile(rootDir, matchFn, maxDepth = 4) {
  if (!rootDir || !fs.existsSync(rootDir)) return null
  let best = null
  const walk = (dir, depth) => {
    if (depth > maxDepth) return
    let entries
    try { entries = fs.readdirSync(dir, { withFileTypes: true }) } catch { return }
    for (const e of entries) {
      const full = path.join(dir, e.name)
      if (e.isDirectory()) {
        walk(full, depth + 1)
      } else if (matchFn(e.name, full)) {
        try {
          const st = fs.statSync(full)
          if (!best || st.mtimeMs > best.mtimeMs) {
            best = { path: full, mtimeMs: st.mtimeMs }
          }
        } catch {}
      }
    }
  }
  walk(rootDir, 0)
  return best
}

function classifyTool(name = '') {
  const n = String(name).toLowerCase()
  if (/read|list|find|grep|glob|search|view|inspect|cat/.test(n)) return { kind: 'read', phase: 0 }
  if (/edit|write|patch|replace|create|apply_patch/.test(n)) return { kind: 'edit', phase: 1 }
  if (/test|build|lint|typecheck|check/.test(n)) return { kind: 'test', phase: 2 }
  if (/run|exec|bash|shell|cmd|command/.test(n)) return { kind: 'cmd', phase: 1 }
  return { kind: 'info', phase: 0 }
}

function shortPath(p = '') {
  const s = String(p || '').trim()
  if (!s) return ''
  const parts = s.replace(/\\/g, '/').split('/').filter(Boolean)
  return parts.length > 2 ? parts.slice(-2).join('/') : s
}

function buildStepsFromTurn({ title, startTs, logs, done, endTs }) {
  const stepDefs = [
    { id: '0', label: 'Inspect & Plan', logs: [] },
    { id: '1', label: 'Implement Changes', logs: [] },
    { id: '2', label: 'Verify & Finish', logs: [] },
  ]

  let maxPhase = 0
  for (const lg of logs) {
    const ph = Math.min(2, Math.max(0, lg.phase ?? 0))
    if (ph > maxPhase) maxPhase = ph
    stepDefs[ph].logs.push({
      message: lg.message,
      path: lg.path || '',
      detail: lg.detail || '',
      kind: lg.kind || 'info',
      ts: lg.ts || startTs,
    })
  }
  for (const s of stepDefs) s.logs = s.logs.slice(-12)

  const activeIdx = done ? 2 : maxPhase
  const steps = stepDefs.map((s, idx) => ({
    id: s.id,
    label: s.label,
    status: done || idx < activeIdx ? 'done' : idx === activeIdx ? 'active' : 'pending',
    statusText: done ? 'Done' : idx === activeIdx ? 'Working' : '',
    startedAt: idx <= activeIdx ? startTs : 0,
    endedAt: done || idx < activeIdx ? endTs : 0,
    logs: s.logs,
  }))

  const progress = done ? 1 : Math.min(0.92, Math.max(0.15, (activeIdx + 0.4) / 3 + Math.min(0.2, logs.length * 0.03)))
  return {
    title: String(title || 'Live Session').slice(0, 56),
    steps,
    currentStep: activeIdx,
    progress,
    state: done ? 'done' : 'running',
    notice: done ? 'Turn completed' : '',
  }
}

function parseAntigravityTurn(filePath) {
  const { mtimeMs, lines } = readTailLines(filePath)
  if (!lines.length) return null
  const objs = []
  for (const l of lines) {
    try { objs.push(JSON.parse(l)) } catch {}
  }
  if (!objs.length) return null

  let turnStartIdx = 0
  for (let i = objs.length - 1; i >= 0; i--) {
    if (objs[i].type === 'USER_INPUT') {
      turnStartIdx = i
      break
    }
  }

  const slice = objs.slice(turnStartIdx)
  const userObj = slice.find((o) => o.type === 'USER_INPUT')
  const rawTitle = String(userObj?.content || 'Antigravity Session').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
  const startTs = Date.parse(userObj?.created_at || slice[0]?.created_at || '') || mtimeMs

  const logs = []
  let done = false
  let endTs = mtimeMs

  for (const o of slice) {
    const ts = Date.parse(o.created_at || '') || mtimeMs
    endTs = ts
    if (o.type === 'PLANNER_RESPONSE') {
      if (Array.isArray(o.tool_calls) && o.tool_calls.length > 0) {
        done = false
        for (const tc of o.tool_calls) {
          const name = String(tc.name || tc.tool_name || 'tool')
          if (name === 'update_focus' || name === 'update_steps') continue
          const { kind, phase } = classifyTool(name)
          const argPath = tc.args?.Path || tc.args?.path || tc.args?.CommandLine || tc.args?.query || ''
          logs.push({
            message: name.replace(/_/g, ' '),
            path: shortPath(argPath),
            kind,
            phase,
            ts,
          })
        }
      } else if (o.status === 'DONE' && o.content) {
        done = true
      }
    }
  }

  if (Date.now() - mtimeMs > 25000 && !done && logs.length > 0) {
    // Keep as running if last entry was a running tool, otherwise mark done if stale > 90s
    if (Date.now() - mtimeMs > 90000) done = true
  }

  return {
    mtimeMs,
    runId: `agy-${path.basename(path.dirname(path.dirname(path.dirname(filePath)))).slice(0, 6)}`,
    startedAt: startTs,
    updatedAt: mtimeMs,
    ...buildStepsFromTurn({ title: rawTitle || 'Antigravity Task', startTs, logs, done, endTs }),
  }
}

function parseCodexTurn(filePath) {
  const { mtimeMs, lines } = readTailLines(filePath)
  if (!lines.length) return null
  const objs = []
  for (const l of lines) {
    try { objs.push(JSON.parse(l)) } catch {}
  }
  if (!objs.length) return null

  let turnStartIdx = 0
  for (let i = objs.length - 1; i >= 0; i--) {
    const p = objs[i].payload || {}
    if (objs[i].type === 'event_msg' && (p.type === 'task_started' || p.type === 'user_message')) {
      turnStartIdx = i
      break
    }
  }

  const slice = objs.slice(turnStartIdx)
  let title = 'Codex Session'
  let startTs = mtimeMs
  const logs = []
  let done = false
  let endTs = mtimeMs

  for (const o of slice) {
    const ts = Date.parse(o.timestamp || '') || mtimeMs
    endTs = ts
    const p = o.payload || {}
    if (o.type === 'event_msg') {
      if (p.type === 'user_message' && p.message) {
        title = String(p.message).replace(/\s+/g, ' ').trim()
        startTs = ts
      } else if (p.type === 'task_started') {
        startTs = ts
        done = false
      } else if (p.type === 'task_complete' || p.type === 'turn_aborted') {
        done = true
      } else if (p.type === 'item_completed' && p.item?.type === 'AgentMessage') {
        done = true
      } else if (p.type === 'item_completed' && p.item?.type === 'CommandExecution') {
        logs.push({ message: 'Ran command', path: shortPath(p.item?.command || ''), kind: 'cmd', phase: 1, ts })
      }
    } else if (o.type === 'response_item' && (p.type === 'custom_tool_call' || p.type === 'function_call')) {
      done = false
      const name = String(p.name || 'tool')
      const { kind, phase } = classifyTool(name)
      logs.push({ message: name.replace(/_/g, ' '), path: '', kind, phase, ts })
    }
  }

  if (!done && Date.now() - mtimeMs > 90000) done = true

  return {
    mtimeMs,
    runId: `cdx-${path.basename(filePath, '.jsonl').slice(-6)}`,
    startedAt: startTs,
    updatedAt: mtimeMs,
    ...buildStepsFromTurn({ title, startTs, logs, done, endTs }),
  }
}

function parseClaudeTurn(filePath) {
  const { mtimeMs, lines } = readTailLines(filePath)
  if (!lines.length) return null
  const objs = []
  for (const l of lines) {
    try { objs.push(JSON.parse(l)) } catch {}
  }
  if (!objs.length) return null

  let turnStartIdx = 0
  for (let i = objs.length - 1; i >= 0; i--) {
    if (objs[i].type === 'user' && typeof objs[i].message?.content === 'string') {
      turnStartIdx = i
      break
    }
  }

  const slice = objs.slice(turnStartIdx)
  let title = 'Claude Code Session'
  let startTs = mtimeMs
  const logs = []
  let done = false
  let endTs = mtimeMs

  for (const o of slice) {
    const ts = Date.parse(o.timestamp || '') || mtimeMs
    endTs = ts
    if (o.type === 'user' && typeof o.message?.content === 'string') {
      title = o.message.content.replace(/\s+/g, ' ').trim()
      startTs = ts
      done = false
    } else if (o.type === 'assistant' && Array.isArray(o.message?.content)) {
      let hasTool = false
      for (const blk of o.message.content) {
        if (blk.type === 'tool_use') {
          hasTool = true
          done = false
          const name = String(blk.name || 'tool')
          const { kind, phase } = classifyTool(name)
          const p = blk.input?.file_path || blk.input?.path || blk.input?.command || ''
          logs.push({ message: name, path: shortPath(p), kind, phase, ts })
        }
      }
      if (!hasTool && o.message.stop_reason === 'end_turn') {
        done = true
      }
    }
  }

  if (!done && Date.now() - mtimeMs > 90000) done = true

  return {
    mtimeMs,
    runId: `cld-${path.basename(filePath, '.jsonl').slice(-6)}`,
    startedAt: startTs,
    updatedAt: mtimeMs,
    ...buildStepsFromTurn({ title, startTs, logs, done, endTs }),
  }
}

const dirCache = { ts: 0, files: {} }
const lastMtimes = {}

export function pollAgentSessions({ agentsStore, manualBridgeAt, onUpdate }) {
  const now = Date.now()
  const home = os.homedir()
  if (now - dirCache.ts > 6000) {
    dirCache.ts = now
    dirCache.files = {
      antigravity: findNewestFile(path.join(home, '.gemini', 'antigravity', 'brain'), (n) => n === 'transcript.jsonl', 4),
      claude: findNewestFile(path.join(home, '.claude', 'projects'), (n) => n.endsWith('.jsonl'), 3),
      codex: findNewestFile(path.join(home, '.codex', 'sessions'), (n) => n.endsWith('.jsonl'), 4),
    }
  }

  let changed = false
  const parsers = {
    antigravity: parseAntigravityTurn,
    claude: parseClaudeTurn,
    codex: parseCodexTurn,
  }

  for (const id of ['antigravity', 'claude', 'codex']) {
    const file = dirCache.files[id]
    if (!file) continue
    // Only auto-attach to recent sessions (active within last 30 minutes)
    if (now - file.mtimeMs > 30 * 60 * 1000) continue
    if (lastMtimes[id] === file.mtimeMs) continue

    const manualAt = manualBridgeAt.get(id) || 0
    // Yield to explicit POST /api/agents bridge calls for 12s unless the transcript updated afterwards
    if (manualAt && now - manualAt < 12000 && file.mtimeMs <= manualAt + 3000) continue

    const parsed = parsers[id](file.path)
    lastMtimes[id] = file.mtimeMs
    if (!parsed) continue

    const cur = agentsStore.get(id)
    if (!cur) continue
    // Don't overwrite a newer manual run with an older file timestamp
    if (manualAt && parsed.updatedAt <= manualAt) continue

    agentsStore.set(id, {
      ...cur,
      connected: true,
      state: parsed.state,
      title: parsed.title,
      runId: parsed.runId,
      progress: parsed.progress,
      currentStep: parsed.currentStep,
      startedAt: parsed.startedAt,
      notice: parsed.notice,
      steps: parsed.steps,
      updatedAt: parsed.updatedAt,
    })
    changed = true
  }

  if (changed) onUpdate()
}
