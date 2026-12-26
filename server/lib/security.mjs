import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

const AUTH_FILE = path.resolve('server/data/auth.json')

let authConfig = null

function loadAuthConfig() {
  if (authConfig) return authConfig
  try {
    if (fs.existsSync(AUTH_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(AUTH_FILE, 'utf8') || '{}')
      if (parsed?.token && parsed?.hmacSecret) {
        authConfig = {
          token: String(parsed.token),
          hmacSecret: String(parsed.hmacSecret),
          allowScript: Boolean(parsed.allowScript),
        }
        return authConfig
      }
    }
  } catch {}
  authConfig = {
    token: crypto.randomBytes(6).toString('hex').toUpperCase(),
    hmacSecret: crypto.randomBytes(32).toString('hex'),
    allowScript: false,
  }
  saveAuthConfig()
  return authConfig
}

function saveAuthConfig() {
  if (!authConfig) return
  try {
    fs.mkdirSync(path.dirname(AUTH_FILE), { recursive: true })
    fs.writeFileSync(AUTH_FILE, JSON.stringify(authConfig, null, 2), 'utf8')
  } catch {}
}

// Ensure pairing token exists immediately on server startup
loadAuthConfig()

export function getPairingToken() {
  return loadAuthConfig().token
}

export function isScriptEnabled() {
  return Boolean(loadAuthConfig().allowScript)
}

export function setScriptEnabled(enabled) {
  const cfg = loadAuthConfig()
  cfg.allowScript = Boolean(enabled)
  saveAuthConfig()
  return cfg.allowScript
}

export function isLocalRequest(req) {
  const addr = String(req?.socket?.remoteAddress || '')
  return addr === '127.0.0.1' || addr === '::1' || addr === '::ffff:127.0.0.1'
}

function safeEqualStr(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8')
  const bufB = Buffer.from(String(b || ''), 'utf8')
  if (bufA.length === 0 || bufA.length !== bufB.length) return false
  return crypto.timingSafeEqual(bufA, bufB)
}

export function verifyPairingToken(candidate) {
  return safeEqualStr(String(candidate || '').trim(), loadAuthConfig().token)
}

function signToken(kind, ttlMs) {
  const { hmacSecret } = loadAuthConfig()
  const exp = Date.now() + ttlMs
  const payload = `${kind}.${exp}`
  const sig = crypto.createHmac('sha256', hmacSecret).update(payload).digest('hex')
  return `${payload}.${sig}`
}

function verifySignedToken(token, expectedKind) {
  const parts = String(token || '').split('.')
  if (parts.length !== 3) return false
  const [kind, expStr, sig] = parts
  if (expectedKind && kind !== expectedKind) return false
  const exp = Number(expStr)
  if (!Number.isFinite(exp) || exp < Date.now()) return false
  const { hmacSecret } = loadAuthConfig()
  const expected = crypto.createHmac('sha256', hmacSecret).update(`${kind}.${expStr}`).digest('hex')
  return safeEqualStr(sig, expected)
}

export function issueSessionTokens() {
  return {
    sessionToken: signToken('sess', 7 * 24 * 60 * 60 * 1000),
    streamToken: signToken('media', 12 * 60 * 60 * 1000),
  }
}

function parseCookie(header, name) {
  const raw = String(header || '')
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=')
    if (idx === -1) continue
    if (part.slice(0, idx).trim() === name) {
      return decodeURIComponent(part.slice(idx + 1).trim())
    }
  }
  return ''
}

export function isAuthorizedRequest(req, parsedUrl) {
  const headerToken = req.headers['x-tactile-token']
  if (headerToken && (verifyPairingToken(headerToken) || verifySignedToken(headerToken, 'media'))) {
    return true
  }
  const auth = String(req.headers.authorization || '')
  if (auth.toLowerCase().startsWith('bearer ')) {
    const bearer = auth.slice(7).trim()
    if (verifyPairingToken(bearer) || verifySignedToken(bearer, 'media')) return true
  }
  const cookieToken = parseCookie(req.headers.cookie, 'tactile_session')
  if (cookieToken && verifySignedToken(cookieToken, 'sess')) {
    return true
  }
  const queryToken = parsedUrl?.searchParams?.get('token')
  if (queryToken && (verifySignedToken(queryToken, 'media') || verifyPairingToken(queryToken))) {
    return true
  }
  return false
}

export function isAllowedOrigin(origin) {
  if (!origin) return false
  if (origin === 'https://appassets.androidplatform.net') return true
  if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)) return true
  if (/^http:\/\/(192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)(:\d+)?$/i.test(origin)) {
    return true
  }
  return false
}

export function getCorsHeaders(req) {
  const origin = String(req?.headers?.origin || '')
  if (!isAllowedOrigin(origin)) {
    return {}
  }
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Credentials': 'true',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Tactile-Token',
    Vary: 'Origin',
  }
}
