import { execFileSync, spawn, spawnSync } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { sendHotkeyOnWindows } from './windows.mjs'

const CLIPS_DIR = path.resolve('server/data/clips')
const BUFFER_DIR = path.resolve('server/data/clips_buffer')
const THUMBS_DIR = path.resolve('server/data/clips_thumbs')
const PREVIEWS_DIR = path.resolve('server/data/clips_previews')
const ACTIVITY_PATH = path.resolve('server/data/clips_activity.json')
const LOOPBACK_CS = path.resolve('server/bin/wasapi-loopback.cs')
const LOOPBACK_EXE = path.resolve('server/bin/wasapi-loopback.exe')
const DISPLAY_CS = path.resolve('server/bin/display-info.cs')
const DISPLAY_EXE = path.resolve('server/bin/display-info.exe')

let ffmpegProc = null
let loopbackProc = null
let bufferError = ''
let bufferStartedAt = 0
let cachedMicName = null
let cachedHwProfile = null
let cachedDisplayInfo = { ts: 0, width: 1920, height: 1080, hz: 60 }
let activeCaptureConfig = null
let shadowplayCheck = { ts: 0, running: false }
const durationCache = new Map()
const clipRegistry = new Map() // safeId -> { fullPath, thumbPath, previewPath }
const previewJobs = new Map() // safeId -> Promise<string>
let activityStore = null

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
  if (loopbackProc) {
    try { loopbackProc.kill() } catch {}
    loopbackProc = null
  }
  if (ffmpegProc) {
    try { ffmpegProc.kill() } catch {}
    ffmpegProc = null
  }
  bufferStartedAt = 0
  return { ok: true, buffering: false }
}

process.on('exit', () => {
  stopClipBuffer()
})

function probeVideoProfile(ffmpeg) {
  if (cachedHwProfile) return cachedHwProfile

  const testRun = (args) => {
    try {
      const r = spawnSync(ffmpeg, args, { encoding: 'utf8', windowsHide: true, timeout: 3000 })
      return r.status === 0
    } catch {
      return false
    }
  }

  let encoder = 'libx264'
  let encoderArgs = ['-c:v', 'libx264', '-preset', 'ultrafast', '-tune', 'zerolatency', '-crf', '24', '-pix_fmt', 'yuv420p']
  const candidates = [
    {
      name: 'h264_nvenc',
      test: ['-f', 'lavfi', '-i', 'color=c=black:s=256x256:r=60', '-frames:v', '1', '-pix_fmt', 'yuv420p', '-c:v', 'h264_nvenc', '-f', 'null', '-'],
      args: ['-c:v', 'h264_nvenc', '-preset', 'p1', '-tune', 'ull', '-rc', 'cbr', '-b:v', '32M', '-maxrate', '36M', '-bufsize', '32M', '-no-scenecut', '1'],
    },
    {
      name: 'h264_amf',
      test: ['-f', 'lavfi', '-i', 'color=c=black:s=256x256:r=60', '-frames:v', '1', '-pix_fmt', 'yuv420p', '-c:v', 'h264_amf', '-f', 'null', '-'],
      args: ['-c:v', 'h264_amf', '-usage', 'ultralowlatency', '-quality', 'speed', '-rc', 'cbr', '-b:v', '32M', '-maxrate', '36M', '-bufsize', '32M'],
    },
    {
      name: 'h264_qsv',
      test: ['-f', 'lavfi', '-i', 'color=c=black:s=256x256:r=60', '-frames:v', '1', '-pix_fmt', 'yuv420p', '-c:v', 'h264_qsv', '-f', 'null', '-'],
      args: ['-c:v', 'h264_qsv', '-preset', 'veryfast', '-b:v', '32M', '-maxrate', '36M', '-bufsize', '32M'],
    },
  ]

  for (const c of candidates) {
    if (testRun(c.test)) {
      encoder = c.name
      encoderArgs = c.args
      break
    }
  }

  const fps = encoder === 'libx264' ? 30 : 60
  const useD3d11Dda =
    encoder !== 'libx264' &&
    testRun([
      '-f', 'lavfi', '-i', `ddagrab=framerate=${fps}:draw_mouse=1:dup_frames=1`,
      '-frames:v', '1', '-c:v', encoder, '-f', 'null', '-',
    ])
  const useCudaDda =
    !useD3d11Dda &&
    encoder === 'h264_nvenc' &&
    testRun([
      '-f', 'lavfi', '-i', `ddagrab=framerate=${fps}:draw_mouse=1:dup_frames=1`,
      '-frames:v', '1', '-vf', 'hwmap=derive_device=cuda', '-c:v', 'h264_nvenc', '-f', 'null', '-',
    ])
  const useDdagrab =
    useD3d11Dda ||
    useCudaDda ||
    testRun([
      '-f', 'lavfi', '-i', `ddagrab=framerate=${fps}:draw_mouse=1:dup_frames=1`,
      '-frames:v', '1', '-vf', 'hwdownload,format=bgra', '-f', 'null', '-',
    ])

  cachedHwProfile = {
    encoder,
    encoderArgs,
    fps,
    capture: useD3d11Dda
      ? 'ddagrab_d3d11'
      : useCudaDda
        ? 'ddagrab_cuda'
        : useDdagrab
          ? 'ddagrab'
          : 'gdigrab',
  }
  return cachedHwProfile
}

