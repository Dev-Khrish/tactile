import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { EventEmitter } from 'node:events'
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const BIN_DIR = path.join(__dirname, 'bin')
const LOOPBACK_CS = path.join(BIN_DIR, 'wasapi-loopback.cs')
const LOOPBACK_EXE = path.join(BIN_DIR, 'wasapi-loopback.exe')
const DISPLAY_CS = path.join(BIN_DIR, 'display-info.cs')
const DISPLAY_EXE = path.join(BIN_DIR, 'display-info.exe')
const NATIVE_CAPTURE_EXE = path.join(__dirname, 'native-capture', 'bin', 'Release', 'net8.0-windows10.0.19041.0', 'TactileCapture.exe')

function findBin(name) {
  const winGet = path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WinGet', 'Links', `${name}.exe`)
  if (fs.existsSync(winGet)) return winGet
  return name
}

function ensureCSharpHelper(csPath, exePath) {
  if (fs.existsSync(exePath)) return exePath
  const csc = 'C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe'
  if (!fs.existsSync(csc) || !fs.existsSync(csPath)) return ''
  try {
    execFileSync(csc, ['/nologo', '/optimize', `/out:${exePath}`, csPath], { windowsHide: true, timeout: 12000 })
  } catch {
    return ''
  }
  return fs.existsSync(exePath) ? exePath : ''
}

function detectPrimaryDisplay() {
  if (process.platform !== 'win32') return { width: 1920, height: 1080, hz: 60 }
  try {
    const exe = ensureCSharpHelper(DISPLAY_CS, DISPLAY_EXE)
    if (!exe) return { width: 1920, height: 1080, hz: 60 }
    const out = execFileSync(exe, [], { encoding: 'utf8', windowsHide: true, timeout: 2000 }).trim()
    const m = out.match(/^(\d+)x(\d+)@(\d+)$/)
    if (m) {
      return {
        width: Math.max(640, Number(m[1]) || 1920),
        height: Math.max(360, Number(m[2]) || 1080),
        hz: Math.max(30, Number(m[3]) || 60),
      }
    }
  } catch {}
  return { width: 1920, height: 1080, hz: 60 }
}

function detectMicDevice(ffmpeg) {
  try {
    const res = spawnSync(ffmpeg, ['-hide_banner', '-list_devices', 'true', '-f', 'dshow', '-i', 'dummy'], {
      encoding: 'utf8',
      windowsHide: true,
      timeout: 4000,
    })
    const out = `${res.stdout || ''}\n${res.stderr || ''}`
    const m = out.match(/"([^"]+)"\s*\(audio\)/)
    return m?.[1] || ''
  } catch {
    return ''
  }
}

function findFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer()
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address()
      const port = typeof addr === 'object' && addr ? addr.port : 48766
      srv.close(() => resolve(port))
    })
    srv.on('error', reject)
  })
}

