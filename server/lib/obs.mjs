import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

const OBS_CFG_PATH = path.resolve('server/data/obs.json')

export function getSavedObsPassword() {
  try {
    if (fs.existsSync(OBS_CFG_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(OBS_CFG_PATH, 'utf8') || '{}')
      return typeof parsed?.password === 'string' ? parsed.password : ''
    }
  } catch {}
  return ''
}

export function setSavedObsPassword(password) {
  const clean = typeof password === 'string' ? password : ''
  try {
    fs.mkdirSync(path.dirname(OBS_CFG_PATH), { recursive: true })
    fs.writeFileSync(OBS_CFG_PATH, JSON.stringify({ password: clean }, null, 2), 'utf8')
    if (liveSocket) {
      try { liveSocket.close() } catch {}
      liveSocket = null
      liveReq = null
    }
    return { ok: true, hasPassword: Boolean(clean) }
  } catch (err) {
    return { ok: false, error: String(err?.message || err) }
  }
}

export function readObsLocalConfig() {
  const appData = process.env.APPDATA
  const out = {
    wsEnabled: false,
    port: 4455,
    password: '',
    twitchChannel: '',
    savedScenes: [],
    savedSourcesByScene: {},
    currentScene: '',
  }
  if (!appData) return out

  const obsRoot = path.join(appData, 'obs-studio')
  try {
    const wsPath = path.join(obsRoot, 'plugin_config', 'obs-websocket', 'config.json')
    if (fs.existsSync(wsPath)) {
      const ws = JSON.parse(fs.readFileSync(wsPath, 'utf8'))
      out.wsEnabled = Boolean(ws.server_enabled)
      if (Number(ws.server_port) > 0) out.port = Number(ws.server_port)
      if (ws.auth_required && typeof ws.server_password === 'string') out.password = ws.server_password
    }
  } catch {}

  let activeSceneFile = ''
  for (const iniName of ['user.ini', 'global.ini']) {
    if (activeSceneFile) break
    try {
      const iniPath = path.join(obsRoot, iniName)
      if (fs.existsSync(iniPath)) {
        const txt = fs.readFileSync(iniPath, 'utf8')
        const m = txt.match(/(?:TwitchName|UserName|Name)=([^\r\n]+)/i)
        if (m?.[1] && !out.twitchChannel && /^[a-zA-Z0-9_]{2,30}$/.test(m[1].trim())) {
          out.twitchChannel = m[1].trim().toLowerCase()
        }
        const sc = txt.match(/SceneCollectionFile=([^\r\n]+)/i)
        if (sc?.[1]) activeSceneFile = sc[1].trim()
      }
    } catch {}
  }

  // Read exact active scenes & current scene from latest OBS log if available
  try {
    const logsDir = path.join(obsRoot, 'logs')
    if (fs.existsSync(logsDir)) {
      const latestLog = fs
        .readdirSync(logsDir)
        .filter((f) => f.endsWith('.txt'))
        .map((f) => ({ full: path.join(logsDir, f), mtime: fs.statSync(path.join(logsDir, f)).mtimeMs }))
        .sort((a, b) => b.mtime - a.mtime)[0]
      if (latestLog) {
        const logTxt = fs.readFileSync(latestLog.full, 'utf8')
        const loadedIdx = logTxt.lastIndexOf('Loaded scenes:')
        if (loadedIdx >= 0) {
          const afterLoaded = logTxt.slice(loadedIdx)
          const logScenes = []
          for (const line of afterLoaded.split(/\r?\n/)) {
            const sm = line.match(/^\d{2}:\d{2}:\d{2}\.\d+:\s+-\s+scene\s+'([^']+)':/)
            if (sm?.[1]) logScenes.push(sm[1])
            else if (logScenes.length > 0 && /^\d{2}:\d{2}:\d{2}\.\d+:\s+[^\s-]/.test(line)) break
          }
          if (logScenes.length > 0) out.savedScenes = logScenes
        }
        const switchMatches = [...logTxt.matchAll(/Switched to scene '([^']+)'/g)]
        if (switchMatches.length > 0) {
          out.currentScene = switchMatches[switchMatches.length - 1][1]
        }
      }
    }
  } catch {}

  if (out.savedScenes.length === 0) {
    try {
      const scenesDir = path.join(obsRoot, 'basic', 'scenes')
      if (fs.existsSync(scenesDir)) {
        const files = fs
          .readdirSync(scenesDir)
          .filter((f) => f.endsWith('.json') && !f.endsWith('.bak'))
          .map((f) => ({ name: f, mtime: fs.statSync(path.join(scenesDir, f)).mtimeMs }))
          .sort((a, b) => b.mtime - a.mtime)
          .map((x) => x.name)
        const target =
          files.find((f) => activeSceneFile && f.replace(/\.json$/i, '').toLowerCase() === activeSceneFile.toLowerCase()) ||
          files[0]
        if (target) {
          const sceneFile = JSON.parse(fs.readFileSync(path.join(scenesDir, target), 'utf8'))
          if (!out.currentScene && sceneFile?.current_scene) out.currentScene = String(sceneFile.current_scene)
          const sceneSources = Array.isArray(sceneFile?.sources)
            ? sceneFile.sources.filter((s) => s?.id === 'scene' && s?.name)
            : []
          out.savedScenes = sceneSources.map((s) => String(s.name))
          for (const s of sceneSources) {
            const items = Array.isArray(s?.settings?.items) ? s.settings.items : []
            out.savedSourcesByScene[String(s.name)] = items
              .filter((it) => it?.name)
              .map((it, idx) => ({
                id: Number(it.id ?? idx + 1),
                name: String(it.name),
                enabled: it.visible !== false,
              }))
          }
        }
      }
    } catch {}
  }

  return out
}

