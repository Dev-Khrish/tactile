import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { spawn } from 'node:child_process'
import { getProfileRecord, getTodosData, saveProfileState, saveTodosData, subscribeProfile, subscribeTodos } from './lib/store.mjs'
import { getAirQualityState, getCryptoState, getHolidaysState, getNewsState, getTwitchChannelInfo, getWeatherState, renderNewsEmbedHtml, searchCrypto } from './lib/feeds.mjs'
import { discoverGitRepos, getGitPulseState, runGitPulseAction } from './lib/git.mjs'
import {
  controlSoundOnWindows,
  controlSpotify,
  getActiveWindowProcess,
  getMixerState,
  getPicoDeckLayout,
  getProcesses,
  getSpotifyState,
  getSystemStats,
  getWindowsClipboard,
  killProcessByName,
  launchAppOnWindows,
  listAudioOutputsOnWindows,
  listInstalledApps,
  listInstalledGames,
  openUrlOnWindows,
  pasteToWindows,
  runPowerActionOnWindows,
  runScriptOnWindows,
  sendHotkeyOnWindows,
  setMixer,
  setWindowsClipboard,
  streamPicoDeckPresses,
  switchAudioOutputOnWindows,
  typeTextOnWindows,
} from './lib/windows.mjs'
import { getObsStatus, getSavedObsPassword, readObsLocalConfig, runObsAction, setSavedObsPassword, subscribeObs } from './lib/obs.mjs'
import { getCorsHeaders, isAuthorizedRequest, isLocalRequest, isScriptEnabled, issueSessionTokens, setScriptEnabled, verifyPairingToken } from './lib/security.mjs'
import { getAgentsRuleStatus, getAgentsState, installAgentRule, pollAgentReply, replyToAgent, subscribeAgents, updateAgentFromBridge } from './lib/agents.mjs'
import { listSoundboardItems, resolveSoundPath } from './lib/soundboard.mjs'
import { copyClipFileToClipboard, deleteClip, getClipFilePath, getClipPreviewMeta, getClipsState, getOrCreateClipPreview, recordClipActivity, renameClip, saveClip, setClipMic, showClipInFolder, startClipBuffer, stopClipBuffer, toggleShadowPlayReplay, updateClipSettings } from './lib/clips.mjs'
import {
  clearTwitchChat,
  createTwitchClip,
  createTwitchMarker,
  getChannelEmoteMap,
  getFollowedLiveStreams,
  getTwitchAuthStatus,
  getTwitchChatHistory,
  getTwitchLiveStatus,
  logoutTwitch,
  pollTwitchDeviceToken,
  runTwitchCommercial,
  saveTwitchConfig,
  searchTwitchCategories,
  sendTwitchChatMessage,
  startTwitchDeviceLogin,
  subscribeTwitchChat,
  updateTwitchChannel,
  updateTwitchChatSettings,
} from './lib/twitch.mjs'

const ROOT = path.resolve('out')
const PORT = Number(process.env.PORT || 3000)
const APP_VERSION = (() => {
  try {
    return JSON.parse(fs.readFileSync(path.resolve('package.json'), 'utf8')).version || '1.1.0'
  } catch {
    return '1.1.0'
  }
})()

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.mp4': 'video/mp4',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.apk': 'application/vnd.android.package-archive',
  '.webmanifest': 'application/manifest+json',
  '.txt': 'text/plain; charset=utf-8',
}

function sendJson(res, status, obj, extraHeaders = {}) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    ...(res._corsHeaders || {}),
    'Cache-Control': 'no-store',
    ...extraHeaders,
  })
  res.end(JSON.stringify(obj))
}

function readBody(req, maxBytes = 2 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let body = ''
    let bytes = 0
    let done = false
    req.on('error', (err) => {
      if (!done) { done = true; reject(err) }
    })
    req.on('data', (chunk) => {
      if (done) return
      bytes += chunk.length
      if (bytes > maxBytes) {
        done = true
        reject(new Error('Request body too large'))
        req.destroy()
        return
      }
      body += chunk
    })
    req.on('end', () => {
      if (done) return
      done = true
      try {
        resolve(JSON.parse(body || '{}'))
      } catch (err) {
        reject(err)
      }
    })
  })
}