function probeHardwarePipeline(ffmpeg, bitrateMbps = 32) {
  const br = `${bitrateMbps}M`
  const maxBr = `${Math.round(bitrateMbps * 1.15)}M`
  const testRun = (args) => {
    try {
      return spawnSync(ffmpeg, args, { encoding: 'utf8', windowsHide: true, timeout: 3000 }).status === 0
    } catch {
      return false
    }
  }

  let encoder = 'libx264'
  let encoderArgs = ['-c:v', 'libx264', '-preset', 'ultrafast', '-tune', 'zerolatency', '-crf', '22', '-pix_fmt', 'yuv420p']
  const candidates = [
    {
      name: 'h264_nvenc',
      test: ['-f', 'lavfi', '-i', 'color=c=black:s=256x256:r=60', '-frames:v', '1', '-pix_fmt', 'yuv420p', '-c:v', 'h264_nvenc', '-f', 'null', '-'],
      args: ['-c:v', 'h264_nvenc', '-preset', 'p2', '-tune', 'ull', '-zerolatency', '1', '-bf', '0', '-profile:v', 'high', '-rc', 'vbr', '-cq', '18', '-b:v', br, '-maxrate', maxBr, '-bufsize', maxBr, '-no-scenecut', '1'],
    },
    {
      name: 'h264_amf',
      test: ['-f', 'lavfi', '-i', 'color=c=black:s=256x256:r=60', '-frames:v', '1', '-pix_fmt', 'yuv420p', '-c:v', 'h264_amf', '-f', 'null', '-'],
      args: ['-c:v', 'h264_amf', '-usage', 'ultralowlatency', '-quality', 'speed', '-rc', 'cbr', '-b:v', br, '-maxrate', maxBr, '-bufsize', br],
    },
    {
      name: 'h264_qsv',
      test: ['-f', 'lavfi', '-i', 'color=c=black:s=256x256:r=60', '-frames:v', '1', '-pix_fmt', 'yuv420p', '-c:v', 'h264_qsv', '-f', 'null', '-'],
      args: ['-c:v', 'h264_qsv', '-preset', 'veryfast', '-b:v', br, '-maxrate', maxBr, '-bufsize', br],
    },
  ]

  for (const c of candidates) {
    if (testRun(c.test)) {
      encoder = c.name
      encoderArgs = c.args
      break
    }
  }

  const useD3d11Dda =
    encoder !== 'libx264' &&
    testRun(['-f', 'lavfi', '-i', 'ddagrab=framerate=60:draw_mouse=1:dup_frames=1', '-frames:v', '1', '-c:v', encoder, '-f', 'null', '-'])
  const useCudaDda =
    !useD3d11Dda &&
    encoder === 'h264_nvenc' &&
    testRun(['-f', 'lavfi', '-i', 'ddagrab=framerate=60:draw_mouse=1:dup_frames=1', '-frames:v', '1', '-vf', 'hwmap=derive_device=cuda', '-c:v', 'h264_nvenc', '-f', 'null', '-'])
  const useDdagrab =
    useD3d11Dda ||
    useCudaDda ||
    testRun(['-f', 'lavfi', '-i', 'ddagrab=framerate=60:draw_mouse=1:dup_frames=1', '-frames:v', '1', '-vf', 'hwdownload,format=bgra', '-f', 'null', '-'])

  return {
    encoder,
    encoderArgs,
    capture: useD3d11Dda ? 'ddagrab_d3d11' : useCudaDda ? 'ddagrab_cuda' : useDdagrab ? 'ddagrab' : 'gdigrab',
  }
}

/**
 * In-memory circular GOP deque modeled after OBS Studio's `replay_buffer`
 * in `plugins/obs-ffmpeg/obs-ffmpeg-mux.c`:
 * - Keeps init header (`ftyp` + `moov`) once (`send_headers`)
 * - Appends each keyframe-aligned `(moof + mdat)` fragment (`replay_buffer_data`)
 * - Evicts oldest fragments when exceeding maxDurationSec or maxBytes (`replay_buffer_purge`)
 * - Snapshots last N seconds non-destructively (`replay_buffer_save`)
 */
function parseMdhdTimescale(moovBuf) {
  const idx = moovBuf.indexOf(Buffer.from('mdhd'))
  if (idx < 4 || idx + 20 > moovBuf.length) return 15360
  const ver = moovBuf[idx + 4]
  const off = ver === 1 ? idx + 24 : idx + 16
  if (off + 4 > moovBuf.length) return 15360
  return moovBuf.readUInt32BE(off) || 15360
}

function parseMoofTfdt(moofBuf) {
  const idx = moofBuf.indexOf(Buffer.from('tfdt'))
  if (idx < 4 || idx + 12 > moofBuf.length) return null
  const ver = moofBuf[idx + 4]
  if (ver === 1 && idx + 16 <= moofBuf.length) return Number(moofBuf.readBigUInt64BE(idx + 8))
  return moofBuf.readUInt32BE(idx + 8)
}