function buildAuth(password, auth) {
  if (!auth || !password) return undefined
  const secret = crypto.createHash('sha256').update(password + auth.salt).digest('base64')
  return crypto.createHash('sha256').update(secret + auth.challenge).digest('base64')
}

function withObsSocket({ port, password }, onReady) {
  const cfg = readObsLocalConfig()
  const finalPort = Number(port) || cfg.port || 4455
  const finalPass = password || cfg.password || ''
  const wsUrl = `ws://127.0.0.1:${finalPort}`
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl)
    const timer = setTimeout(() => {
      try { ws.close() } catch {}
      reject(new Error('OBS WebSocket timeout'))
    }, 3500)

    const finish = (err, result) => {
      clearTimeout(timer)
      try { ws.close() } catch {}
      if (err) reject(err)
      else resolve(result)
    }

    const pending = new Map()
    let seq = 0
    const req = (requestType, requestData = {}) =>
      new Promise((res, rej) => {
        const requestId = `tc-${++seq}`
        pending.set(requestId, { res, rej })
        ws.send(JSON.stringify({ op: 6, d: { requestType, requestId, requestData } }))
      })

    ws.addEventListener('error', () => finish(new Error('Could not connect to OBS WebSocket')))
    ws.addEventListener('message', (ev) => {
      let msg
      try { msg = JSON.parse(String(ev.data || '{}')) } catch { return }

      if (msg.op === 0) {
        const identify = { rpcVersion: 1, eventSubscriptions: 0 }
        const authStr = buildAuth(finalPass, msg.d?.authentication)
        if (authStr) identify.authentication = authStr
        ws.send(JSON.stringify({ op: 1, d: identify }))
        return
      }

      if (msg.op === 2) {
        Promise.resolve(onReady(req))
          .then((res) => finish(null, res))
          .catch((err) => finish(err))
        return
      }

      if (msg.op === 7 && msg.d?.requestId) {
        const p = pending.get(msg.d.requestId)
        if (!p) return
        pending.delete(msg.d.requestId)
        if (msg.d?.requestStatus?.result) p.res(msg.d.responseData || {})
        else p.rej(new Error(msg.d?.requestStatus?.comment || 'OBS request failed'))
      }
    })
  })
}

