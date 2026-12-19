import fs from 'node:fs'
import path from 'node:path'

const SFX_DIR = path.resolve('server/data/sfx')
const SAMPLE_RATE = 44100

export const BUILTIN_SFX = [
  { id: 'beep', name: 'Beep', color: '#f0504f', duration: '0.4s' },
  { id: 'airhorn', name: 'Airhorn', color: '#f2812f', duration: '0.9s' },
  { id: 'ding', name: 'Ding', color: '#46d4bb', duration: '0.5s' },
  { id: 'levelup', name: 'Level Up', color: '#3fd07a', duration: '0.6s' },
  { id: 'rimshot', name: 'Rimshot', color: '#f2b53a', duration: '0.7s' },
  { id: 'sad', name: 'Sad Horn', color: '#5b72ff', duration: '1.1s' },
  { id: 'bassdrop', name: 'Bass Drop', color: '#e0509a', duration: '0.8s' },
  { id: 'pop', name: 'Pop', color: '#8e9cff', duration: '0.2s' },
]

function writeWav(filePath, samples) {
  const numSamples = samples.length
  const buf = Buffer.alloc(44 + numSamples * 2)
  buf.write('RIFF', 0)
  buf.writeUInt32LE(36 + numSamples * 2, 4)
  buf.write('WAVE', 8)
  buf.write('fmt ', 12)
  buf.writeUInt32LE(16, 16)
  buf.writeUInt16LE(1, 20)
  buf.writeUInt16LE(1, 22)
  buf.writeUInt32LE(SAMPLE_RATE, 24)
  buf.writeUInt32LE(SAMPLE_RATE * 2, 28)
  buf.writeUInt16LE(2, 32)
  buf.writeUInt16LE(16, 34)
  buf.write('data', 36)
  buf.writeUInt32LE(numSamples * 2, 40)
  for (let i = 0; i < numSamples; i++) {
    const v = Math.max(-1, Math.min(1, samples[i]))
    buf.writeInt16LE(Math.round(v * 32767), 44 + i * 2)
  }
  fs.writeFileSync(filePath, buf)
}

function synthSfx(id) {
  const gen = (sec, fn) => {
    const len = Math.floor(sec * SAMPLE_RATE)
    const out = new Float32Array(len)
    for (let i = 0; i < len; i++) out[i] = fn(i / SAMPLE_RATE, sec)
    return out
  }
  switch (id) {
    case 'beep':
      return gen(0.42, (t, dur) => {
        const env = t < 0.01 ? t / 0.01 : t > dur - 0.02 ? (dur - t) / 0.02 : 1
        return Math.sin(2 * Math.PI * 1000 * t) * 0.55 * env
      })
    case 'airhorn':
      return gen(0.85, (t, dur) => {
        const env = t < 0.02 ? t / 0.02 : Math.max(0, 1 - Math.max(0, t - (dur - 0.15)) / 0.15)
        const s =
          Math.sin(2 * Math.PI * 466 * t) +
          0.6 * Math.sin(2 * Math.PI * 587 * t) +
          0.4 * Math.sin(2 * Math.PI * 932 * t)
        return Math.tanh(s * 0.9) * 0.45 * env
      })
    case 'ding':
      return gen(0.55, (t) => {
        const env = Math.exp(-t * 7)
        return (Math.sin(2 * Math.PI * 1046.5 * t) + 0.4 * Math.sin(2 * Math.PI * 2093 * t)) * 0.42 * env
      })
    case 'levelup':
      return gen(0.6, (t) => {
        const freqs = [523.25, 659.25, 783.99, 1046.5]
        const idx = Math.min(3, Math.floor(t / 0.13))
        const lt = t - idx * 0.13
        const env = Math.exp(-lt * 8)
        return Math.sin(2 * Math.PI * freqs[idx] * t) * 0.5 * env
      })
    case 'rimshot':
      return gen(0.7, (t) => {
        const hit1 = t < 0.12 ? (Math.random() * 2 - 1) * Math.exp(-t * 35) : 0
        const hit2 = t >= 0.16 && t < 0.3 ? (Math.random() * 2 - 1) * Math.exp(-(t - 0.16) * 35) : 0
        const crash = t >= 0.32 ? (Math.random() * 2 - 1) * Math.exp(-(t - 0.32) * 7) * 0.6 : 0
        const tom = t >= 0.16 && t < 0.3 ? Math.sin(2 * Math.PI * 140 * (t - 0.16)) * Math.exp(-(t - 0.16) * 18) : 0
        return (hit1 + hit2 + crash + tom) * 0.5
      })
    case 'sad':
      return gen(1.1, (t) => {
        const notes = [
          [0, 0.25, 311.13],
          [0.26, 0.52, 293.66],
          [0.53, 0.78, 277.18],
          [0.79, 1.1, 261.63],
        ]
        for (const [a, b, f] of notes) {
          if (t >= a && t <= b) {
            const lt = t - a
            const vib = b === 1.1 ? Math.sin(2 * Math.PI * 6 * lt) * 6 : 0
            const env = Math.min(1, lt / 0.02) * Math.exp(-lt * (b === 1.1 ? 2.5 : 4))
            return Math.tanh(Math.sin(2 * Math.PI * (f + vib) * t) * 1.6) * 0.4 * env
          }
        }
        return 0
      })
    case 'bassdrop':
      return gen(0.8, (t) => {
        const freq = 140 * Math.exp(-t * 2.8) + 38
        const env = Math.exp(-t * 3.2)
        return Math.sin(2 * Math.PI * freq * t) * 0.7 * env
      })
    case 'pop':
    default:
      return gen(0.16, (t) => {
        const freq = 350 + t * 2400
        const env = Math.exp(-t * 28)
        return Math.sin(2 * Math.PI * freq * t) * 0.55 * env
      })
  }
}

export function ensureSfxFiles() {
  fs.mkdirSync(SFX_DIR, { recursive: true })
  for (const sfx of BUILTIN_SFX) {
    const file = path.join(SFX_DIR, `${sfx.id}.wav`)
    if (!fs.existsSync(file)) {
      writeWav(file, synthSfx(sfx.id))
    }
  }
}

export function listSoundboardItems() {
  ensureSfxFiles()
  const custom = []
  try {
    for (const f of fs.readdirSync(SFX_DIR)) {
      if (!f.toLowerCase().endsWith('.wav')) continue
      const id = f.slice(0, -4)
      if (BUILTIN_SFX.some((b) => b.id === id)) continue
      custom.push({ id, name: id.replace(/[-_]+/g, ' '), color: '#46d4bb', duration: 'WAV', custom: true })
    }
  } catch {}
  return [...BUILTIN_SFX, ...custom]
}

export function resolveSoundPath(idOrPath) {
  ensureSfxFiles()
  const raw = String(idOrPath || '').trim()
  if (!raw) return ''
  if (/^[a-zA-Z0-9_-]+$/.test(raw)) {
    const candidate = path.join(SFX_DIR, `${raw}.wav`)
    if (fs.existsSync(candidate)) return candidate
  }
  const resolved = path.resolve(raw)
  if (raw.toLowerCase().endsWith('.wav') && resolved.startsWith(path.resolve(SFX_DIR) + path.sep) && fs.existsSync(resolved)) {
    return resolved
  }
  return ''
}