export class ReplayBufferDeque {
  constructor({ maxDurationSec = 90, gopSec = 1, maxBytes = 512 * 1024 * 1024 } = {}) {
    this.maxDurationSec = Math.max(5, maxDurationSec)
    this.gopSec = Math.max(1, gopSec)
    this.maxBytes = maxBytes
    this.initChunks = []
    this.initSegment = null
    this.pendingMoof = null
    this.fragments = []
    this.totalBytes = 0
    this.totalFrags = 0
    this.videoZeroTs = 0
    this.timescale = 15360
  }

  clear() {
    this.initChunks = []
    this.initSegment = null
    this.pendingMoof = null
    this.fragments = []
    this.totalBytes = 0
    this.totalFrags = 0
    this.videoZeroTs = 0
    this.timescale = 15360
  }

  pushBox(type, boxBuf) {
    if (type === 'ftyp' || type === 'moov') {
      this.initChunks.push(boxBuf)
      if (type === 'moov') {
        this.initSegment = Buffer.concat(this.initChunks)
        this.timescale = parseMdhdTimescale(this.initSegment)
        this.initChunks = []
      }
      return
    }
    if (type === 'moof') {
      this.pendingMoof = boxBuf
      return
    }
    if (type === 'mdat' && this.pendingMoof) {
      const tfdt = parseMoofTfdt(this.pendingMoof)
      const frag = Buffer.concat([this.pendingMoof, boxBuf])
      this.pendingMoof = null
      const fragMs = this.gopSec * 1000
      const zero = this.videoZeroTs || (Date.now() - fragMs)
      const startTs = tfdt !== null ? zero + Math.round((tfdt / this.timescale) * 1000) : (zero + this.totalFrags * fragMs)
      if (this.fragments.length > 0) {
        this.fragments[this.fragments.length - 1].endTs = startTs
      }
      const endTs = startTs + fragMs
      this.totalFrags++
      this.fragments.push({ buf: frag, bytes: frag.length, startTs, endTs, ts: Date.now() })
      this.totalBytes += frag.length
      this.purge()
    }
  }

  purge() {
    const maxFrags = Math.max(2, Math.ceil(this.maxDurationSec / this.gopSec))
    while (this.fragments.length > maxFrags || (this.fragments.length > 2 && this.totalBytes > this.maxBytes)) {
      const dropped = this.fragments.shift()
      if (dropped) this.totalBytes -= dropped.bytes
    }
  }

  snapshot(durationSec = this.maxDurationSec) {
    if (!this.initSegment || this.fragments.length === 0) return null
    const count = Math.max(1, Math.ceil(durationSec / this.gopSec))
    const slice = this.fragments.slice(-count)
    const endTs = slice[slice.length - 1].endTs
    const startTs = slice[0].startTs
    return {
      initSegment: this.initSegment,
      chunks: slice.map((f) => f.buf),
      durationSec: Math.min(durationSec, slice.length * this.gopSec),
      bytes: this.initSegment.length + slice.reduce((s, f) => s + f.bytes, 0),
      startTs,
      endTs,
    }
  }
}

class AudioRingBuffer {
  constructor({ maxDurationSec = 90, bytesPerSec = 48000 * 2 * 2 } = {}) {
    this.maxDurationSec = Math.max(5, maxDurationSec)
    this.bytesPerSec = bytesPerSec
    this.chunks = []
    this.totalBytes = 0
  }

  clear() {
    this.chunks = []
    this.totalBytes = 0
  }

  push(buf) {
    if (!buf || buf.length === 0) return
    const ts = Date.now()
    this.chunks.push({ buf, ts })
    this.totalBytes += buf.length
    const maxBytes = Math.ceil(this.bytesPerSec * (this.maxDurationSec + 10))
    while (this.chunks.length > 1 && this.totalBytes > maxBytes) {
      const dropped = this.chunks.shift()
      if (dropped) this.totalBytes -= dropped.buf.length
    }
  }