async function fetchLiveSnapshot(req, cfg, port) {
  const [scenesData, streamData, recordData, statsData, inputsData] = await Promise.all([
    req('GetSceneList').catch(() => ({})),
    req('GetStreamStatus').catch(() => ({})),
    req('GetRecordStatus').catch(() => ({})),
    req('GetStats').catch(() => ({})),
    req('GetInputList').catch(() => ({})),
  ])
  const scenes = Array.isArray(scenesData?.scenes)
    ? scenesData.scenes.map((s) => String(s.sceneName || '')).filter(Boolean).reverse()
    : []
  const currentScene = String(scenesData?.currentProgramSceneName || scenes[0] || '')

  // Fetch sources for every scene so any scene's sources can be inspected/toggled
  const sourcesByScene = {}
  await Promise.all(
    scenes.map(async (sceneName) => {
      const itemsData = await req('GetSceneItemList', { sceneName }).catch(() => ({}))
      if (Array.isArray(itemsData?.sceneItems)) {
        sourcesByScene[sceneName] = itemsData.sceneItems
          .map((it) => ({
            id: Number(it.sceneItemId),
            name: String(it.sourceName || ''),
            enabled: Boolean(it.sceneItemEnabled),
            kind: String(it.inputKind || it.sourceType || ''),
          }))
          .filter((s) => s.name)
          .reverse()
      } else {
        sourcesByScene[sceneName] = []
      }
    }),
  )
  const sources = (currentScene && sourcesByScene[currentScene]) || []

  // Fetch volume & mute state for all audio-capable inputs
  const rawInputs = Array.isArray(inputsData?.inputs) ? inputsData.inputs : []
  const inputs = (
    await Promise.all(
      rawInputs.map(async (inp) => {
        const name = String(inp?.inputName || '')
        const kind = String(inp?.inputKind || '')
        if (!name) return null
        try {
          const [vol, mute] = await Promise.all([
            req('GetInputVolume', { inputName: name }),
            req('GetInputMute', { inputName: name }),
          ])
          return {
            name,
            kind,
            muted: Boolean(mute?.inputMuted),
            volumeMul: Number(vol?.inputVolumeMul ?? 1),
            volumeDb: Number(vol?.inputVolumeDb ?? 0),
          }
        } catch {
          // Non-audio source (e.g., color/image source) throws on GetInputVolume
          return null
        }
      }),
    )
  ).filter(Boolean)

  return {
    connected: true,
    wsEnabled: true,
    port: Number(port) || cfg.port,
    twitchChannel: cfg.twitchChannel,
    currentScene,
    scenes,
    sources,
    sourcesByScene,
    inputs,
    live: Boolean(streamData?.outputActive),
    recording: Boolean(recordData?.outputActive),
    durationMs: Number(streamData?.outputDuration || 0),
    fps: Math.round(Number(statsData?.activeFps || 60)),
  }
}

function offlineSnapshot(cfg, port) {
  const currentScene = cfg.currentScene || cfg.savedScenes[0] || ''
  return {
    connected: false,
    wsEnabled: cfg.wsEnabled,
    port: Number(port) || cfg.port,
    twitchChannel: cfg.twitchChannel,
    currentScene,
    scenes: cfg.savedScenes,
    sources: (currentScene && cfg.savedSourcesByScene[currentScene]) || [],
    live: false,
    recording: false,
    durationMs: 0,
    fps: 0,
  }
}

// Persistent live OBS WebSocket watcher for instant two-way sync via SSE
const subscribers = new Set()
let liveSocket = null
let liveReq = null
let liveState = null
let reconnectTimer = null
let refreshTimer = null
let refreshInFlight = false
let activePort = 0
let activePassword = ''