function ensureDisplayExe() {
  if (fs.existsSync(DISPLAY_EXE)) return DISPLAY_EXE
  const csc = 'C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe'
  if (!fs.existsSync(csc) || !fs.existsSync(DISPLAY_CS)) return ''
  try {
    execFileSync(csc, ['/nologo', '/optimize', `/out:${DISPLAY_EXE}`, DISPLAY_CS], { windowsHide: true, timeout: 10000 })
  } catch {}
  return fs.existsSync(DISPLAY_EXE) ? DISPLAY_EXE : ''
}

function detectPrimaryDisplay() {
  const now = Date.now()
  if (now - cachedDisplayInfo.ts < 30000) return cachedDisplayInfo
  if (process.platform !== 'win32') return cachedDisplayInfo
  try {
    const exe = ensureDisplayExe()
    if (!exe) return cachedDisplayInfo
    const out = execFileSync(exe, [], {
      encoding: 'utf8',
      windowsHide: true,
      timeout: 2000,
    }).trim()
    const m = out.match(/^(\d+)x(\d+)@(\d+)$/)
    if (m) {
      cachedDisplayInfo = {
        ts: now,
        width: Math.max(640, Number(m[1]) || 1920),
        height: Math.max(360, Number(m[2]) || 1080),
        hz: Math.max(30, Number(m[3]) || 60),
      }
    }
  } catch {}
  return cachedDisplayInfo
}

function resolveCaptureTarget(opts = {}, hw) {
  const disp = detectPrimaryDisplay()
  const resOpt = String(opts.resolution || 'native').toLowerCase()
  const fpsOpt = String(opts.fps || 'native').toLowerCase()

  let fps = disp.hz
  if (fpsOpt !== 'native') {
    const parsed = Number(fpsOpt)
    if (Number.isFinite(parsed) && parsed >= 15 && parsed <= 360) fps = Math.round(parsed)
  } else if (hw.encoder === 'libx264' && fps > 60) {
    fps = 60
  }

  const targetHeights = { '2160p': 2160, '1440p': 1440, '1080p': 1080, '720p': 720 }
  const reqH = targetHeights[resOpt]
  let width = disp.width
  let height = disp.height
  let scale = false
  if (reqH && reqH !== disp.height) {
    height = reqH
    width = Math.max(2, Math.round((reqH * disp.width) / disp.height / 2) * 2)
    scale = true
  }
  return { width, height, fps, scale, resOpt, fpsOpt, display: disp }
}