  snapshot(startTs, endTs) {
    if (this.chunks.length === 0) return null
    const selected = this.chunks.filter((c) => c.ts >= startTs && c.ts <= endTs + 250)
    const list = selected.length > 0 ? selected : this.chunks
    let combined = Buffer.concat(list.map((c) => c.buf))
    if (selected.length > 0 && selected[0].ts > startTs + 30) {
      const leadMs = Math.min(2000, selected[0].ts - startTs)
      const leadBytes = Math.round((leadMs / 1000) * 48000) * 4
      if (leadBytes > 0) combined = Buffer.concat([Buffer.alloc(leadBytes), combined])
    }
    const alignedLen = combined.length - (combined.length % 4)
    return alignedLen > 0 ? combined.subarray(0, alignedLen) : null
  }
}

export class ReplayRecorder extends EventEmitter {
  constructor(options = {}) {
    super()
    this.outputDir = path.resolve(options.outputDir || path.join(__dirname, 'recordings'))
    this.maxDurationSec = Number(options.maxDurationSec) || 90
    this.gopSec = 2
    this.resolution = options.resolution || 'native'
    this.fpsOption = options.fps || 'auto'
    this.bitrateMbps = Number(options.bitrateMbps) || 32
    this.includeMic = options.includeMic !== false
    this.testSource = Boolean(options.testSource)

    this.deque = new ReplayBufferDeque({
      maxDurationSec: this.maxDurationSec,
      gopSec: this.gopSec,
      maxBytes: Math.ceil(((this.bitrateMbps * 1024 * 1024) / 8) * (this.maxDurationSec + 10)),
    })
    this.audioRing = new AudioRingBuffer({ maxDurationSec: this.maxDurationSec })

    this.captureProc = null
    this.ffmpegProc = null
    this.loopbackProc = null
    this.audioServer = null
    this.startedAt = 0
    this.lastError = ''
    this.activeMeta = null
    this.saving = false
  }