function emitObsState(next) {
  liveState = next
  for (const fn of subscribers) {
    try { fn(next) } catch {}
  }
}

async function refreshLiveWatcher() {
  if (!liveReq || refreshInFlight) return
  refreshInFlight = true
  try {
    const cfg = readObsLocalConfig()
    const snap = await fetchLiveSnapshot(liveReq, cfg, activePort)
    emitObsState(snap)
  } catch {
  } finally {
    refreshInFlight = false
  }
}

function scheduleRefresh(delayMs = 160) {
  if (refreshTimer) clearTimeout(refreshTimer)
  refreshTimer = setTimeout(() => {
    refreshTimer = null
    void refreshLiveWatcher()
  }, delayMs)
}

function ensureLiveWatcher(port = 0, password = '') {
  if (port) activePort = Number(port)
  if (password) activePassword = password
  if (liveSocket || subscribers.size === 0) return

  const cfg = readObsLocalConfig()
  const finalPort = activePort || cfg.port || 4455
  const finalPass = activePassword || cfg.password || ''

  let ws
  try {
    ws = new WebSocket(`ws://127.0.0.1:${finalPort}`)
  } catch {
    scheduleReconnect()
    return
  }

  liveSocket = ws
  const pending = new Map()
  let seq = 0
  const req = (requestType, requestData = {}) =>
    new Promise((res, rej) => {
      if (ws.readyState !== 1) return rej(new Error('OBS socket not open'))
      const requestId = `live-${++seq}`
      pending.set(requestId, { res, rej })
      ws.send(JSON.stringify({ op: 6, d: { requestType, requestId, requestData } }))
    })

  let cleaned = false
  const cleanup = () => {
    if (cleaned) return
    cleaned = true
    if (liveSocket === ws) {
      liveSocket = null
      liveReq = null
    }
    for (const p of pending.values()) p.rej(new Error('OBS disconnected'))
    pending.clear()
    emitObsState(offlineSnapshot(readObsLocalConfig(), activePort))
    if (subscribers.size > 0) scheduleReconnect()
  }

  ws.addEventListener('error', cleanup)
  ws.addEventListener('close', cleanup)
  ws.addEventListener('message', (ev) => {
    let msg
    try { msg = JSON.parse(String(ev.data || '{}')) } catch { return }

    if (msg.op === 0) {
      const identify = { rpcVersion: 1, eventSubscriptions: 0xffffffff }
      const authStr = buildAuth(finalPass, msg.d?.authentication)
      if (authStr) identify.authentication = authStr
      ws.send(JSON.stringify({ op: 1, d: identify }))
      return
    }

    if (msg.op === 2) {
      liveReq = req
      void refreshLiveWatcher()
      return
    }

    if (msg.op === 7 && msg.d?.requestId) {
      const p = pending.get(msg.d.requestId)
      if (!p) return
      pending.delete(msg.d.requestId)
      if (msg.d?.requestStatus?.result) p.res(msg.d.responseData || {})
      else p.rej(new Error(msg.d?.requestStatus?.comment || 'OBS request failed'))
      return
    }

    if (msg.op === 5) {
      const eventType = msg.d?.eventType || ''
      if (
        eventType === 'CurrentProgramSceneChanged' ||
        eventType === 'SceneListChanged' ||
        eventType === 'SceneItemEnableStateChanged' ||
        eventType === 'SceneItemCreated' ||
        eventType === 'SceneItemRemoved' ||
        eventType === 'SceneItemListReindexed' ||
        eventType === 'StreamStateChanged' ||
        eventType === 'RecordStateChanged' ||
        eventType === 'CurrentSceneCollectionChanged' ||
        eventType === 'InputVolumeChanged' ||
        eventType === 'InputMuteStateChanged' ||
        eventType === 'InputCreated' ||
        eventType === 'InputRemoved' ||
        eventType === 'InputNameChanged'
      ) {
        scheduleRefresh(160)
      }
    }
  })
}

