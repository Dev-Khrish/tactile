import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFile, spawn } from 'node:child_process'
import { promisify } from 'node:util'
import { fetchTrackMetadata } from './feeds.mjs'
import { getCorsHeaders } from './security.mjs'

const execFileAsync = promisify(execFile)
const WIN_WORKER = path.resolve('server/bridges/win-worker.ps1')

let mediaCache = { ts: 0, data: null }
let mixerCache = { ts: 0, data: null }
let systemCache = { ts: 0, data: null }
let gpuCache = { ts: 0, data: null }
let appsCache = { ts: 0, data: null }
let gamesCache = { ts: 0, data: null }

const inFlight = {
  mixer: null,
  spotify: null,
  system: null,
  apps: null,
  games: null,
  audioOutputs: null,
  processes: new Map(),
}

// Persistent dual PowerShell workers: pollWorker for background reads, actionWorker for immediate user actions
function createPsWorker() {
  const state = {
    proc: null,
    ready: false,
    stdoutBuf: '',
    reqId: 0,
    queue: Promise.resolve(),
    pending: new Map(),
  }

  const cleanup = (reason = 'Worker closed') => {
    if (state.proc) {
      try { state.proc.kill() } catch {}
      state.proc = null
    }
    state.ready = false
    state.stdoutBuf = ''
    for (const [, p] of state.pending) {
      clearTimeout(p.timer)
      p.reject(new Error(reason))
    }
    state.pending.clear()
  }

  const ensure = () => {
    if (state.proc && !state.proc.killed && state.proc.exitCode === null) {
      return state.proc
    }
    state.stdoutBuf = ''
    const proc = spawn(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-STA', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', WIN_WORKER],
      { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true },
    )
    proc.stdout.setEncoding('utf8')
    proc.stdout.on('data', (chunk) => {
      state.stdoutBuf += chunk
      let idx
      while ((idx = state.stdoutBuf.indexOf('\n')) !== -1) {
        const line = state.stdoutBuf.slice(0, idx).trim()
        state.stdoutBuf = state.stdoutBuf.slice(idx + 1)
        if (!line) continue
        try {
          const msg = JSON.parse(line)
          const p = state.pending.get(msg.id)
          if (!p) continue
          state.pending.delete(msg.id)
          clearTimeout(p.timer)
          state.ready = true
          if (msg.ok) p.resolve(msg.data)
          else p.reject(new Error(msg.error || 'Worker error'))
        } catch {}
      }
    })
    proc.on('exit', () => {
      if (state.proc === proc) cleanup('Worker exited')
    })
    proc.on('error', (err) => {
      if (state.proc === proc) cleanup(err?.message || 'Worker error')
    })
    state.proc = proc
    return proc
  }

  const call = (op, payload = {}, timeoutMs = 6000) => {
    if (process.platform !== 'win32') {
      return Promise.reject(new Error('Windows worker only supported on win32'))
    }
    const task = state.queue.then(
      () =>
        new Promise((resolve, reject) => {
          const proc = ensure()
          const id = ++state.reqId
          const effectiveTimeout = state.ready ? timeoutMs : Math.max(timeoutMs, 15000)
          const timer = setTimeout(() => {
            state.pending.delete(id)
            cleanup(`Worker timeout on ${op}`)
            reject(new Error(`Worker timeout on ${op}`))
          }, effectiveTimeout)

          state.pending.set(id, { resolve, reject, timer })
          try {
            proc.stdin.write(JSON.stringify({ id, op, ...payload }) + '\n')
          } catch (err) {
            state.pending.delete(id)
            clearTimeout(timer)
            cleanup(err?.message || 'Worker write failed')
            reject(err)
          }
        }),
    )
    state.queue = task.catch(() => {})
    return task
  }

  return { call, cleanup }
}

const pollWorker = createPsWorker()
const actionWorker = createPsWorker()
let prevCpuSample = null

for (const sig of ['exit', 'SIGINT', 'SIGTERM']) {
  process.once(sig, () => {
    pollWorker.cleanup('Process exiting')
    actionWorker.cleanup('Process exiting')
  })
}