  async start() {
    if (this.ffmpegProc) {
      return { ok: true, recording: true, ...this.status() }
    }

    fs.mkdirSync(this.outputDir, { recursive: true })
    this.deque.clear()
    this.audioRing.clear()
    this.lastError = ''

    const ffmpeg = findBin('ffmpeg')
    const disp = detectPrimaryDisplay()
    const hw = probeHardwarePipeline(ffmpeg, this.bitrateMbps)

    let fps = disp.hz
    if (this.fpsOption === 'auto') {
      fps = Math.min(60, Math.max(30, disp.hz))
    } else if (this.fpsOption !== 'native') {
      fps = Math.max(15, Math.min(120, Number(this.fpsOption) || disp.hz))
    }
    if (fps > 60) fps = 60

    const targetHeights = { '2160p': 2160, '1440p': 1440, '1080p': 1080, '720p': 720 }
    const reqH = targetHeights[String(this.resolution).toLowerCase()]
    let width = disp.width
    let height = disp.height
    let scale = false
    if (reqH && reqH !== disp.height) {
      height = reqH
      width = Math.max(2, Math.round((reqH * disp.width) / disp.height / 2) * 2)
      scale = true
    }

    const gop = fps * this.gopSec
    const args = ['-hide_banner', '-loglevel', 'warning', '-y']

    let useLoopback = false
    let port = 0
    let nativeCaptureProc = null
    let nativeCaptureInfo = ''
    let earlyChunks = []

    if (!this.testSource && fs.existsSync(NATIVE_CAPTURE_EXE)) {
      const ncArgs = ['--fps', String(fps), '--width', String(width), '--height', String(height), '--bitrate', String(this.bitrateMbps)]
      const nc = spawn(NATIVE_CAPTURE_EXE, ncArgs, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
      const onEarlyData = (c) => { earlyChunks.push(c) }
      nc.stdout.on('data', onEarlyData)
      const ready = await new Promise((resolve) => {
        let settled = false
        let errBuf = ''
        const timer = setTimeout(() => {
          if (!settled) { settled = true; resolve({ ok: false, error: 'TactileCapture timeout' }) }
        }, 2500)
        nc.stderr.on('data', (d) => {
          const s = String(d)
          errBuf += s
          if (s.includes('FIRST_FRAME') && !this.deque.videoZeroTs) {
            this.deque.videoZeroTs = Date.now()
          }
          const m = errBuf.match(/READY:([^\r\n]+)/)
          if (m && !settled) {
            settled = true
            clearTimeout(timer)
            resolve({ ok: true, info: m[1] })
          }
          if (/ERROR:([^\r\n]+)/.test(errBuf) && !settled) {
            settled = true
            clearTimeout(timer)
            resolve({ ok: false, error: errBuf.trim() })
          }
        })
        nc.on('exit', () => {
          if (!settled) {
            settled = true
            clearTimeout(timer)
            resolve({ ok: false, error: errBuf.trim() || 'TactileCapture exited' })
          }
        })
      })

      if (ready.ok) {
        nativeCaptureProc = nc
        nativeCaptureInfo = ready.info
        nc._onEarlyData = onEarlyData
      } else {
        nc.stdout.off('data', onEarlyData)
        earlyChunks = []
        try { nc.kill() } catch {}
      }
    }

    if (this.testSource) {
      width = 1280
      height = 720
      fps = 60
      args.push(
        '-f', 'lavfi', '-i', `testsrc2=s=${width}x${height}:r=${fps}`,
        '-f', 'lavfi', '-i', 'sine=f=440:r=48000',
        '-map', '0:v',
        '-vf', hw.encoder === 'libx264' ? 'format=yuv420p' : 'format=nv12',
        '-map', '1:a',
        '-af', 'aresample=async=1:first_pts=0',
      )
    } else if (nativeCaptureProc) {
      const exe = ensureCSharpHelper(LOOPBACK_CS, LOOPBACK_EXE)
      if (exe) {
        useLoopback = true
        this.audioServer = net.createServer((sock) => {
          sock.on('data', (chunk) => this.audioRing.push(chunk))
          sock.on('error', () => {})
        })
        await new Promise((resolve) => {
          this.audioServer.listen(0, '127.0.0.1', () => {
            const addr = this.audioServer.address()
            port = typeof addr === 'object' && addr ? addr.port : 0
            resolve()
          })
        })
        if (port > 0) {
          const lb = spawn(LOOPBACK_EXE, [String(port)], { windowsHide: true, stdio: 'ignore' })
          this.loopbackProc = lb
          lb.on('exit', () => {
            if (this.loopbackProc === lb) this.loopbackProc = null
          })
          useLoopback = false // already spawned early so PCM streams before frame #0
        }
      }
      args.push('-fflags', '+genpts+nobuffer', '-probesize', '65536', '-analyzeduration', '500000', '-f', 'h264', '-r', String(fps), '-i', 'pipe:0')
      args.push('-map', '0:v', '-c:v', 'copy', '-bsf:v', 'h264_metadata=colour_primaries=1:transfer_characteristics=1:matrix_coefficients=1:video_full_range_flag=0')
    } else {
      const exe = ensureCSharpHelper(LOOPBACK_CS, LOOPBACK_EXE)
      if (!exe) {
        this.lastError = 'WASAPI loopback helper unavailable'
        return { ok: false, recording: false, error: this.lastError }
      }
      useLoopback = true
      port = await findFreePort()
      const mic = this.includeMic ? detectMicDevice(ffmpeg) : ''
      const isDda = hw.capture === 'ddagrab_d3d11' || hw.capture === 'ddagrab_cuda' || hw.capture === 'ddagrab'

      if (isDda) {
        args.push('-f', 'lavfi', '-i', `ddagrab=framerate=${fps}:draw_mouse=1:dup_frames=1`)
      } else {
        args.push('-f', 'gdigrab', '-framerate', String(fps), '-draw_mouse', '1', '-i', 'desktop')
      }

      args.push('-f', 's16le', '-ar', '48000', '-ac', '2', '-listen', '1', '-i', `tcp://127.0.0.1:${port}`)
      if (mic) {
        args.push('-f', 'dshow', '-rtbufsize', '64M', '-audio_buffer_size', '20', '-i', `audio=${mic}`)
      }

      const cpuScale = `hwdownload,format=bgra,scale=${width}:${height}:flags=fast_bilinear${hw.encoder === 'libx264' ? ',format=yuv420p' : ''}`
      const vChain =
        hw.capture === 'ddagrab_d3d11'
          ? scale ? cpuScale : ''
          : hw.capture === 'ddagrab_cuda'
            ? scale ? cpuScale : 'hwmap=derive_device=cuda'
            : hw.capture === 'ddagrab'
              ? scale ? cpuScale : `hwdownload,format=bgra${hw.encoder === 'libx264' ? ',format=yuv420p' : ''}`
              : `${scale ? `scale=${width}:${height}:flags=fast_bilinear,` : ''}${hw.encoder === 'libx264' ? 'format=yuv420p' : ''}`

      // Decouple video (-map 0:v) from audio mixing so audio buffers never stall desktop capture
      args.push('-map', '0:v')
      if (vChain) args.push('-vf', vChain)

      if (mic) {
        args.push(
          '-filter_complex',
          '[1:a]asetpts=PTS-STARTPTS,aresample=async=1:first_pts=0[desk];[2:a]asetpts=PTS-STARTPTS,aresample=async=1:first_pts=0[mic];[desk][mic]amix=inputs=2:duration=first:dropout_transition=0:normalize=0[aout]',
          '-map', '[aout]',
        )
      } else {
        args.push('-map', '1:a', '-af', 'asetpts=PTS-STARTPTS,aresample=async=1:first_pts=0')
      }
    }

    if (!nativeCaptureProc) {
      args.push(
        ...hw.encoderArgs,
        '-fps_mode', 'cfr',
        '-r', String(fps),
        '-g', String(gop),
        '-keyint_min', String(gop),
      )
    }
    if (nativeCaptureProc) {
      args.push(
        '-flush_packets', '1',
        '-f', 'mp4',
        '-movflags', 'frag_keyframe+empty_moov+default_base_moof',
        'pipe:1',
      )
    } else {
      args.push(
        '-c:a', 'aac',
        '-b:a', '160k',
        '-max_interleave_delta', '500000',
        '-avoid_negative_ts', 'make_zero',
        '-flush_packets', '1',
        '-f', 'mp4',
        '-movflags', 'frag_keyframe+empty_moov+default_base_moof',
        'pipe:1',
      )
    }

    const ff = spawn(ffmpeg, args, {
      windowsHide: true,
      stdio: [nativeCaptureProc ? 'pipe' : 'ignore', 'pipe', 'pipe'],
    })
    this.captureProc = nativeCaptureProc
    this.ffmpegProc = ff
    this.startedAt = Date.now()
    this.deque.streamStartTs = this.startedAt
    this.activeMeta = {
      width,
      height,
      fps,
      encoder: nativeCaptureProc ? (nativeCaptureInfo.split(':')[1] || 'mf_hw_h264') : hw.encoder,
      capture: this.testSource ? 'testsrc2' : nativeCaptureProc ? 'native_dxgi_mft' : hw.capture,
      display: disp,
    }

    if (nativeCaptureProc && ff.stdin) {
      if (nativeCaptureProc._onEarlyData) {
        nativeCaptureProc.stdout.off('data', nativeCaptureProc._onEarlyData)
      }
      for (const ec of earlyChunks) {
        try { ff.stdin.write(ec) } catch {}
      }
      earlyChunks = []
      nativeCaptureProc.stdout.pipe(ff.stdin)
      ff.stdin.on('error', () => {})
      nativeCaptureProc.on('exit', () => {
        if (this.captureProc === nativeCaptureProc) this.captureProc = null
      })
    }

    let boxBuf = Buffer.alloc(0)
    ff.stdout.on('data', (chunk) => {
      boxBuf = Buffer.concat([boxBuf, chunk])
      while (boxBuf.length >= 8) {
        const size = boxBuf.readUInt32BE(0)
        if (size < 8) {
          boxBuf = Buffer.alloc(0)
          break
        }
        if (boxBuf.length < size) break
        const type = boxBuf.toString('ascii', 4, 8)
        const box = boxBuf.subarray(0, size)
        boxBuf = boxBuf.subarray(size)
        this.deque.pushBox(type, box)
      }
    })

    ff.stderr.on('data', (chunk) => {
      const msg = String(chunk || '').trim()
      if (msg && /error|failed|cannot|denied/i.test(msg)) {
        this.lastError = msg.slice(0, 220)
      }
    })

    ff.on('exit', () => {
      if (this.ffmpegProc === ff) {
        this.ffmpegProc = null
        this.startedAt = 0
      }
      if (this.captureProc) {
        try { this.captureProc.kill() } catch {}
        this.captureProc = null
      }
      if (this.loopbackProc) {
        try { this.loopbackProc.kill() } catch {}
        this.loopbackProc = null
      }
      if (this.audioServer) {
        try { this.audioServer.close() } catch {}
        this.audioServer = null
      }
      this.emit('stopped')
    })

    if (useLoopback) {
      const lb = spawn(LOOPBACK_EXE, [String(port)], { windowsHide: true, stdio: 'ignore' })
      this.loopbackProc = lb
      lb.on('exit', () => {
        if (this.loopbackProc === lb) this.loopbackProc = null
      })
    }

    await new Promise((r) => setTimeout(r, 950))
    if (this.ffmpegProc !== ff) {
      return {
        ok: false,
        recording: false,
        error: this.lastError || 'Recorder process exited immediately',
      }
    }

    this.emit('started', this.activeMeta)
    return { ok: true, recording: true, ...this.status() }
  }

  stop() {
    if (this.captureProc) {
      try { this.captureProc.kill() } catch {}
      this.captureProc = null
    }
    if (this.loopbackProc) {
      try { this.loopbackProc.kill() } catch {}
      this.loopbackProc = null
    }
    if (this.ffmpegProc) {
      try { this.ffmpegProc.kill() } catch {}
      this.ffmpegProc = null
    }
    if (this.audioServer) {
      try { this.audioServer.close() } catch {}
      this.audioServer = null
    }
    this.startedAt = 0
    this.deque.clear()
    this.audioRing.clear()
    return { ok: true, recording: false }
  }

  /**
   * Cuts the last `durationSec` (default 90s = 1m 30s) from the in-memory GOP deque
   * and writes a clean, faststart MP4 without stopping the live recording.
   * Modeled on `replay_buffer_save` + `replay_buffer_mux_thread` in `obs-ffmpeg-mux.c`.
   */
  async saveReplay(durationSec = this.maxDurationSec, customOutPath = '') {
    if (!this.ffmpegProc && this.deque.fragments.length === 0) {
      return { ok: false, error: 'Recorder is not running.' }
    }
    const snap = this.deque.snapshot(durationSec)
    if (!snap) {
      return { ok: false, error: this.lastError || 'Buffer warming up — wait ~2 seconds and try again.' }
    }
    if (this.saving) {
      return { ok: false, error: 'Already writing a replay file, try again in a moment.' }
    }

    this.saving = true
    try {
      fs.mkdirSync(this.outputDir, { recursive: true })
      const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
      const tmpFrag = path.join(this.outputDir, `.tmp_${stamp}.mp4`)
      const tmpPcm = path.join(this.outputDir, `.tmp_${stamp}.pcm`)
      const outPath = customOutPath ? path.resolve(customOutPath) : path.join(this.outputDir, `replay_${stamp}.mp4`)
      const ffmpeg = findBin('ffmpeg')
      const pcmSnap = this.audioRing.snapshot(snap.startTs, snap.endTs)
      const hasPcm = Boolean(pcmSnap && pcmSnap.length > 0)

      const ws = fs.createWriteStream(tmpFrag)
      ws.write(snap.initSegment)
      for (const chunk of snap.chunks) {
        ws.write(chunk)
      }
      await new Promise((resolve, reject) => {
        ws.on('finish', resolve)
        ws.on('error', reject)
        ws.end()
      })
      if (hasPcm) {
        fs.writeFileSync(tmpPcm, pcmSnap)
      }

      const muxArgs = hasPcm
        ? [
            '-hide_banner',
            '-loglevel', 'error',
            '-y',
            '-fflags', '+genpts',
            '-i', tmpFrag,
            '-f', 's16le',
            '-ar', '48000',
            '-ac', '2',
            '-i', tmpPcm,
            '-map', '0:v:0',
            '-map', '1:a:0',
            '-c:v', 'copy',
            '-colorspace', 'bt709',
            '-color_primaries', 'bt709',
            '-color_trc', 'bt709',
            '-color_range', 'tv',
            '-af', 'aresample=async=1:first_pts=0',
            '-c:a', 'aac',
            '-profile:a', 'aac_low',
            '-ac', '2',
            '-ar', '48000',
            '-b:a', '192k',
            '-shortest',
            '-movflags', '+faststart',
            outPath,
          ]
        : [
            '-hide_banner',
            '-loglevel', 'error',
            '-y',
            '-i', tmpFrag,
            '-map', '0:v?',
            '-map', '0:a?',
            '-c', 'copy',
            '-colorspace', 'bt709',
            '-color_primaries', 'bt709',
            '-color_trc', 'bt709',
            '-color_range', 'tv',
            '-movflags', '+faststart',
            outPath,
          ]

      try {
        await new Promise((resolve, reject) => {
          const mux = spawn(ffmpeg, muxArgs, { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] })
          let errTxt = ''
          mux.stderr.on('data', (d) => { errTxt += String(d) })
          mux.on('error', reject)
          mux.on('close', (code) => {
            if (code === 0 && fs.existsSync(outPath)) resolve()
            else reject(new Error(errTxt.trim() || `ffmpeg mux exited with code ${code}`))
          })
        })
      } finally {
        try { if (fs.existsSync(tmpFrag)) fs.unlinkSync(tmpFrag) } catch {}
        try { if (fs.existsSync(tmpPcm)) fs.unlinkSync(tmpPcm) } catch {}
      }

      const st = fs.statSync(outPath)
      const result = {
        ok: true,
        file: path.basename(outPath),
        path: outPath,
        size: st.size,
        durationSec: snap.durationSec,
        createdAt: st.mtimeMs,
      }
      this.emit('saved', result)
      return result
    } catch (err) {
      return { ok: false, error: String(err?.message || err) }
    } finally {
      this.saving = false
    }
  }

  listReplays() {
    if (!fs.existsSync(this.outputDir)) return []
    return fs
      .readdirSync(this.outputDir)
      .filter((f) => f.toLowerCase().endsWith('.mp4'))
      .map((f) => {
        const full = path.join(this.outputDir, f)
        const st = fs.statSync(full)
        return { file: f, path: full, size: st.size, createdAt: st.mtimeMs }
      })
      .sort((a, b) => b.createdAt - a.createdAt)
  }

  status() {
    return {
      recording: Boolean(this.ffmpegProc),
      startedAt: this.startedAt,
      bufferedSec: this.deque.fragments.length * this.gopSec,
      maxDurationSec: this.maxDurationSec,
      bufferBytes: this.deque.totalBytes,
      fragmentCount: this.deque.fragments.length,
      saving: this.saving,
      error: this.lastError,
      outputDir: this.outputDir,
      ...(this.activeMeta || {}),
    }
  }
}

export function createReplayRecorder(options = {}) {
  return new ReplayRecorder(options)
}
