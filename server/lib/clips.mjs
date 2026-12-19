import { execFileSync, spawn, spawnSync } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { ReplayRecorder } from '../../standalone-recorder/recorder.mjs'
import { sendHotkeyOnWindows } from './windows.mjs'

const CLIPS_DIR = path.resolve('server/data/clips')
const BUFFER_DIR = path.resolve('server/data/clips_buffer')
const THUMBS_DIR = path.resolve('server/data/clips_thumbs')
const PREVIEWS_DIR = path.resolve('server/data/clips_previews')
const ACTIVITY_PATH = path.resolve('server/data/clips_activity.json')
const SETTINGS_PATH = path.resolve('server/data/clips_settings.json')
const LOOPBACK_CS = path.resolve('server/bin/wasapi-loopback.cs')
const LOOPBACK_EXE = path.resolve('server/bin/wasapi-loopback.exe')

let replayRec = null
let replayIncludeMic = false
let ffmpegProc = null
let loopbackProc = null
let bufferError = ''
let bufferStartedAt = 0
let cachedMicName = null
let shadowplayCheck = { ts: 0, running: false }
const durationCache = new Map()
const clipRegistry = new Map() // safeId -> { fullPath, thumbPath, previewPath }
const previewJobs = new Map() // safeId -> Promise<string>
let activityStore = null
let settingsStore = null

function getActiveClipsDir() {
  const s = loadClipSettings()
  return s.saveDir || CLIPS_DIR
}

function loadClipSettings() {
  if (settingsStore) return settingsStore
  try {
    if (fs.existsSync(SETTINGS_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(SETTINGS_PATH, 'utf8'))
      const rawDir = typeof parsed?.saveDir === 'string' ? parsed.saveDir.trim() : ''
      settingsStore = {
        durationSec: Math.min(1800, Math.max(10, Number(parsed?.durationSec) || 90)),
        showTopBarControls: parsed?.showTopBarControls !== false,
        saveDir: rawDir ? path.resolve(rawDir) : CLIPS_DIR,
      }
      return settingsStore
    }
  } catch {}
  settingsStore = { durationSec: 90, showTopBarControls: true, saveDir: CLIPS_DIR }
  return settingsStore
}

export function updateClipSettings({ durationSec, showTopBarControls, saveDir } = {}) {
  const cur = loadClipSettings()
  const rawDir = typeof saveDir === 'string' ? saveDir.trim() : undefined
  const nextDir = rawDir === undefined ? cur.saveDir : rawDir ? path.resolve(rawDir) : CLIPS_DIR
  if (nextDir !== cur.saveDir) {
    try {
      fs.mkdirSync(nextDir, { recursive: true })
    } catch (err) {
      return { ok: false, error: `Invalid save folder: ${String(err?.message || err)}` }
    }
  }
  const next = {
    durationSec:
      durationSec !== undefined
        ? Math.min(1800, Math.max(10, Math.round(Number(durationSec) || 90)))
        : cur.durationSec,
    showTopBarControls:
      typeof showTopBarControls === 'boolean' ? showTopBarControls : cur.showTopBarControls,
    saveDir: nextDir,
  }
  settingsStore = next
  try {
    fs.mkdirSync(path.dirname(SETTINGS_PATH), { recursive: true })
    fs.writeFileSync(SETTINGS_PATH, JSON.stringify(next), 'utf8')
  } catch {}
  if (replayRec?.status().recording) {
    replayRec.maxDurationSec = next.durationSec
    replayRec.outputDir = next.saveDir
    replayRec.deque.maxDurationSec = next.durationSec
    replayRec.deque.maxBytes = Math.ceil(((replayRec.bitrateMbps * 1024 * 1024) / 8) * (next.durationSec + 10))
    replayRec.audioRing.maxDurationSec = next.durationSec
    replayRec.micRing.maxDurationSec = next.durationSec
  }
  clipRegistry.clear()
  return { ok: true, ...next }
}

function loadActivity() {
  if (activityStore) return activityStore
  try {
    if (fs.existsSync(ACTIVITY_PATH)) {
      activityStore = JSON.parse(fs.readFileSync(ACTIVITY_PATH, 'utf8'))
      return activityStore
    }
  } catch {}
  activityStore = {}
  return activityStore
}