const server = http.createServer(async (req, res) => {
  res._corsHeaders = getCorsHeaders(req)
  if (req.method === 'OPTIONS') {
    res.writeHead(204, res._corsHeaders)
    return res.end()
  }

  const parsedUrl = new URL(req.url || '/', `http://localhost:${PORT}`)
  let urlPath = '/'
  try {
    urlPath = decodeURIComponent(parsedUrl.pathname)
  } catch {
    return sendJson(res, 400, { ok: false, error: 'Malformed URL encoding' })
  }
  const profile = parsedUrl.searchParams.get('profile') || 'default'

  // Pairing & auth enforcement for every /api route
  if (urlPath === '/api/pair' && req.method === 'POST') {
    try {
      const { token } = await readBody(req)
      if (!verifyPairingToken(token)) {
        return sendJson(res, 401, { ok: false, error: 'Invalid pairing token' })
      }
      const { sessionToken, streamToken } = issueSessionTokens()
      const cookie = `tactile_session=${encodeURIComponent(sessionToken)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800`
      return sendJson(
        res,
        200,
        {
          ok: true,
          streamToken,
          allowScript: isScriptEnabled(),
          isLocal: isLocalRequest(req),
        },
        { 'Set-Cookie': cookie },
      )
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: String(err) })
    }
  }

  if (urlPath.startsWith('/api/') && !isAuthorizedRequest(req, parsedUrl)) {
    return sendJson(res, 401, { ok: false, error: 'Unauthorized: pairing token required' })
  }

  if (urlPath === '/api/security' && req.method === 'GET') {
    return sendJson(res, 200, {
      ok: true,
      allowScript: isScriptEnabled(),
      isLocal: isLocalRequest(req),
      hasObsPassword: Boolean(getSavedObsPassword() || readObsLocalConfig().password),
    })
  }

  if (urlPath === '/api/security/script' && req.method === 'POST') {
    if (!isLocalRequest(req)) {
      return sendJson(res, 403, { ok: false, error: 'Script setting can only be changed on the PC.' })
    }
    try {
      const { enabled } = await readBody(req)
      return sendJson(res, 200, { ok: true, allowScript: setScriptEnabled(Boolean(enabled)) })
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: String(err) })
    }
  }

  if (urlPath === '/api/obs/config' && req.method === 'POST') {
    try {
      const { password } = await readBody(req)
      return sendJson(res, 200, setSavedObsPassword(password))
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: String(err) })
    }
  }

  // State & Todos sync
  if (urlPath === '/api/state' && req.method === 'GET') return sendJson(res, 200, getProfileRecord(profile))
  if (urlPath === '/api/state' && req.method === 'POST') {
    try {
      const parsed = await readBody(req)
      return sendJson(res, 200, saveProfileState(profile, parsed.state || parsed))
    } catch (err) {
      return sendJson(res, 400, { error: String(err) })
    }
  }
  if (urlPath === '/api/state/stream' && req.method === 'GET') return subscribeProfile(profile, req, res)

  if (urlPath === '/api/todos' && req.method === 'GET') return sendJson(res, 200, getTodosData())
  if (urlPath === '/api/todos' && req.method === 'POST') {
    try {
      return sendJson(res, 200, saveTodosData(await readBody(req)))
    } catch (err) {
      return sendJson(res, 400, { error: String(err) })
    }
  }
  if (urlPath === '/api/todos/stream' && req.method === 'GET') return subscribeTodos(req, res)

  // AI Agents Bridge (Antigravity, Claude Code, Codex)
  if (urlPath === '/api/agents' && req.method === 'GET') return sendJson(res, 200, getAgentsState())
  if (urlPath === '/api/agents/stream' && req.method === 'GET') return subscribeAgents(req, res)
  if (urlPath === '/api/agents' && req.method === 'POST') {
    try {
      return sendJson(res, 200, updateAgentFromBridge(await readBody(req)))
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: String(err) })
    }
  }
  if (urlPath === '/api/agents/reply' && req.method === 'POST') {
    try {
      return sendJson(res, 200, replyToAgent(await readBody(req)))
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: String(err) })
    }
  }
  if (urlPath === '/api/agents/reply' && req.method === 'GET') {
    const agent = parsedUrl.searchParams.get('agent') || 'antigravity'
    const peek = parsedUrl.searchParams.get('peek') === '1'
    return sendJson(res, 200, pollAgentReply(agent, peek))
  }
  if (urlPath === '/api/agents/setup' && req.method === 'GET') {
    return sendJson(res, 200, getAgentsRuleStatus())
  }
  if (urlPath === '/api/agents/setup' && req.method === 'POST') {
    try {
      return sendJson(res, 200, installAgentRule(await readBody(req)))
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: String(err) })
    }
  }

  // Feeds: Crypto, Weather, News
  if (urlPath === '/api/crypto/search' && req.method === 'GET') {
    return sendJson(res, 200, { results: await searchCrypto(parsedUrl.searchParams.get('q') || '') })
  }
  if (urlPath === '/api/crypto' && req.method === 'GET') {
    try {
      const force = parsedUrl.searchParams.get('refresh') === '1'
      const ids = parsedUrl.searchParams.get('ids') || ''
      const vs = parsedUrl.searchParams.get('vs') || 'usd'
      return sendJson(res, 200, await getCryptoState(ids, vs, force))
    } catch (err) {
      return sendJson(res, 500, { live: false, coins: [], error: String(err) })
    }
  }
  if (urlPath === '/api/weather' && req.method === 'GET') {
    return sendJson(res, 200, await getWeatherState(parsedUrl.searchParams.get('place') || 'auto'))
  }
  if (urlPath === '/api/git/repos' && req.method === 'GET') {
    return sendJson(res, 200, { repos: discoverGitRepos() })
  }
  if (urlPath === '/api/git' && req.method === 'GET') {
    return sendJson(res, 200, await getGitPulseState(parsedUrl.searchParams.get('path') || ''))
  }
  if (urlPath === '/api/git/action' && req.method === 'POST') {
    try {
      return sendJson(res, 200, await runGitPulseAction(await readBody(req)))
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: String(err) })
    }
  }
  if (urlPath === '/api/airquality' && req.method === 'GET') {
    const place = parsedUrl.searchParams.get('place') || 'auto'
    const force = parsedUrl.searchParams.get('refresh') === '1'
    return sendJson(res, 200, await getAirQualityState(place, force))
  }
  if (urlPath === '/api/holidays' && req.method === 'GET') {
    const place = parsedUrl.searchParams.get('place') || 'auto'
    const year = Number(parsedUrl.searchParams.get('year') || new Date().getFullYear())
    return sendJson(res, 200, await getHolidaysState(place, year))
  }
  if (urlPath === '/api/twitch' && req.method === 'GET') {
    const channel = parsedUrl.searchParams.get('channel') || ''
    return sendJson(res, 200, await getTwitchLiveStatus(channel))
  }
  if (urlPath === '/api/twitch/emotes' && req.method === 'GET') {
    const channel = parsedUrl.searchParams.get('channel') || ''
    return sendJson(res, 200, { emotes: await getChannelEmoteMap(channel) })
  }
  if (urlPath === '/api/twitch/auth' && req.method === 'GET') {
    return sendJson(res, 200, getTwitchAuthStatus())
  }
  if (urlPath === '/api/twitch/auth/config' && req.method === 'POST') {
    try { return sendJson(res, 200, saveTwitchConfig(await readBody(req))) }
    catch (err) { return sendJson(res, 400, { ok: false, error: String(err) }) }
  }
  if (urlPath === '/api/twitch/auth/start' && req.method === 'POST') {
    try {
      const body = await readBody(req)
      return sendJson(res, 200, await startTwitchDeviceLogin(body?.clientId))
    } catch (err) { return sendJson(res, 400, { ok: false, error: String(err) }) }
  }
  if (urlPath === '/api/twitch/auth/poll' && req.method === 'POST') {
    try {
      const body = await readBody(req)
      return sendJson(res, 200, await pollTwitchDeviceToken(body?.deviceCode))
    } catch (err) { return sendJson(res, 400, { ok: false, error: String(err) }) }
  }
  if (urlPath === '/api/twitch/auth/logout' && req.method === 'POST') {
    try { return sendJson(res, 200, await logoutTwitch()) }
    catch (err) { return sendJson(res, 500, { ok: false, error: String(err) }) }
  }
  if (urlPath === '/api/twitch/chat' && req.method === 'POST') {
    try {
      const body = await readBody(req)
      return sendJson(res, 200, await sendTwitchChatMessage(body))
    } catch (err) { return sendJson(res, 400, { ok: false, error: String(err) }) }
  }
  if (urlPath === '/api/twitch/chat/stream' && req.method === 'GET') {
    return subscribeTwitchChat(req, res)
  }
  if (urlPath === '/api/twitch/chat/clear' && req.method === 'POST') {
    try {
      const body = await readBody(req)
      return sendJson(res, 200, await clearTwitchChat(body))
    } catch (err) { return sendJson(res, 400, { ok: false, error: String(err) }) }
  }
  if (urlPath === '/api/twitch/categories' && req.method === 'GET') {
    return sendJson(res, 200, await searchTwitchCategories(parsedUrl.searchParams.get('q') || ''))
  }
  if (urlPath === '/api/twitch/followed' && req.method === 'GET') {
    return sendJson(res, 200, await getFollowedLiveStreams())
  }
  if (urlPath === '/api/twitch/history' && req.method === 'GET') {
    return sendJson(res, 200, await getTwitchChatHistory(parsedUrl.searchParams.get('channel') || ''))
  }
  if (urlPath === '/api/twitch/channel' && req.method === 'POST') {
    try { return sendJson(res, 200, await updateTwitchChannel(await readBody(req))) }
    catch (err) { return sendJson(res, 400, { ok: false, error: String(err) }) }
  }
  if (urlPath === '/api/twitch/chat-settings' && req.method === 'POST') {
    try { return sendJson(res, 200, await updateTwitchChatSettings(await readBody(req))) }
    catch (err) { return sendJson(res, 400, { ok: false, error: String(err) }) }
  }
  if (urlPath === '/api/twitch/marker' && req.method === 'POST') {
    try { return sendJson(res, 200, await createTwitchMarker(await readBody(req))) }
    catch (err) { return sendJson(res, 400, { ok: false, error: String(err) }) }
  }
  if (urlPath === '/api/twitch/clip' && req.method === 'POST') {
    try { return sendJson(res, 200, await createTwitchClip(await readBody(req))) }
    catch (err) { return sendJson(res, 400, { ok: false, error: String(err) }) }
  }
  if (urlPath === '/api/twitch/commercial' && req.method === 'POST') {
    try { return sendJson(res, 200, await runTwitchCommercial(await readBody(req))) }
    catch (err) { return sendJson(res, 400, { ok: false, error: String(err) }) }
  }
  if (urlPath === '/api/news' && req.method === 'GET') {
    try {
      return sendJson(res, 200, await getNewsState(parsedUrl.searchParams.get('refresh') === '1'))
    } catch (err) {
      return sendJson(res, 500, { stories: [], error: String(err) })
    }
  }
  if (urlPath === '/api/news/embed' && req.method === 'GET') {
    const targetUrl = parsedUrl.searchParams.get('url') || ''
    if (!/^https?:\/\//i.test(targetUrl)) {
      res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' })
      return res.end('<html><body style="background:#14151a;color:#fff;font-family:sans-serif;padding:24px;">Invalid URL</body></html>')
    }
    try {
      const html = await renderNewsEmbedHtml(targetUrl)
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', ...getCorsHeaders(req) })
      return res.end(html)
    } catch (err) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
      return res.end(`<html><body style="background:#14151a;color:#fff;font-family:sans-serif;padding:24px;"><h3>Could not load article</h3><p style="opacity:0.7">${String(err)}</p></body></html>`)
    }
  }

  // Windows Controls: Open URL, Processes, Clipboard, PicoDeck, Mixer, Spotify
  if (urlPath === '/api/open-url' && req.method === 'POST') {
    try {
      const { url } = await readBody(req)
      if (!url || !/^https?:\/\//i.test(url)) return sendJson(res, 400, { ok: false, error: 'Invalid URL' })
      await openUrlOnWindows(url)
      return sendJson(res, 200, { ok: true })
    } catch (err) {
      return sendJson(res, 500, { ok: false, error: String(err) })
    }
  }
  if (urlPath === '/api/launch' && req.method === 'POST') {
    try {
      const { target } = await readBody(req)
      const clean = String(target || '').trim()
      if (!clean || clean.length > 500 || /[;&|`$<>]/.test(clean)) {
        return sendJson(res, 400, { ok: false, error: 'Invalid launch target' })
      }
      await launchAppOnWindows(clean)
      return sendJson(res, 200, { ok: true })
    } catch (err) {
      return sendJson(res, 500, { ok: false, error: String(err) })
    }
  }
  if (urlPath === '/api/apps' && req.method === 'GET') {
    try {
      return sendJson(res, 200, { apps: await listInstalledApps() })
    } catch (err) {
      return sendJson(res, 500, { apps: [], error: String(err) })
    }
  }
  if (urlPath === '/api/games' && req.method === 'GET') {
    try {
      return sendJson(res, 200, { games: await listInstalledGames() })
    } catch (err) {
      return sendJson(res, 500, { games: [], error: String(err) })
    }
  }
  if (urlPath === '/api/hotkey' && req.method === 'POST') {
    try {
      const { keys } = await readBody(req)
      const clean = String(keys || '').trim()
      if (!clean || clean.length > 80) return sendJson(res, 400, { ok: false, error: 'Invalid hotkey' })
      await sendHotkeyOnWindows(clean)
      return sendJson(res, 200, { ok: true })
    } catch (err) {
      return sendJson(res, 500, { ok: false, error: String(err) })
    }
  }
  if (urlPath === '/api/type' && req.method === 'POST') {
    try {
      const { text } = await readBody(req)
      const clean = String(text ?? '')
      if (!clean || clean.length > 2000) return sendJson(res, 400, { ok: false, error: 'Invalid text' })
      await typeTextOnWindows(clean)
      return sendJson(res, 200, { ok: true })
    } catch (err) {
      return sendJson(res, 500, { ok: false, error: String(err) })
    }
  }
  if (urlPath === '/api/script' && req.method === 'POST') {
    if (!isScriptEnabled()) {
      return sendJson(res, 403, { ok: false, error: 'Custom scripts are disabled on this PC.' })
    }
    try {
      const { script } = await readBody(req)
      const clean = String(script || '').trim()
      if (!clean || clean.length > 8000) return sendJson(res, 400, { ok: false, error: 'Invalid script' })
      await runScriptOnWindows(clean)
      return sendJson(res, 200, { ok: true })
    } catch (err) {
      return sendJson(res, 500, { ok: false, error: String(err) })
    }
  }
  if (urlPath === '/api/power' && req.method === 'POST') {
    try {
      const { action } = await readBody(req)
      const clean = String(action || '').trim().toLowerCase()
      if (!['lock', 'hibernate', 'shutdown'].includes(clean)) {
        return sendJson(res, 400, { ok: false, error: 'Invalid power action' })
      }
      await runPowerActionOnWindows(clean)
      return sendJson(res, 200, { ok: true })
    } catch (err) {
      return sendJson(res, 500, { ok: false, error: String(err) })
    }
  }
  if (urlPath === '/api/audio-outputs' && req.method === 'GET') {
    try {
      return sendJson(res, 200, { outputs: await listAudioOutputsOnWindows() })
    } catch (err) {
      return sendJson(res, 500, { outputs: [], error: String(err) })
    }
  }
  if (urlPath === '/api/audio-outputs/switch' && req.method === 'POST') {
    try {
      const { targetId } = await readBody(req)
      return sendJson(res, 200, await switchAudioOutputOnWindows(targetId || 'next'))
    } catch (err) {
      return sendJson(res, 500, { ok: false, error: String(err) })
    }
  }
  if (urlPath === '/api/active-window' && req.method === 'GET') {
    return sendJson(res, 200, await getActiveWindowProcess())
  }
  if (urlPath === '/api/sound' && req.method === 'POST') {
    try {
      const { action, path: soundPath } = await readBody(req)
      return sendJson(res, 200, await controlSoundOnWindows(action || 'play', soundPath || ''))
    } catch (err) {
      return sendJson(res, 500, { ok: false, error: String(err) })
    }
  }
  if (urlPath === '/api/obs/status' && req.method === 'GET') {
    const port = Number(parsedUrl.searchParams.get('port') || 0)
    const password = parsedUrl.searchParams.get('password') || ''
    return sendJson(res, 200, await getObsStatus({ port, password }))
  }
  if (urlPath === '/api/obs/stream' && req.method === 'GET') {
    const port = Number(parsedUrl.searchParams.get('port') || 0)
    const password = parsedUrl.searchParams.get('password') || ''
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      ...getCorsHeaders(req),
    })
    const unsub = subscribeObs(
      (state) => {
        try {
          res.write(`data: ${JSON.stringify(state)}\n\n`)
        } catch {}
      },
      { port, password },
    )
    const ping = setInterval(() => {
      try { res.write(': ping\n\n') } catch {}
    }, 15000)
    req.on('close', () => {
      clearInterval(ping)
      unsub()
    })
    return
  }
  if (urlPath === '/api/stream/autoconfig' && req.method === 'GET') {
    const cfg = readObsLocalConfig()
    return sendJson(res, 200, {
      wsEnabled: cfg.wsEnabled,
      obsPort: cfg.port,
      twitchChannel: cfg.twitchChannel,
      savedScenes: cfg.savedScenes,
    })
  }
  if (urlPath === '/api/soundboard' && req.method === 'GET') {
    return sendJson(res, 200, { sounds: listSoundboardItems() })
  }
  if (urlPath === '/api/soundboard' && req.method === 'POST') {
    try {
      const { action, id, path: rawPath } = await readBody(req)
      if (action === 'stop') {
        return sendJson(res, 200, await controlSoundOnWindows('stop', ''))
      }
      const resolved = resolveSoundPath(id || rawPath)
      if (!resolved) return sendJson(res, 404, { ok: false, error: 'Sound not found' })
      return sendJson(res, 200, await controlSoundOnWindows('play', resolved))
    } catch (err) {
      return sendJson(res, 500, { ok: false, error: String(err) })
    }
  }
  if (urlPath === '/api/clips' && req.method === 'GET') {
    return sendJson(res, 200, await getClipsState())
  }
  if (urlPath === '/api/clips/settings' && req.method === 'POST') {
    try {
      const { durationSec, showTopBarControls, saveDir } = await readBody(req)
      return sendJson(res, 200, updateClipSettings({ durationSec, showTopBarControls, saveDir }))
    } catch (err) {
      return sendJson(res, 500, { ok: false, error: String(err) })
    }
  }
  if (urlPath === '/api/clips/buffer' && req.method === 'POST') {
    try {
      const { action, includeMic, durationSec } = await readBody(req)
      if (action === 'shadowplay_toggle') return sendJson(res, 200, await toggleShadowPlayReplay())
      if (action === 'stop') return sendJson(res, 200, stopClipBuffer())
      if (action === 'start') return sendJson(res, 200, await startClipBuffer({ includeMic, durationSec }))
      const st = await getClipsState()
      return sendJson(res, 200, st.buffering ? stopClipBuffer() : await startClipBuffer({ includeMic }))
    } catch (err) {
      return sendJson(res, 500, { ok: false, error: String(err) })
    }
  }
  if (urlPath === '/api/clips/mic' && req.method === 'POST') {
    try {
      const { includeMic } = await readBody(req)
      const st = await getClipsState()
      const next = typeof includeMic === 'boolean' ? includeMic : !st.includeMic
      return sendJson(res, 200, await setClipMic(next))
    } catch (err) {
      return sendJson(res, 500, { ok: false, error: String(err) })
    }
  }
  if (urlPath === '/api/clips/save' && req.method === 'POST') {
    try {
      const { durationSec, mode } = await readBody(req)
      return sendJson(res, 200, await saveClip({ durationSec: durationSec ? Number(durationSec) : undefined, mode: mode || 'auto' }))
    } catch (err) {
      return sendJson(res, 500, { ok: false, error: String(err) })
    }
  }
  if (urlPath === '/api/clips/rename' && req.method === 'POST') {
    try {
      const { id, name } = await readBody(req)
      return sendJson(res, 200, await renameClip(id, name))
    } catch (err) {
      return sendJson(res, 500, { ok: false, error: String(err) })
    }
  }
  if (urlPath === '/api/clips/copy-file' && req.method === 'POST') {
    try {
      const { id } = await readBody(req)
      return sendJson(res, 200, await copyClipFileToClipboard(id))
    } catch (err) {
      return sendJson(res, 500, { ok: false, error: String(err) })
    }
  }
  if (urlPath === '/api/clips/show-in-folder' && req.method === 'POST') {
    try {
      const { id } = await readBody(req)
      return sendJson(res, 200, await showClipInFolder(id))
    } catch (err) {
      return sendJson(res, 500, { ok: false, error: String(err) })
    }
  }
  if (urlPath === '/api/clips/delete' && req.method === 'POST') {
    try {
      const { id } = await readBody(req)
      return sendJson(res, 200, await deleteClip(id))
    } catch (err) {
      return sendJson(res, 500, { ok: false, error: String(err) })
    }
  }
  if (urlPath === '/api/clips/activity' && req.method === 'POST') {
    try {
      const { id, kind } = await readBody(req)
      return sendJson(res, 200, recordClipActivity(id, kind))
    } catch (err) {
      return sendJson(res, 500, { ok: false, error: String(err) })
    }
  }
  if (urlPath.startsWith('/api/clips/meta/') && req.method === 'GET') {
    const fname = decodeURIComponent(urlPath.slice('/api/clips/meta/'.length))
    return sendJson(res, 200, await getClipPreviewMeta(fname))
  }
  if ((urlPath.startsWith('/api/clips/file/') || urlPath.startsWith('/api/clips/preview/')) && req.method === 'GET') {
    const isPreview = urlPath.startsWith('/api/clips/preview/')
    const prefix = isPreview ? '/api/clips/preview/' : '/api/clips/file/'
    const fname = decodeURIComponent(urlPath.slice(prefix.length))
    const filePath = isPreview ? await getOrCreateClipPreview(fname) : await getClipFilePath(fname)
    if (!filePath) return sendJson(res, 404, { ok: false, error: 'Clip file not found' })
    const ext = path.extname(filePath).toLowerCase()
    const mime = ext === '.mp4' ? 'video/mp4' : 'image/jpeg'
    const stat = fs.statSync(filePath)
    const range = req.headers.range
    if (range && ext === '.mp4') {
      const m = range.match(/bytes=(\d+)-(\d*)/)
      if (m) {
        const start = Number(m[1])
        const end = m[2] ? Math.min(stat.size - 1, Number(m[2])) : stat.size - 1
        if (start >= stat.size || start > end) {
          res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` })
          return res.end()
        }
        res.writeHead(206, {
          'Content-Range': `bytes ${start}-${end}/${stat.size}`,
          'Accept-Ranges': 'bytes',
          'Content-Length': end - start + 1,
          'Content-Type': mime,
          'Cache-Control': 'public, max-age=3600',
        })
        const rs = fs.createReadStream(filePath, { start, end, highWaterMark: 1024 * 1024 })
        rs.on('error', () => { if (!res.headersSent) res.writeHead(500); res.end() })
        rs.pipe(res)
        return
      }
    }
    res.writeHead(200, {
      'Content-Length': stat.size,
      'Content-Type': mime,
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'public, max-age=3600',
    })
    const rs = fs.createReadStream(filePath, { highWaterMark: 1024 * 1024 })
    rs.on('error', () => { if (!res.headersSent) res.writeHead(500); res.end() })
    rs.pipe(res)
    return
  }
  if (urlPath === '/api/obs' && req.method === 'POST') {
    try {
      const body = await readBody(req)
      return sendJson(res, 200, await runObsAction(body))
    } catch (err) {
      return sendJson(res, 200, { ok: false, error: String(err) })
    }
  }
  if (urlPath === '/api/processes' && req.method === 'GET') {
    try {
      const mode = parsedUrl.searchParams.get('mode') === 'advanced' ? 'advanced' : 'apps'
      return sendJson(res, 200, { processes: await getProcesses(mode), mode })
    } catch (err) {
      return sendJson(res, 500, { processes: [], error: String(err) })
    }
  }
  if (urlPath === '/api/processes/kill' && req.method === 'POST') {
    try {
      const { name } = await readBody(req)
      if (!name || typeof name !== 'string' || /[\\/:*?"<>|]/.test(name.trim())) return sendJson(res, 400, { ok: false, error: 'Invalid process name' })
      const protectedNames = new Set(['idle', 'system', 'csrss', 'wininit', 'services', 'lsass', 'svchost', 'dwm', 'explorer', 'node'])
      if (protectedNames.has(name.toLowerCase())) return sendJson(res, 403, { ok: false, error: 'Protected process' })
      await killProcessByName(name)
      return sendJson(res, 200, { ok: true })
    } catch (err) {
      return sendJson(res, 500, { ok: false, error: String(err) })
    }
  }
  if (urlPath === '/api/clipboard' && req.method === 'GET') {
    try {
      return sendJson(res, 200, { text: await getWindowsClipboard() })
    } catch (err) {
      return sendJson(res, 200, { text: '', error: String(err) })
    }
  }
  if (urlPath === '/api/clipboard' && req.method === 'POST') {
    try {
      const { text } = await readBody(req)
      await setWindowsClipboard(text)
      return sendJson(res, 200, { ok: true })
    } catch (err) {
      return sendJson(res, 500, { ok: false, error: String(err) })
    }
  }
  if (urlPath === '/api/clipboard/paste' && req.method === 'POST') {
    try {
      const { text } = await readBody(req)
      await pasteToWindows(text)
      return sendJson(res, 200, { ok: true })
    } catch (err) {
      return sendJson(res, 500, { ok: false, error: String(err) })
    }
  }
  if (urlPath === '/api/system' && req.method === 'GET') return sendJson(res, 200, await getSystemStats())
  if (urlPath === '/api/picodeck' && req.method === 'GET') return sendJson(res, 200, getPicoDeckLayout())
  if (urlPath === '/api/picodeck/stream' && req.method === 'GET') return streamPicoDeckPresses(req, res)
  if (urlPath === '/api/version' && req.method === 'GET') {
    try {
      return sendJson(res, 200, { version: APP_VERSION, buildId: String(fs.statSync(path.join(ROOT, 'index.html')).mtimeMs) })
    } catch {
      return sendJson(res, 200, { version: APP_VERSION, buildId: '0' })
    }
  }
  if (urlPath === '/api/server/restart' && req.method === 'POST') {
    sendJson(res, 200, { ok: true, restarting: true })
    setTimeout(() => {
      try {
        server.closeAllConnections?.()
        server.close()
      } catch {}
      const child = spawn(process.execPath, [import.meta.filename || path.resolve('server/index.mjs')], {
        cwd: process.cwd(),
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
        env: process.env,
      })
      child.unref()
      setTimeout(() => process.exit(0), 150)
    }, 120)
    return
  }
  if (urlPath === '/api/mixer' && req.method === 'GET') return sendJson(res, 200, await getMixerState())
  if (urlPath === '/api/mixer/set' && req.method === 'POST') {
    try {
      return sendJson(res, 200, await setMixer(await readBody(req)))
    } catch (err) {
      return sendJson(res, 500, { ok: false, error: String(err) })
    }
  }
  if (urlPath === '/api/spotify' && req.method === 'GET') {
    try {
      return sendJson(res, 200, await getSpotifyState())
    } catch (err) {
      return sendJson(res, 500, { active: false, error: String(err) })
    }
  }
  if (urlPath === '/api/spotify/control' && req.method === 'POST') {
    try {
      return sendJson(res, 200, await controlSpotify(await readBody(req)))
    } catch (err) {
      return sendJson(res, 500, { ok: false, error: String(err) })
    }
  }

  // Static files from out/ (prevent path traversal)
  const resolvedRoot = path.resolve(ROOT)
  let filePath = path.resolve(resolvedRoot, '.' + (urlPath === '/' ? '/index.html' : urlPath))
  if (filePath !== resolvedRoot && !filePath.startsWith(resolvedRoot + path.sep)) {
    res.writeHead(403, { 'Content-Type': 'text/plain' })
    return res.end('Forbidden')
  }
  if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
    filePath = fs.existsSync(filePath + '.html') ? filePath + '.html' : path.join(filePath, 'index.html')
  } else if (!fs.existsSync(filePath) && fs.existsSync(filePath + '.html')) {
    filePath += '.html'
  }
  if (!fs.existsSync(filePath)) {
    res.writeHead(404, { 'Content-Type': 'text/plain' })
    return res.end('Not found')
  }
  const ext = path.extname(filePath).toLowerCase()
  const mime = MIME[ext] || 'application/octet-stream'
  const cors = getCorsHeaders(req)
  const isNextStatic = urlPath.startsWith('/_next/static/')
  const cacheControl =
    ext === '.html'
      ? 'no-cache, no-store, must-revalidate'
      : isNextStatic
        ? 'public, max-age=31536000, immutable'
        : 'public, max-age=3600'

  const stat = fs.statSync(filePath)
  const range = req.headers.range
  if (range && (ext === '.mp4' || ext === '.webm')) {
    const m = /bytes=(\d+)-(\d*)/.exec(range)
    const start = m ? Number(m[1]) : 0
    const end = m && m[2] ? Math.min(Number(m[2]), stat.size - 1) : stat.size - 1
    if (start >= stat.size || end < start) {
      res.writeHead(416, { 'Content-Range': `bytes */${stat.size}`, ...cors })
      return res.end()
    }
    res.writeHead(206, {
      'Content-Type': mime,
      'Content-Range': `bytes ${start}-${end}/${stat.size}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': String(end - start + 1),
      'Cache-Control': cacheControl,
      ...cors,
    })
    const rs = fs.createReadStream(filePath, { start, end })
    rs.on('error', () => { if (!res.headersSent) res.writeHead(500); res.end() })
    return rs.pipe(res)
  }

  const isCompressible =
    ext === '.html' ||
    ext === '.js' ||
    ext === '.mjs' ||
    ext === '.css' ||
    ext === '.json' ||
    ext === '.svg' ||
    ext === '.txt' ||
    ext === '.webmanifest'
  const acceptEnc = String(req.headers['accept-encoding'] || '')
  const enc = isCompressible && stat.size >= 512
    ? (acceptEnc.includes('br') ? 'br' : acceptEnc.includes('gzip') ? 'gzip' : null)
    : null

  const headers = {
    'Content-Type': mime,
    'Cache-Control': cacheControl,
    ...cors,
    ...(ext === '.mp4' || ext === '.webm' ? { 'Accept-Ranges': 'bytes', 'Content-Length': String(stat.size) } : {}),
    ...(isCompressible ? { Vary: 'Accept-Encoding' } : {}),
    ...(enc ? { 'Content-Encoding': enc } : {}),
  }

  res.writeHead(200, headers)
  const staticStream = fs.createReadStream(filePath)
  staticStream.on('error', () => { if (!res.headersSent) res.writeHead(500); res.end() })
  if (enc === 'br') {
    const br = zlib.createBrotliCompress({ params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 } })
    br.on('error', () => { res.end() })
    return staticStream.pipe(br).pipe(res)
  }
  if (enc === 'gzip') {
    const gz = zlib.createGzip({ level: 6 })
    gz.on('error', () => { res.end() })
    return staticStream.pipe(gz).pipe(res)
  }
  staticStream.pipe(res)
})

server.listen(PORT, '0.0.0.0', () => {
  console.log(`TACTILE server listening on http://0.0.0.0:${PORT}`)
})