export async function startClipBuffer(opts = {}) {
  if (ffmpegProc) {
    const prof = cachedHwProfile || { encoder: 'auto', capture: 'auto' }
    return {
      ok: true,
      buffering: true,
      startedAt: bufferStartedAt,
      micDevice: detectMicDevice(),
      encoder: prof.encoder,
      capture: prof.capture,
      ...(activeCaptureConfig || {}),
    }
  }
  bufferError = ''
  fs.mkdirSync(CLIPS_DIR, { recursive: true })
  fs.mkdirSync(BUFFER_DIR, { recursive: true })

  for (const f of fs.readdirSync(BUFFER_DIR)) {
    if (f.endsWith('.ts') || f === 'concat.txt') {
      try { fs.unlinkSync(path.join(BUFFER_DIR, f)) } catch {}
    }
  }

  const ffmpeg = findBin('ffmpeg')
  const exe = ensureLoopbackExe()
  if (!exe) {
    bufferError = 'WASAPI loopback helper unavailable'
    return { ok: false, buffering: false, error: bufferError }
  }

  const hw = probeVideoProfile(ffmpeg)
  const target = resolveCaptureTarget(opts, hw)
  activeCaptureConfig = {
    width: target.width,
    height: target.height,
    fps: target.fps,
    resolutionOpt: target.resOpt,
    fpsOpt: target.fpsOpt,
  }
  const mic = detectMicDevice()
  const port = await findFreePort()
  const segPattern = path.join(BUFFER_DIR, 'seg_%02d.ts')

  const fps = target.fps
  const gop = fps * 3
  const isDda = hw.capture === 'ddagrab_d3d11' || hw.capture === 'ddagrab_cuda' || hw.capture === 'ddagrab'
  const videoInputArgs = isDda
    ? ['-f', 'lavfi', '-i', `ddagrab=framerate=${fps}:draw_mouse=1:dup_frames=1`]
    : ['-f', 'gdigrab', '-framerate', String(fps), '-draw_mouse', '1', '-i', 'desktop']

  const args = [
    '-hide_banner',
    '-loglevel', 'warning',
    '-y',
    ...videoInputArgs,
    '-f', 's16le',
    '-ar', '48000',
    '-ac', '2',
    '-listen', '1',
    '-i', `tcp://127.0.0.1:${port}`,
  ]

  // Keep native path 100% zero-copy on GPU; when downscaling, use fast_bilinear to target size
  const cpuScale = `hwdownload,format=bgra,scale=${target.width}:${target.height}:flags=fast_bilinear${hw.encoder === 'libx264' ? ',format=yuv420p' : ''}`
  const vFilter =
    hw.capture === 'ddagrab_d3d11'
      ? target.scale
        ? `[0:v]${cpuScale}[vout];`
        : '[0:v]null[vout];'
      : hw.capture === 'ddagrab_cuda'
        ? target.scale
          ? `[0:v]${cpuScale}[vout];`
          : '[0:v]hwmap=derive_device=cuda[vout];'
        : hw.capture === 'ddagrab'
          ? target.scale
            ? `[0:v]${cpuScale}[vout];`
            : `[0:v]hwdownload,format=bgra${hw.encoder === 'libx264' ? ',format=yuv420p' : ''}[vout];`
          : `[0:v]${target.scale ? `scale=${target.width}:${target.height}:flags=fast_bilinear,` : ''}${hw.encoder === 'libx264' ? 'format=yuv420p' : 'null'}[vout];`

  if (mic) {
    args.push('-f', 'dshow', '-audio_buffer_size', '50', '-i', `audio=${mic}`)
    args.push(
      '-filter_complex',
      `${vFilter}[1:a]aresample=async=1:first_pts=0[desk];[2:a]aresample=async=1:first_pts=0[mic];[desk][mic]amix=inputs=2:duration=longest:dropout_transition=0:normalize=0[aout]`,
    )
  } else {
    args.push('-filter_complex', `${vFilter}[1:a]aresample=async=1:first_pts=0[aout]`)
  }

  args.push(
    '-map', '[vout]',
    '-map', '[aout]',
    ...hw.encoderArgs,
    '-fps_mode', 'cfr',
    '-r', String(fps),
    '-g', String(gop),
    '-keyint_min', String(gop),
    '-c:a', 'aac',
    '-b:a', '160k',
    '-f', 'segment',
    '-segment_time', '3',
    '-segment_wrap', '32',
    '-reset_timestamps', '1',
    segPattern,
  )

  const ff = spawn(ffmpeg, args, { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] })
  ffmpegProc = ff
  bufferStartedAt = Date.now()

  ff.stderr.on('data', (chunk) => {
    const msg = String(chunk || '').trim()
    if (msg && /error|failed|cannot/i.test(msg)) bufferError = msg.slice(0, 180)
  })
  ff.on('exit', () => {
    if (ffmpegProc === ff) {
      ffmpegProc = null
      bufferStartedAt = 0
    }
    if (loopbackProc) {
      try { loopbackProc.kill() } catch {}
      loopbackProc = null
    }
  })

  setTimeout(() => {
    if (ffmpegProc !== ff) return
    const lb = spawn(exe, [String(port)], { windowsHide: true, stdio: 'ignore' })
    loopbackProc = lb
    lb.on('exit', () => {
      if (loopbackProc === lb) loopbackProc = null
    })
  }, 250)

  await new Promise((r) => setTimeout(r, 950))
  if (ffmpegProc !== ff) {
    return {
      ok: false,
      buffering: false,
      error: bufferError || 'Background recorder exited immediately',
    }
  }

  return {
    ok: true,
    buffering: true,
    startedAt: bufferStartedAt,
    micDevice: mic,
    encoder: hw.encoder,
    capture: hw.capture,
    ...activeCaptureConfig,
    display: target.display,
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

export async function saveClip({ durationSec = 90, mode = 'auto' } = {}) {
  fs.mkdirSync(CLIPS_DIR, { recursive: true })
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

  const maxSegs = Math.max(1, Math.ceil(durationSec / 3))
  const chosen = segments.slice(-maxSegs)
  const concatFile = path.join(BUFFER_DIR, 'concat.txt')
  const lines = chosen.map((s) => `file '${s.full.replace(/'/g, "'\\''")}'`).join('\n')
  fs.writeFileSync(concatFile, lines, 'utf8')

  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
  const id = `clip_${stamp}`
  const outMp4 = path.join(CLIPS_DIR, `${id}.mp4`)
  const outJpg = path.join(CLIPS_DIR, `${id}.jpg`)
  const ffmpeg = findBin('ffmpeg')

  try {
    execFileSync(
      ffmpeg,
      [
        '-y',
        '-fflags', '+genpts',
        '-f', 'concat',
        '-safe', '0',
        '-i', concatFile,
        '-t', String(durationSec),
        '-c', 'copy',
        '-bsf:a', 'aac_adtstoasc',
        '-avoid_negative_ts', 'make_zero',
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
  fs.mkdirSync(CLIPS_DIR, { recursive: true })
  fs.mkdirSync(THUMBS_DIR, { recursive: true })
  const items = []

  for (const f of fs.readdirSync(CLIPS_DIR)) {
    if (!f.toLowerCase().endsWith('.mp4')) continue
    const id = f.slice(0, -4)
    const full = path.join(CLIPS_DIR, f)
    const jpg = path.join(CLIPS_DIR, `${id}.jpg`)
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
  const oldMp4 = reg?.fullPath || path.join(CLIPS_DIR, `${cleanId}.mp4`)
  if (!fs.existsSync(oldMp4)) return { ok: false, error: 'Clip not found' }

  const dir = path.dirname(oldMp4)
  const newMp4 = path.join(dir, `${safeName}.mp4`)
  if (newMp4 !== oldMp4 && fs.existsSync(newMp4)) return { ok: false, error: 'A clip with that name already exists' }
  fs.renameSync(oldMp4, newMp4)

  if (!cleanId.startsWith('sp_')) {
    const oldJpg = path.join(CLIPS_DIR, `${cleanId}.jpg`)
    const newJpg = path.join(CLIPS_DIR, `${safeName}.jpg`)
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
    const p = path.join(CLIPS_DIR, `${clean}${ext}`)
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
  const local = path.join(CLIPS_DIR, clean)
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

  if (id.startsWith('clip_')) return srcPath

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
  return {
    buffering: Boolean(ffmpegProc),
    startedAt: bufferStartedAt,
    bufferedSec: bufferStartedAt ? Math.min(90, Math.floor((Date.now() - bufferStartedAt) / 1000)) : 0,
    encoder: cachedHwProfile?.encoder || 'auto',
    capture: cachedHwProfile?.capture || 'auto',
    activeConfig: activeCaptureConfig,
    display: detectPrimaryDisplay(),
    micDevice: detectMicDevice(),
    shadowplay: isShadowPlayRunning(),
    shadowplayDir: getShadowPlayDir(),
    error: bufferError,
    totalBytes,
    clips,
  }
}