function scheduleReconnect() {
  if (reconnectTimer || subscribers.size === 0) return
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null
    ensureLiveWatcher(activePort, activePassword)
  }, 2000)
}

export function subscribeObs(fn, { port = 0, password = '' } = {}) {
  const effectivePass = password || getSavedObsPassword()
  subscribers.add(fn)
  if (!liveState) liveState = offlineSnapshot(readObsLocalConfig(), port)
  fn(liveState)
  ensureLiveWatcher(port, effectivePass)
  return () => {
    subscribers.delete(fn)
    if (subscribers.size === 0) {
      if (reconnectTimer) {
        clearTimeout(reconnectTimer)
        reconnectTimer = null
      }
      if (liveSocket) {
        try { liveSocket.close() } catch {}
        liveSocket = null
        liveReq = null
      }
    }
  }
}

export async function runObsAction({ action, value = '', sceneName = '', sceneItemId = 0, sceneItemIndex = 0, enabled = true, explicitMute = false, volumeMul = 1, port, password }) {
  const exec = async (req) => {
    if (action === 'scene') return { ok: true, data: await req('SetCurrentProgramScene', { sceneName: value }) }
    if (action === 'source') {
      return {
        ok: true,
        data: await req('SetSceneItemEnabled', {
          sceneName,
          sceneItemId: Number(sceneItemId),
          sceneItemEnabled: Boolean(enabled),
        }),
      }
    }
    if (action === 'source_index') {
      return {
        ok: true,
        data: await req('SetSceneItemIndex', {
          sceneName,
          sceneItemId: Number(sceneItemId),
          sceneItemIndex: Math.max(0, Number(sceneItemIndex)),
        }),
      }
    }
    if (action === 'volume') {
      const raw = Number(volumeMul)
      if (!Number.isFinite(raw)) return { ok: false, error: 'Invalid volume' }
      const mul = Math.max(0, Math.min(1, raw))
      return { ok: true, data: await req('SetInputVolume', { inputName: value, inputVolumeMul: mul }) }
    }
    if (action === 'mute') {
      if (explicitMute) {
        return { ok: true, data: await req('SetInputMute', { inputName: value, inputMuted: Boolean(enabled) }) }
      }
      return { ok: true, data: await req('ToggleInputMute', { inputName: value }) }
    }
    if (action === 'record') {
      if (value === 'stop') return { ok: true, data: await req('StopRecord') }
      if (value === 'start') return { ok: true, data: await req('StartRecord') }
      return { ok: true, data: await req('ToggleRecord') }
    }
    if (action === 'stream') {
      if (value === 'stop') return { ok: true, data: await req('StopStream') }
      if (value === 'start') return { ok: true, data: await req('StartStream') }
      return { ok: true, data: await req('ToggleStream') }
    }
    if (action === 'replay') {
      return { ok: true, data: await req('SaveReplayBuffer') }
    }
    return { ok: false, error: `Unknown OBS action: ${String(action || '')}` }
  }

  if (liveReq) {
    const res = await exec(liveReq)
    if (action !== 'volume') scheduleRefresh(220)
    if (action === 'stream' || action === 'record') {
      scheduleRefresh(1100)
      scheduleRefresh(2600)
    }
    return res
  }
  return withObsSocket({ port, password: password || getSavedObsPassword() }, exec)
}

export async function getObsStatus({ port, password }) {
  const cfg = readObsLocalConfig()
  const effectivePass = password || getSavedObsPassword()
  if (liveReq) {
    try {
      const snap = await fetchLiveSnapshot(liveReq, cfg, port)
      emitObsState(snap)
      return snap
    } catch {
      return offlineSnapshot(cfg, port)
    }
  }
  try {
    return await withObsSocket({ port, password: effectivePass }, (req) => fetchLiveSnapshot(req, cfg, port))
  } catch {
    return offlineSnapshot(cfg, port)
  }
}