export function recordClipActivity(id, kind = 'play') {
  const cleanId = path.basename(String(id || '')).replace(/[^a-zA-Z0-9._-]/g, '')
  if (!cleanId) return { ok: false }
  const act = loadActivity()
  const cur = act[cleanId] || { plays: 0, hovers: 0, lastAt: 0 }
  if (kind === 'play') cur.plays += 1
  else cur.hovers += 1
  cur.lastAt = Date.now()
  act[cleanId] = cur
  try {
    fs.mkdirSync(path.dirname(ACTIVITY_PATH), { recursive: true })
    fs.writeFileSync(ACTIVITY_PATH, JSON.stringify(act), 'utf8')
  } catch {}
  if (kind === 'hover' || kind === 'play') {
    void getOrCreateClipPreview(`${cleanId}.mp4`)
  }
  return { ok: true }
}

function getShadowPlayDir() {
  const home = process.env.USERPROFILE || process.env.HOME || ''
  if (!home) return ''
  const p = path.join(home, 'Videos', 'NVIDIA')
  return fs.existsSync(p) ? p : ''
}

function isShadowPlayRunning() {
  const now = Date.now()
  if (now - shadowplayCheck.ts < 8000) return shadowplayCheck.running
  try {
    const out = execFileSync(
      'tasklist',
      ['/FI', 'IMAGENAME eq NVIDIA Overlay.exe', '/NH'],
      { encoding: 'utf8', windowsHide: true, timeout: 2500 },
    )
    const running = /NVIDIA Overlay\.exe/i.test(out)
    shadowplayCheck = { ts: now, running }
    return running
  } catch {
    shadowplayCheck = { ts: now, running: false }
    return false
  }
}

function findBin(name) {
  const winGet = path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WinGet', 'Links', `${name}.exe`)
  if (fs.existsSync(winGet)) return winGet
  return name
}

function ensureLoopbackExe() {
  if (fs.existsSync(LOOPBACK_EXE)) return LOOPBACK_EXE
  const csc = 'C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe'
  if (!fs.existsSync(csc) || !fs.existsSync(LOOPBACK_CS)) return ''
  execFileSync(csc, ['/nologo', '/optimize', `/out:${LOOPBACK_EXE}`, LOOPBACK_CS], { windowsHide: true })
  return fs.existsSync(LOOPBACK_EXE) ? LOOPBACK_EXE : ''
}

function detectMicDevice() {
  if (cachedMicName !== null) return cachedMicName
  try {
    const ffmpeg = findBin('ffmpeg')
    const res = spawnSync(ffmpeg, ['-hide_banner', '-list_devices', 'true', '-f', 'dshow', '-i', 'dummy'], {
      encoding: 'utf8',
      windowsHide: true,
      timeout: 4000,
    })
    const out = `${res.stdout || ''}\n${res.stderr || ''}`
    const m = out.match(/"([^"]+)"\s*\(audio\)/)
    cachedMicName = m?.[1] || ''
    return cachedMicName
  } catch {
    cachedMicName = ''
    return ''
  }
}

function findFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer()
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address()
      const port = typeof addr === 'object' && addr ? addr.port : 48765
      srv.close(() => resolve(port))
    })
    srv.on('error', reject)
  })
}

export function stopClipBuffer() {
  if (replayRec) {
    try { replayRec.stop() } catch {}
    replayRec = null
  }
  if (loopbackProc) {
    try { loopbackProc.kill() } catch {}
    loopbackProc = null
  }
  if (ffmpegProc) {
    try { ffmpegProc.kill() } catch {}
    ffmpegProc = null
  }
  bufferStartedAt = 0
  return { ok: true, buffering: false, includeMic: replayIncludeMic }
}

process.on('exit', () => {
  stopClipBuffer()
})

export async function setClipMic(enabled) {
  replayIncludeMic = Boolean(enabled)
  if (replayRec?.status().recording) {
    stopClipBuffer()
    return await startClipBuffer({ includeMic: replayIncludeMic })
  }
  return { ok: true, buffering: false, includeMic: replayIncludeMic }
}