function callWorker(op, payload = {}, timeoutMs = 6000) {
  return pollWorker.call(op, payload, timeoutMs)
}

function callActionWorker(op, payload = {}, timeoutMs = 6000) {
  return actionWorker.call(op, payload, timeoutMs)
}

export async function getMixerState() {
  const now = Date.now()
  if (mixerCache.data && now - mixerCache.ts < 900) return mixerCache.data
  if (inFlight.mixer) return inFlight.mixer
  inFlight.mixer = (async () => {
    try {
      const raw = await callWorker('audio_status', {}, 8000)
      const payload = { live: true, ...(raw || {}) }
      mixerCache = { ts: Date.now(), data: payload }
      return payload
    } catch {
      return mixerCache.data || { live: false, sessions: [] }
    } finally {
      inFlight.mixer = null
    }
  })()
  return inFlight.mixer
}

export async function setMixer(body) {
  const b = body && typeof body === 'object' ? body : {}
  const rawVol = Number(b.volume)
  const payload = {
    target: String(b.target || 'master'),
    volume: typeof b.volume === 'number' && Number.isFinite(rawVol) ? Math.max(0, Math.min(100, Math.round(rawVol))) : null,
    mute: typeof b.muted === 'boolean' ? (b.muted ? 'true' : 'false') : null,
  }
  const result = await callActionWorker('audio_set', payload, 6000)
  mixerCache.ts = 0
  return result
}

export async function getSpotifyState() {
  const now = Date.now()
  if (mediaCache.data && now - mediaCache.ts < 1100) return mediaCache.data
  if (inFlight.spotify) return inFlight.spotify
  inFlight.spotify = (async () => {
    let raw
    try {
      raw = await callWorker('media_status', {}, 8000)
    } catch {
      inFlight.spotify = null
      return mediaCache.data || { active: false }
    }

    if (!raw?.active || !raw.title) {
      const empty = { active: false }
      mediaCache = { ts: Date.now(), data: empty }
      inFlight.spotify = null
      return empty
    }

    try {
      const meta = await fetchTrackMetadata(raw.artist || '', raw.title || '', raw.album || '', raw.duration || 0)
      const payload = {
        active: true,
        app: raw.app || 'Spotify',
        title: raw.title,
        artist: raw.artist || 'Unknown Artist',
        album: raw.album || '',
        playing: Boolean(raw.playing),
        shuffle: Boolean(raw.shuffle),
        repeat: Boolean(raw.repeat),
        position: Number(raw.position || 0),
        duration: Number(raw.duration || 0),
        coverUrl: raw.thumbnail || meta.coverUrl || '/dk/aurora.jpg',
        syncedLyrics: meta.syncedLyrics,
        lyrics: meta.lyrics.length > 0 ? meta.lyrics : ['♪ Instrumental / Lyrics unavailable'],
      }
      mediaCache = { ts: Date.now(), data: payload }
      return payload
    } finally {
      inFlight.spotify = null
    }
  })()
  return inFlight.spotify
}

export async function controlSpotify(parsed) {
  const action = parsed.action
  const arg =
    action === 'seek'
      ? `seek:${Number(parsed.position || 0)}`
      : action === 'shuffle'
        ? `shuffle:${Boolean(parsed.value)}`
        : action === 'repeat'
          ? `repeat:${Boolean(parsed.value)}`
          : String(action || 'toggle')
  const result = await callActionWorker('media_control', { arg }, 6000)
  mediaCache.ts = 0
  return result
}

export async function getProcesses(mode = 'apps') {
  const key = mode === 'advanced' ? 'advanced' : 'apps'
  if (inFlight.processes.has(key)) return inFlight.processes.get(key)
  const p = (async () => {
    try {
      const parsed = await callWorker('processes', { mode: key }, 6000)
      return Array.isArray(parsed) ? parsed : parsed ? [parsed] : []
    } finally {
      inFlight.processes.delete(key)
    }
  })()
  inFlight.processes.set(key, p)
  return p
}