export async function startClipBuffer({ includeMic, durationSec } = {}) {
  if (typeof includeMic === 'boolean') replayIncludeMic = includeMic
  if (durationSec !== undefined) updateClipSettings({ durationSec })
  const settings = loadClipSettings()
  if (replayRec?.status().recording) {
    const st = replayRec.status()
    return {
      ok: true,
      buffering: true,
      startedAt: st.startedAt,
      maxDurationSec: settings.durationSec,
      includeMic: replayIncludeMic,
      micDevice: detectMicDevice(),
    }
  }
  bufferError = ''
  const activeDir = getActiveClipsDir()
  fs.mkdirSync(activeDir, { recursive: true })
  replayRec = new ReplayRecorder({
    maxDurationSec: settings.durationSec,
    outputDir: activeDir,
    includeMic: replayIncludeMic,
  })
  const res = await replayRec.start()
  if (!res?.ok) {
    bufferError = res?.error || 'Failed to start replay recorder'
    replayRec = null
    bufferStartedAt = 0
    return { ok: false, buffering: false, maxDurationSec: settings.durationSec, includeMic: replayIncludeMic, error: bufferError }
  }
  bufferStartedAt = res.startedAt || Date.now()
  return {
    ok: true,
    buffering: true,
    startedAt: bufferStartedAt,
    maxDurationSec: settings.durationSec,
    includeMic: replayIncludeMic,
    micDevice: detectMicDevice(),
  }
}

function getCachedDuration(filePath, mtimeMs) {
  const key = `${filePath}:${mtimeMs}`
  if (durationCache.has(key)) return durationCache.get(key)
  // Probe asynchronously in background so GET /api/clips never blocks
  setImmediate(() => {
    if (durationCache.has(key)) return
    try {
      const ffprobe = findBin('ffmpeg').replace(/ffmpeg(\.exe)?$/i, 'ffprobe$1')
      const out = execFileSync(
        ffprobe,
        ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', filePath],
        { encoding: 'utf8', windowsHide: true, timeout: 2500 },
      )
      const sec = Number(out.trim())
      durationCache.set(key, Number.isFinite(sec) ? Math.round(sec) : 90)
    } catch {
      durationCache.set(key, 90)
    }
  })
  return 90
}

function ensureThumb(videoPath, thumbPath) {
  if (fs.existsSync(thumbPath)) return true
  try {
    fs.mkdirSync(path.dirname(thumbPath), { recursive: true })
    const ffmpeg = findBin('ffmpeg')
    execFileSync(
      ffmpeg,
      ['-y', '-ss', '0.5', '-i', videoPath, '-vframes', '1', '-q:v', '5', '-vf', 'scale=480:-1', thumbPath],
      { windowsHide: true, timeout: 4500 },
    )
    return fs.existsSync(thumbPath)
  } catch {
    return false
  }
}

export async function toggleShadowPlayReplay() {
  if (!isShadowPlayRunning()) {
    return { ok: false, error: 'NVIDIA Overlay is not running.' }
  }
  await sendHotkeyOnWindows('Alt+Shift+F10')
  return { ok: true, toggled: true }
}

export async function saveClip({ durationSec, mode = 'auto' } = {}) {
  const settings = loadClipSettings()
  const activeDir = getActiveClipsDir()
  const targetSec = Math.min(1800, Math.max(5, Math.round(Number(durationSec) || settings.durationSec)))
  fs.mkdirSync(activeDir, { recursive: true })
  const useShadowPlay = mode === 'shadowplay' || (mode === 'auto' && isShadowPlayRunning() && !ffmpegProc)

  if (useShadowPlay) {
    const spDir = getShadowPlayDir()
    const beforeNewest = listShadowPlayFiles(spDir)[0]?.mtimeMs || 0
    try {
      await sendHotkeyOnWindows('Alt+F10')
    } catch (err) {
      return { ok: false, error: `Could not trigger ShadowPlay Alt+F10: ${String(err?.message || err)}` }
    }

    // Wait up to 3.5s for ShadowPlay to flush the new .mp4 file
    for (let i = 0; i < 7; i++) {
      await new Promise((r) => setTimeout(r, 500))
      const latest = listShadowPlayFiles(spDir)[0]
      if (latest && latest.mtimeMs > beforeNewest) {
        const list = listClips()
        return { ok: true, mode: 'shadowplay', clip: list[0] }
      }
    }
    return {
      ok: true,
      mode: 'shadowplay',
      triggered: true,
      message: 'Sent Alt+F10 to ShadowPlay (make sure Instant Replay is ON in Alt+Z).',
    }
  }

  if (replayRec?.status().recording) {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
    const id = `clip_${stamp}`
    const outMp4 = path.join(activeDir, `${id}.mp4`)
    const outJpg = path.join(activeDir, `${id}.jpg`)
    const res = await replayRec.saveReplay(targetSec, outMp4)
    if (!res?.ok) {
      return { ok: false, error: res?.error || 'Failed to save replay clip' }
    }
    ensureThumb(outMp4, outJpg)
    const st = fs.statSync(outMp4)
    const actualSec = getCachedDuration(outMp4, st.mtimeMs) || res.durationSec || targetSec
    return {
      ok: true,
      mode: 'buffer',
      clip: {
        id,
        name: id,
        source: 'Buffer',
        durationSec: actualSec,
        createdAt: st.mtimeMs,
        size: st.size,
        url: `/api/clips/file/${id}.mp4`,
        thumbUrl: fs.existsSync(outJpg) ? `/api/clips/file/${id}.jpg` : '',
      },
    }
  }

  if (!fs.existsSync(BUFFER_DIR)) {
    return { ok: false, error: 'Buffer is not running. Turn on 90s Buffer first.' }
  }

  const now = Date.now()
  const segments = fs
    .readdirSync(BUFFER_DIR)
    .filter((f) => f.endsWith('.ts'))
    .map((f) => {
      const full = path.join(BUFFER_DIR, f)
      const st = fs.statSync(full)
      return { name: f, full, mtimeMs: st.mtimeMs, size: st.size }
    })
    .filter((s) => s.size > 4096 && now - s.mtimeMs > 350)
    .sort((a, b) => a.mtimeMs - b.mtimeMs)

  if (segments.length === 0) {
    return { ok: false, error: bufferError || 'Buffer warming up — wait ~4 seconds and try again.' }
  }

  const maxSegs = Math.max(1, Math.ceil(targetSec / 3))
  const chosen = segments.slice(-maxSegs)
  const concatFile = path.join(BUFFER_DIR, 'concat.txt')
  const lines = chosen.map((s) => `file '${s.full.replace(/'/g, "'\\''")}'`).join('\n')
  fs.writeFileSync(concatFile, lines, 'utf8')

  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
  const id = `clip_${stamp}`
  const outMp4 = path.join(activeDir, `${id}.mp4`)
  const outJpg = path.join(activeDir, `${id}.jpg`)
  const ffmpeg = findBin('ffmpeg')

  try {
    execFileSync(
      ffmpeg,
      [
        '-y',
        '-f', 'concat',
        '-safe', '0',
        '-i', concatFile,
        '-t', String(targetSec),
        '-c', 'copy',
        '-bsf:a', 'aac_adtstoasc',
        '-movflags', '+faststart',
        outMp4,
      ],
      { windowsHide: true, timeout: 15000 },
    )
    ensureThumb(outMp4, outJpg)
    const st = fs.statSync(outMp4)
    const actualSec = getCachedDuration(outMp4, st.mtimeMs) || chosen.length * 3
    return {
      ok: true,
      mode: 'buffer',
      clip: {
        id,
        name: id,
        source: 'Buffer',
        durationSec: actualSec,
        createdAt: st.mtimeMs,
        size: st.size,
        url: `/api/clips/file/${id}.mp4`,
        thumbUrl: fs.existsSync(outJpg) ? `/api/clips/file/${id}.jpg` : '',
      },
    }
  } catch (err) {
    return { ok: false, error: String(err?.message || err) }
  }
}

function walkMp4Files(dir, defaultFolder, depth = 0, out = []) {
  if (!dir || !fs.existsSync(dir) || depth > 4) return out
  try {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        walkMp4Files(full, entry.name, depth + 1, out)
      } else if (entry.name.toLowerCase().endsWith('.mp4')) {
        const st = fs.statSync(full)
        if (st.size > 1024) {
          out.push({ full, folder: defaultFolder, file: entry.name, mtimeMs: st.mtimeMs, size: st.size })
        }
      }
    }
  } catch {}
  return out
}