export async function killProcessByName(name) {
  const clean = String(name || '').trim().replace(/\.exe$/i, '')
  if (!clean || /[\\/:*?"<>|]/.test(clean)) throw new Error('Invalid process name')
  if (process.platform !== 'win32') {
    await execFileAsync('pkill', ['-9', '-x', clean], { timeout: 5000 })
    return
  }

  try {
    const res = await callActionWorker('kill_process', { name: clean }, 8000)
    if (res && res.ok === false) {
      throw new Error(res.error || `Could not terminate ${clean}`)
    }
    return
  } catch (err) {
    const msg = String(err?.message || err)
    if (/Access denied/i.test(msg)) throw err
  }

  // Fallback if worker was busy/restarting
  try {
    await execFileAsync('taskkill.exe', ['/F', '/IM', `${clean}.exe`], { windowsHide: true, timeout: 6000 })
  } catch (err) {
    const msg = String(err?.stderr || err?.stdout || err?.message || err)
    if (/not found/i.test(msg)) return
    throw new Error(/access is denied/i.test(msg) ? `Access denied — ${clean} requires Administrator` : msg)
  }
}

export async function getWindowsClipboard() {
  const res = await callActionWorker('clipboard_get', {}, 3000)
  return String(res?.text || '').replace(/\r?\n$/, '')
}

export async function setWindowsClipboard(text) {
  await callActionWorker('clipboard_set', { text: String(text ?? '') }, 3000)
}

export async function pasteToWindows(text) {
  await callActionWorker('clipboard_paste', { text: String(text ?? '') }, 4000)
}

export async function openUrlOnWindows(url) {
  let safeUrl
  try {
    const parsed = new URL(String(url || '').trim())
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new Error('Unsupported URL protocol')
    safeUrl = parsed.toString()
  } catch {
    throw new Error('Invalid URL')
  }
  if (process.platform === 'darwin') {
    await execFileAsync('open', [safeUrl], { timeout: 5000 })
    return
  }
  if (process.platform !== 'win32') {
    await execFileAsync('xdg-open', [safeUrl], { timeout: 5000 })
    return
  }
  try {
    await callActionWorker('open_url', { url: safeUrl }, 5000)
  } catch {
    const child = spawn('rundll32.exe', ['url.dll,FileProtocolHandler', safeUrl], { detached: true, stdio: 'ignore', windowsHide: true })
    child.unref()
  }
}

export async function launchAppOnWindows(target) {
  if (process.platform === 'darwin') {
    await execFileAsync('open', ['-a', target], { timeout: 5000 })
    return
  }
  if (process.platform !== 'win32') {
    await execFileAsync('xdg-open', [target], { timeout: 5000 })
    return
  }
  await callActionWorker('launch_app', { target }, 5000)
}

export async function listInstalledApps() {
  if (process.platform !== 'win32') return []
  const now = Date.now()
  if (appsCache.data && now - appsCache.ts < 30000) return appsCache.data
  try {
    const raw = await callWorker('list_apps', {}, 8000)
    const list = Array.isArray(raw) ? raw : raw ? [raw] : []
    appsCache = { ts: Date.now(), data: list }
    return list
  } catch {
    return appsCache.data || []
  }
}

export async function sendHotkeyOnWindows(keys) {
  if (process.platform !== 'win32') throw new Error('Hotkeys are only supported on Windows')
  await callActionWorker('hotkey', { keys: String(keys || '') }, 4000)
}

export async function typeTextOnWindows(text) {
  if (process.platform !== 'win32') throw new Error('Typing is only supported on Windows')
  await callActionWorker('type_text', { text: String(text || '') }, 4000)
}

export async function runScriptOnWindows(script) {
  if (process.platform !== 'win32') throw new Error('Scripts are only supported on Windows')
  await callActionWorker('run_script', { script: String(script || '') }, 5000)
}

export async function runPowerActionOnWindows(action) {
  if (process.platform !== 'win32') throw new Error('Power actions are only supported on Windows')
  await callActionWorker('power', { action: String(action || '') }, 5000)
}

export async function listAudioOutputsOnWindows() {
  if (process.platform !== 'win32') return []
  if (inFlight.audioOutputs) return inFlight.audioOutputs
  inFlight.audioOutputs = (async () => {
    try {
      const raw = await callWorker('audio_outputs_list', {}, 5000)
      return Array.isArray(raw) ? raw : raw ? [raw] : []
    } finally {
      inFlight.audioOutputs = null
    }
  })()
  return inFlight.audioOutputs
}

export async function switchAudioOutputOnWindows(targetId = 'next') {
  if (process.platform !== 'win32') return { ok: false }
  return await callActionWorker('audio_outputs_switch', { targetId: String(targetId || 'next') }, 5000)
}

export async function getActiveWindowProcess() {
  if (process.platform !== 'win32') return { processName: '' }
  try {
    return await callWorker('active_window', {}, 2500)
  } catch {
    return { processName: '' }
  }
}

export async function controlSoundOnWindows(action, soundPath = '') {
  if (process.platform !== 'win32') return { ok: false }
  return await callActionWorker('sound', { action: String(action || 'play'), path: String(soundPath || '') }, 5000)
}

export async function listInstalledGames() {
  if (process.platform !== 'win32') return []
  const now = Date.now()
  if (gamesCache.data && now - gamesCache.ts < 30000) return gamesCache.data

  const games = []
  const seen = new Set()
  const addGame = (g) => {
    const key = `${g.source}:${g.name.toLowerCase()}`
    if (seen.has(key)) return
    seen.add(key)
    games.push(g)
  }

  // 1. Steam games across all library folders
  const steamRoots = [
    path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Steam'),
    path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Steam'),
  ]
  const libDirs = new Set()
  for (const root of steamRoots) {
    const appsDir = path.join(root, 'steamapps')
    if (fs.existsSync(appsDir)) libDirs.add(appsDir)
    const vdfPath = path.join(appsDir, 'libraryfolders.vdf')
    if (fs.existsSync(vdfPath)) {
      try {
        const vdf = fs.readFileSync(vdfPath, 'utf8')
        for (const m of vdf.matchAll(/"path"\s+"([^"]+)"/g)) {
          const libPath = path.join(m[1].replace(/\\\\/g, '\\'), 'steamapps')
          if (fs.existsSync(libPath)) libDirs.add(libPath)
        }
      } catch {}
    }
  }
  for (const appsDir of libDirs) {
    try {
      for (const file of fs.readdirSync(appsDir)) {
        if (!/^appmanifest_(\d+)\.acf$/i.test(file)) continue
        const acf = fs.readFileSync(path.join(appsDir, file), 'utf8')
        const appid = acf.match(/"appid"\s+"(\d+)"/i)?.[1]
        const name = acf.match(/"name"\s+"([^"]+)"/i)?.[1]
        if (!appid || !name) continue
        if (/steamworks common redistributables|proton|steam linux runtime/i.test(name)) continue
        addGame({
          id: `steam-${appid}`,
          name,
          source: 'Steam',
          launchUri: `steam://rungameid/${appid}`,
          coverUrl: `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${appid}/header.jpg`,
        })
      }
    } catch {}
  }

  // 2. Epic Games manifests
  const epicDir = path.join(process.env.ProgramData || 'C:\\ProgramData', 'Epic', 'EpicGamesLauncher', 'Data', 'Manifests')
  if (fs.existsSync(epicDir)) {
    try {
      for (const file of fs.readdirSync(epicDir)) {
        if (!file.endsWith('.item')) continue
        const item = JSON.parse(fs.readFileSync(path.join(epicDir, file), 'utf8'))
        const name = item?.DisplayName
        const ns = item?.CatalogNamespace
        const cid = item?.CatalogItemId
        const appName = item?.AppName
        if (!name || !appName || /ue_|unreal engine|directx|launcher/i.test(name)) continue
        const launchUri =
          ns && cid
            ? `com.epicgames.launcher://apps/${encodeURIComponent(`${ns}:${cid}:${appName}`)}?action=launch&silent=true`
            : `com.epicgames.launcher://apps/${encodeURIComponent(appName)}?action=launch&silent=true`
        addGame({
          id: `epic-${appName}`,
          name,
          source: 'Epic Games',
          launchUri,
          coverUrl: '',
        })
      }
    } catch {}
  }

  // 3. Xbox / PC Game Pass folder (C:\XboxGames)
  const xboxDir = path.join(process.env.SystemDrive ? `${process.env.SystemDrive}\\` : 'C:\\', 'XboxGames')
  if (fs.existsSync(xboxDir)) {
    try {
      for (const entry of fs.readdirSync(xboxDir, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue
        const contentDir = path.join(xboxDir, entry.name, 'Content')
        if (!fs.existsSync(contentDir)) continue
        const exe = fs.readdirSync(contentDir).find((f) => f.toLowerCase().endsWith('.exe') && !/helper|crash|redist/i.test(f))
        if (!exe) continue
        addGame({
          id: `xbox-${entry.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
          name: entry.name,
          source: 'Xbox',
          launchUri: path.join(contentDir, exe),
          coverUrl: '',
        })
      }
    } catch {}
  }

  games.sort((a, b) => a.name.localeCompare(b.name))
  gamesCache = { ts: Date.now(), data: games }
  return games
}

function sampleCpuBreakdown() {
  const cpus = os.cpus()
  let idle = 0
  let user = 0
  let sys = 0
  let total = 0
  for (const cpu of cpus) {
    const t = cpu.times
    idle += t.idle
    user += t.user + t.nice
    sys += t.sys + t.irq
    total += t.user + t.nice + t.sys + t.idle + t.irq
  }
  if (!prevCpuSample) {
    prevCpuSample = { idle, user, sys, total }
    return { pct: 0, userPct: 0, sysPct: 0, idlePct: 100 }
  }
  const dIdle = Math.max(0, idle - prevCpuSample.idle)
  const dUser = Math.max(0, user - prevCpuSample.user)
  const dSys = Math.max(0, sys - prevCpuSample.sys)
  const dTotal = Math.max(0, total - prevCpuSample.total)
  prevCpuSample = { idle, user, sys, total }
  if (dTotal <= 0) return { pct: 0, userPct: 0, sysPct: 0, idlePct: 100 }
  const round1 = (v) => Math.round(v * 10) / 10
  return {
    pct: Math.max(0, Math.min(100, Math.round(((dTotal - dIdle) / dTotal) * 100))),
    userPct: round1((dUser / dTotal) * 100),
    sysPct: round1((dSys / dTotal) * 100),
    idlePct: round1((dIdle / dTotal) * 100),
  }
}

let netCache = { ts: 0, rxBytes: 0, txBytes: 0, rxKbps: 0, txKbps: 0 }
let netInFlight = null
function refreshNetworkStatsBg() {
  const now = Date.now()
  if (netInFlight || now - netCache.ts < 12000 || process.platform !== 'win32') return
  netInFlight = execFileAsync(
    'powershell.exe',
    [
      '-NoProfile',
      '-Command',
      '$s = Get-NetAdapterStatistics | Where-Object { $_.ReceivedBytes -gt 0 -or $_.SentBytes -gt 0 } | Measure-Object ReceivedBytes,SentBytes -Sum; "$($s[0].Sum),$($s[1].Sum)"',
    ],
    { timeout: 2200, windowsHide: true },
  )
    .then(({ stdout }) => {
      const [rxRaw, txRaw] = String(stdout || '').trim().split(',')
      const rxBytes = Number(rxRaw) || 0
      const txBytes = Number(txRaw) || 0
      const t = Date.now()
      const dtSec = netCache.ts > 0 ? Math.max(0.5, (t - netCache.ts) / 1000) : 0
      let rxKbps = 0
      let txKbps = 0
      if (dtSec > 0 && netCache.rxBytes > 0 && rxBytes >= netCache.rxBytes) {
        rxKbps = Math.round(((rxBytes - netCache.rxBytes) / 1024 / dtSec) * 10) / 10
      }
      if (dtSec > 0 && netCache.txBytes > 0 && txBytes >= netCache.txBytes) {
        txKbps = Math.round(((txBytes - netCache.txBytes) / 1024 / dtSec) * 10) / 10
      }
      netCache = { ts: t, rxBytes, txBytes, rxKbps, txKbps }
    })
    .catch(() => {})
    .finally(() => {
      netInFlight = null
    })
}

async function sampleGpuStats() {
  const now = Date.now()
  if (now - gpuCache.ts < 4500) return gpuCache.data
  try {
    const { stdout } = await execFileAsync(
      'nvidia-smi',
      ['--query-gpu=name,utilization.gpu,temperature.gpu,memory.used,memory.total', '--format=csv,noheader,nounits'],
      { timeout: 1200, windowsHide: true },
    )
    const line = String(stdout || '').trim().split(/\r?\n/)[0]
    if (!line) {
      gpuCache = { ts: now, data: null }
      return null
    }
    const [name, util, temp, memUsed, memTotal] = line.split(',').map((s) => s.trim())
    const data = {
      name: name || 'GPU',
      pct: Math.max(0, Math.min(100, Math.round(Number(util) || 0))),
      tempC: Math.round(Number(temp) || 0),
      memUsedMb: Math.round(Number(memUsed) || 0),
      memTotalMb: Math.round(Number(memTotal) || 0),
    }
    gpuCache = { ts: now, data }
    return data
  } catch {
    gpuCache = { ts: now, data: null }
    return null
  }
}

function listFixedDisks() {
  if (process.platform !== 'win32') {
    try {
      const st = fs.statfsSync('/')
      const totalGb = Math.round(((st.blocks * st.bsize) / 1024 ** 3) * 10) / 10
      const freeGb = Math.round(((st.bavail * st.bsize) / 1024 ** 3) * 10) / 10
      const usedGb = Math.round(Math.max(0, totalGb - freeGb) * 10) / 10
      return [{ drive: '/', totalGb, usedGb, freeGb, pct: totalGb > 0 ? Math.round((usedGb / totalGb) * 100) : 0 }]
    } catch {
      return []
    }
  }
  const disks = []
  for (let code = 67; code <= 90; code++) {
    const letter = String.fromCharCode(code)
    const root = `${letter}:\\`
    try {
      const st = fs.statfsSync(root)
      if (!st || !st.blocks) continue
      const totalGb = Math.round(((st.blocks * st.bsize) / 1024 ** 3) * 10) / 10
      const freeGb = Math.round(((st.bavail * st.bsize) / 1024 ** 3) * 10) / 10
      const usedGb = Math.round(Math.max(0, totalGb - freeGb) * 10) / 10
      if (totalGb < 1) continue
      disks.push({
        drive: `${letter}:`,
        totalGb,
        usedGb,
        freeGb,
        pct: totalGb > 0 ? Math.round((usedGb / totalGb) * 100) : 0,
      })
    } catch {}
  }
  return disks
}

export async function getSystemStats() {
  const now = Date.now()
  if (systemCache.data && now - systemCache.ts < 2000) return systemCache.data
  if (inFlight.system) return inFlight.system
  inFlight.system = (async () => {
    try {
      const cpus = os.cpus() || []
      const totalGb = Math.round((os.totalmem() / 1024 ** 3) * 10) / 10
      const freeGb = Math.round((os.freemem() / 1024 ** 3) * 10) / 10
      const usedGb = Math.round((totalGb - freeGb) * 10) / 10
      const ramPct = totalGb > 0 ? Math.round((usedGb / totalGb) * 100) : 0

      const disks = listFixedDisks()
      const primary = disks[0] || { drive: 'C:', totalGb: 0, usedGb: 0, freeGb: 0, pct: 0 }
      const gpu = await sampleGpuStats()
      const cpu = sampleCpuBreakdown()
      refreshNetworkStatsBg()

      const parsed = {
        ok: true,
        hostname: os.hostname(),
        cpuPct: cpu.pct,
        cpuUserPct: cpu.userPct,
        cpuSysPct: cpu.sysPct,
        cpuIdlePct: cpu.idlePct,
        cpuCores: cpus.length,
        cpuModel: (cpus[0]?.model || 'CPU').replace(/\s+/g, ' ').trim(),
        ramUsedGb: usedGb,
        ramTotalGb: totalGb,
        ramFreeGb: freeGb,
        ramPct,
        diskPct: primary.pct,
        diskFreeGb: Math.round(primary.freeGb),
        diskTotalGb: primary.totalGb,
        diskUsedGb: primary.usedGb,
        disks,
        gpu,
        net: { rxKbps: netCache.rxKbps, txKbps: netCache.txKbps },
        uptimeHours: Math.floor(os.uptime() / 3600),
        uptimeSec: Math.floor(os.uptime()),
      }
      systemCache = { ts: Date.now(), data: parsed }
      return parsed
    } catch {
      return systemCache.data || { ok: false }
    } finally {
      inFlight.system = null
    }
  })()
  return inFlight.system
}

export function getPicoDeckLayout() {
  const localAppData = process.env.LOCALAPPDATA
  if (!localAppData) return { available: false }
  const refFile = path.join(localAppData, 'PicoDeckStudio', 'tablet-reference.json')
  try {
    const data = JSON.parse(fs.readFileSync(refFile, 'utf8'))
    if (data?.version === 1 && Array.isArray(data.keys) && data.keys.length === 12) {
      return { available: true, layout: data }
    }
  } catch {}
  return { available: false }
}

const picoClients = new Set()
let picoWatcher = null
let picoPollTimer = null
let picoPingTimer = null
let picoLastRaw = ''

function startSharedPicoWatcher() {
  if (picoWatcher || picoPollTimer) return
  const localAppData = process.env.LOCALAPPDATA
  const pressFile = localAppData ? path.join(localAppData, 'PicoDeckStudio', 'tablet-press.json') : null
  if (!pressFile) return

  const check = () => {
    fs.promises.readFile(pressFile, 'utf8')
      .then((txt) => {
        const raw = txt.trim()
        if (raw && raw !== picoLastRaw) {
          const skipFirst = picoLastRaw === ''
          picoLastRaw = raw
          if (!skipFirst) {
            const payload = `data: ${raw}\n\n`
            for (const client of picoClients) {
              try { client.write(payload) } catch { picoClients.delete(client) }
            }
          }
        }
      })
      .catch(() => {})
  }

  check()
  try {
    const dir = path.dirname(pressFile)
    if (fs.existsSync(dir)) {
      picoWatcher = fs.watch(dir, (_ev, fname) => {
        if (!fname || fname === 'tablet-press.json') check()
      })
      picoWatcher.on('error', () => {})
    }
  } catch {}
  // Lightweight shared fallback poll (150ms) only while clients are connected
  picoPollTimer = setInterval(check, 150)
  picoPingTimer = setInterval(() => {
    for (const client of picoClients) {
      try { client.write(': ping\n\n') } catch { picoClients.delete(client) }
    }
  }, 15000)
}

function stopSharedPicoWatcher() {
  if (picoWatcher) {
    try { picoWatcher.close() } catch {}
    picoWatcher = null
  }
  if (picoPollTimer) { clearInterval(picoPollTimer); picoPollTimer = null }
  if (picoPingTimer) { clearInterval(picoPingTimer); picoPingTimer = null }
  picoLastRaw = ''
}

export function streamPicoDeckPresses(req, res) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    ...getCorsHeaders(req),
  })
  try { res.write(': ok\n\n') } catch {}
  picoClients.add(res)
  startSharedPicoWatcher()
  req.on('close', () => {
    picoClients.delete(res)
    if (picoClients.size === 0) stopSharedPicoWatcher()
  })
}