function listShadowPlayFiles(spDir) {
  const home = process.env.USERPROFILE || process.env.HOME || ''
  const dirs = [spDir, home ? path.join(home, 'Videos', 'Captures') : ''].filter(Boolean)
  const out = []
  for (const d of dirs) {
    walkMp4Files(d, path.basename(d) || 'NVIDIA', 0, out)
  }
  return out.sort((a, b) => b.mtimeMs - a.mtimeMs)
}

export function listClips() {
  const activeDir = getActiveClipsDir()
  fs.mkdirSync(activeDir, { recursive: true })
  fs.mkdirSync(THUMBS_DIR, { recursive: true })
  const items = []

  for (const f of fs.readdirSync(activeDir)) {
    if (!f.toLowerCase().endsWith('.mp4')) continue
    const id = f.slice(0, -4)
    const full = path.join(activeDir, f)
    const jpg = path.join(activeDir, `${id}.jpg`)
    const st = fs.statSync(full)
    clipRegistry.set(id, { fullPath: full, thumbPath: jpg })
    items.push({
      id,
      name: id,
      source: 'Buffer',
      durationSec: getCachedDuration(full, st.mtimeMs) || 90,
      createdAt: st.mtimeMs,
      size: st.size,
      url: `/api/clips/file/${encodeURIComponent(id + '.mp4')}`,
      thumbUrl: fs.existsSync(jpg) ? `/api/clips/file/${encodeURIComponent(id + '.jpg')}` : '',
    })
  }

  const spDir = getShadowPlayDir()
  for (const sp of listShadowPlayFiles(spDir).slice(0, 200)) {
    const hash = crypto.createHash('sha1').update(sp.full).digest('hex').slice(0, 12)
    const id = `sp_${hash}`
    const thumbPath = path.join(THUMBS_DIR, `${id}.jpg`)
    clipRegistry.set(id, { fullPath: sp.full, thumbPath })
    items.push({
      id,
      name: sp.file.replace(/\.mp4$/i, ''),
      source: sp.folder,
      durationSec: getCachedDuration(sp.full, sp.mtimeMs) || 90,
      createdAt: sp.mtimeMs,
      size: sp.size,
      url: `/api/clips/file/${encodeURIComponent(id + '.mp4')}`,
      thumbUrl: `/api/clips/file/${encodeURIComponent(id + '.jpg')}`,
    })
  }

  return items.sort((a, b) => b.createdAt - a.createdAt).slice(0, 200)
}

export function renameClip(id, newName) {
  const cleanId = path.basename(String(id || '')).replace(/[^a-zA-Z0-9._-]/g, '')
  const safeName = String(newName || '').trim().replace(/[\\/:*?"<>|]/g, '').slice(0, 80)
  if (!cleanId || !safeName) return { ok: false, error: 'Invalid clip name' }
  if (!clipRegistry.has(cleanId)) listClips()
  const reg = clipRegistry.get(cleanId)
  const oldMp4 = reg?.fullPath || path.join(getActiveClipsDir(), `${cleanId}.mp4`)
  if (!fs.existsSync(oldMp4)) return { ok: false, error: 'Clip not found' }

  const dir = path.dirname(oldMp4)
  const newMp4 = path.join(dir, `${safeName}.mp4`)
  if (newMp4 !== oldMp4 && fs.existsSync(newMp4)) return { ok: false, error: 'A clip with that name already exists' }
  fs.renameSync(oldMp4, newMp4)

  if (!cleanId.startsWith('sp_')) {
    const oldJpg = path.join(dir, `${cleanId}.jpg`)
    const newJpg = path.join(dir, `${safeName}.jpg`)
    if (fs.existsSync(oldJpg)) {
      try { fs.renameSync(oldJpg, newJpg) } catch {}
    }
  }
  clipRegistry.clear()
  return { ok: true, clips: listClips() }
}

export function deleteClip(id) {
  const clean = path.basename(String(id || '')).replace(/[^a-zA-Z0-9._-]/g, '')
  if (!clean) return { ok: false, error: 'Invalid clip id' }
  const reg = clipRegistry.get(clean)
  if (reg?.fullPath && fs.existsSync(reg.fullPath)) {
    try { fs.unlinkSync(reg.fullPath) } catch {}
  }
  if (reg?.thumbPath && fs.existsSync(reg.thumbPath)) {
    try { fs.unlinkSync(reg.thumbPath) } catch {}
  }
  for (const ext of ['.mp4', '.jpg']) {
    const p = path.join(getActiveClipsDir(), `${clean}${ext}`)
    if (fs.existsSync(p)) {
      try { fs.unlinkSync(p) } catch {}
    }
  }
  return { ok: true }
}

export function getClipFilePath(filename) {
  const clean = path.basename(String(filename || ''))
  if (!clean || !/\.(mp4|jpg)$/i.test(clean)) return ''
  const isJpg = clean.toLowerCase().endsWith('.jpg')
  const id = clean.slice(0, -4)
  if (!clipRegistry.has(id)) listClips()
  const reg = clipRegistry.get(id)
  if (reg) {
    if (!isJpg && fs.existsSync(reg.fullPath)) return reg.fullPath
    if (isJpg) {
      if (fs.existsSync(reg.thumbPath)) return reg.thumbPath
      if (fs.existsSync(reg.fullPath) && ensureThumb(reg.fullPath, reg.thumbPath)) return reg.thumbPath
    }
  }
  const local = path.join(getActiveClipsDir(), clean)
  return fs.existsSync(local) ? local : ''
}

export function copyClipFileToClipboard(id) {
  const cleanId = path.basename(String(id || '')).replace(/[^a-zA-Z0-9._-]/g, '')
  if (!cleanId) return { ok: false, error: 'Invalid clip id' }
  if (!clipRegistry.has(cleanId)) listClips()
  const reg = clipRegistry.get(cleanId)
  const full = reg?.fullPath || path.join(CLIPS_DIR, `${cleanId}.mp4`)
  if (!fs.existsSync(full)) return { ok: false, error: 'Clip file not found' }
  try {
    const escaped = full.replace(/'/g, "''")
    execFileSync(
      'powershell',
      [
        '-NoProfile',
        '-STA',
        '-Command',
        `Add-Type -AssemblyName System.Windows.Forms; $col = New-Object System.Collections.Specialized.StringCollection; $col.Add('${escaped}') | Out-Null; [System.Windows.Forms.Clipboard]::SetFileDropList($col)`,
      ],
      { windowsHide: true, timeout: 4000 },
    )
    return { ok: true }
  } catch (err) {
    return { ok: false, error: String(err?.message || err) }
  }
}

export function showClipInFolder(id) {
  const cleanId = path.basename(String(id || '')).replace(/[^a-zA-Z0-9._-]/g, '')
  if (!cleanId) return { ok: false, error: 'Invalid clip id' }
  if (!clipRegistry.has(cleanId)) listClips()
  const reg = clipRegistry.get(cleanId)
  const full = reg?.fullPath || path.join(CLIPS_DIR, `${cleanId}.mp4`)
  if (!fs.existsSync(full)) return { ok: false, error: 'Clip file not found' }
  try {
    spawn('explorer.exe', [`/select,${full}`], { detached: true, stdio: 'ignore', windowsHide: true }).unref()
    return { ok: true }
  } catch (err) {
    return { ok: false, error: String(err?.message || err) }
  }
}

export async function getOrCreateClipPreview(filename) {
  const clean = path.basename(String(filename || ''))
  if (!clean || !clean.toLowerCase().endsWith('.mp4')) return ''
  const id = clean.slice(0, -4)
  if (!clipRegistry.has(id)) listClips()
  const reg = clipRegistry.get(id)
  const srcPath = reg?.fullPath || path.join(CLIPS_DIR, clean)
  if (!fs.existsSync(srcPath)) return ''

  try {
    if (fs.statSync(srcPath).size < 20 * 1024 * 1024) return srcPath
  } catch {}

  fs.mkdirSync(PREVIEWS_DIR, { recursive: true })
  const previewPath = path.join(PREVIEWS_DIR, `${id}.fmp4.mp4`)
  if (fs.existsSync(previewPath)) return previewPath
  if (previewJobs.has(id)) return previewJobs.get(id)

  const job = new Promise((resolve) => {
    const tmpPath = path.join(PREVIEWS_DIR, `${id}.tmp.mp4`)
    const ffmpeg = findBin('ffmpeg')
    const runEncode = (inputArgs, codecArgs, onFail) => {
      const p = spawn(
        ffmpeg,
        [
          '-y',
          '-hide_banner',
          '-loglevel', 'error',
          ...inputArgs,
          '-i', srcPath,
          '-vf', 'scale=960:-2,fps=30,format=yuv420p',
          '-g', '30',
          '-keyint_min', '30',
          ...codecArgs,
          '-c:a', 'aac',
          '-b:a', '128k',
          '-movflags', 'frag_keyframe+empty_moov+default_base_moof',
          tmpPath,
        ],
        { windowsHide: true, stdio: 'ignore' },
      )
      p.on('exit', (code) => {
        if (code === 0 && fs.existsSync(tmpPath)) {
          try { fs.renameSync(tmpPath, previewPath) } catch {}
          if (fs.existsSync(previewPath)) return resolve(previewPath)
        }
        try { if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath) } catch {}
        onFail()
      })
      p.on('error', onFail)
    }

    runEncode(['-hwaccel', 'cuda'], ['-c:v', 'h264_nvenc', '-preset', 'p1', '-profile:v', 'baseline', '-cq', '28'], () => {
      runEncode([], ['-c:v', 'h264_nvenc', '-preset', 'p1', '-profile:v', 'baseline', '-cq', '28'], () => {
        runEncode([], ['-c:v', 'libx264', '-preset', 'ultrafast', '-profile:v', 'baseline', '-crf', '28'], () => {
          resolve(srcPath)
        })
      })
    })
  }).finally(() => {
    previewJobs.delete(id)
  })

  previewJobs.set(id, job)
  return job
}

export async function getClipPreviewMeta(filename) {
  const filePath = await getOrCreateClipPreview(filename)
  if (!filePath || !fs.existsSync(filePath)) return { ok: false, size: 0, durationSec: 0, chunkBytes: 0 }
  const st = fs.statSync(filePath)
  const durationSec = getCachedDuration(filePath, st.mtimeMs) || 90
  // Compute exact 5-second chunk byte size on the PC itself
  const bytesPerSec = Math.max(100_000, Math.ceil(st.size / Math.max(1, durationSec)))
  const chunkBytes = Math.min(st.size, Math.max(256 * 1024, bytesPerSec * 5))
  return {
    ok: true,
    size: st.size,
    durationSec,
    chunkBytes,
    fragmented: filePath.endsWith('.fmp4.mp4'),
  }
}

export function getClipsState() {
  const clips = listClips()
  const act = loadActivity()
  // Smart activity-based pre-warming: prioritize clips with most user plays/hovers + newest
  const ranked = [...clips].sort((a, b) => {
    const sa = (act[a.id]?.plays || 0) * 5 + (act[a.id]?.hovers || 0) * 2
    const sb = (act[b.id]?.plays || 0) * 5 + (act[b.id]?.hovers || 0) * 2
    if (sb !== sa) return sb - sa
    return b.createdAt - a.createdAt
  })
  for (const c of ranked.slice(0, 3)) {
    void getOrCreateClipPreview(`${c.id}.mp4`)
  }
  const totalBytes = clips.reduce((sum, c) => sum + (Number(c.size) || 0), 0)
  const settings = loadClipSettings()
  const st = replayRec ? replayRec.status() : { recording: false, startedAt: 0, bufferedSec: 0, error: '' }
  return {
    buffering: Boolean(st.recording),
    startedAt: st.startedAt || bufferStartedAt,
    bufferedSec: st.bufferedSec || 0,
    maxDurationSec: settings.durationSec,
    showTopBarControls: settings.showTopBarControls,
    clipsDir: getActiveClipsDir(),
    includeMic: replayIncludeMic,
    micDevice: detectMicDevice(),
    shadowplay: isShadowPlayRunning(),
    shadowplayDir: getShadowPlayDir(),
    error: st.error || bufferError,
    totalBytes,
    clips,
  }
}
