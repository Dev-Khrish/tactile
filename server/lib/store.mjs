import fs from 'node:fs'
import path from 'node:path'
import { getCorsHeaders } from './security.mjs'

const PROFILES_FILE = path.resolve('server/data/profiles.json')
const TODOS_FILE = path.resolve('server/data/todos.json')

function sanitizeStateSecrets(state) {
  if (!state || typeof state !== 'object') return state
  if (!('twitchToken' in state) && !('obsPassword' in state)) return state
  const copy = { ...state }
  delete copy.twitchToken
  delete copy.obsPassword
  return copy
}

let profileStore = {}
try {
  if (fs.existsSync(PROFILES_FILE)) {
    const rawStore = JSON.parse(fs.readFileSync(PROFILES_FILE, 'utf8') || '{}')
    for (const [k, rec] of Object.entries(rawStore)) {
      if (rec && typeof rec === 'object') {
        profileStore[k] = { ...rec, state: sanitizeStateSecrets(rec.state) }
      }
    }
  }
} catch {
  profileStore = {}
}

const sseClients = new Map() // profile -> Set<res>
const todoSseClients = new Set()

const DEFAULT_TODOS = {
  version: 1,
  updatedAt: Date.now(),
  lists: [
    { name: 'Inbox', color: '#2fc4a8' },
    { name: 'Stream', color: '#4d7bff' },
  ],
  tasks: [
    { id: 1, title: 'Reply to the sponsor email', list: 'Inbox', bucket: 'today', done: false, createdAt: Date.now() - 40000 },
    { id: 2, title: 'Post the clip to Instagram', list: 'Stream', bucket: 'today', done: false, createdAt: Date.now() - 30000 },
    { id: 3, title: 'Order a new mic arm', list: 'Inbox', bucket: 'upcoming', dueLabel: 'This week', done: false, createdAt: Date.now() - 20000 },
    { id: 4, title: 'Gym at 7:30', list: 'Inbox', bucket: 'today', done: false, createdAt: Date.now() - 10000 },
    { id: 5, title: "Edit Friday's stream highlights", list: 'Stream', bucket: 'today', done: true, createdAt: Date.now() - 50000 },
  ],
}

let todoStore = DEFAULT_TODOS
try {
  if (fs.existsSync(TODOS_FILE)) {
    const parsed = JSON.parse(fs.readFileSync(TODOS_FILE, 'utf8'))
    if (parsed && Array.isArray(parsed.tasks) && Array.isArray(parsed.lists)) {
      todoStore = parsed
    }
  }
} catch {
  todoStore = DEFAULT_TODOS
}

function safeProfileKey(profile) {
  const clean = String(profile || 'default').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64)
  if (!clean || clean === '__proto__' || clean === 'constructor' || clean === 'prototype') return 'default'
  return clean
}

export function getProfileRecord(profile = 'default') {
  const key = safeProfileKey(profile)
  if (!Object.prototype.hasOwnProperty.call(profileStore, key)) {
    profileStore[key] = { version: 0, updatedAt: Date.now(), state: null }
  }
  return profileStore[key]
}

export function saveProfileState(profile, patch) {
  const key = safeProfileKey(profile)
  const current = getProfileRecord(key)
  const next = {
    version: current.version + 1,
    updatedAt: Date.now(),
    state: sanitizeStateSecrets({ ...(current.state || {}), ...patch }),
  }
  profileStore[key] = next
  try {
    fs.mkdirSync(path.dirname(PROFILES_FILE), { recursive: true })
    fs.writeFileSync(PROFILES_FILE, JSON.stringify(profileStore, null, 2))
  } catch {}
  const clients = sseClients.get(profile)
  if (clients) {
    const payload = `data: ${JSON.stringify(next)}\n\n`
    for (const client of clients) {
      try {
        client.write(payload)
      } catch {
        clients.delete(client)
      }
    }
  }
  return next
}

export function subscribeProfile(profile, req, res) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    ...getCorsHeaders(req),
  })
  res.write(`data: ${JSON.stringify(getProfileRecord(profile))}\n\n`)
  if (!sseClients.has(profile)) sseClients.set(profile, new Set())
  sseClients.get(profile).add(res)
  const heartbeat = setInterval(() => {
    try { res.write(': ping\n\n') } catch {}
  }, 15000)
  req.on('close', () => {
    clearInterval(heartbeat)
    sseClients.get(profile)?.delete(res)
  })
}

export function getTodosData() {
  return todoStore
}

export function saveTodosData(patch) {
  todoStore = {
    version: (todoStore.version || 0) + 1,
    updatedAt: Date.now(),
    lists: Array.isArray(patch.lists) ? patch.lists : todoStore.lists,
    tasks: Array.isArray(patch.tasks) ? patch.tasks : todoStore.tasks,
  }
  try {
    fs.mkdirSync(path.dirname(TODOS_FILE), { recursive: true })
    fs.writeFileSync(TODOS_FILE, JSON.stringify(todoStore, null, 2))
  } catch {}
  const payload = `data: ${JSON.stringify(todoStore)}\n\n`
  for (const client of todoSseClients) {
    try {
      client.write(payload)
    } catch {
      todoSseClients.delete(client)
    }
  }
  return todoStore
}

export function subscribeTodos(req, res) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    ...getCorsHeaders(req),
  })
  res.write(`data: ${JSON.stringify(todoStore)}\n\n`)
  todoSseClients.add(res)
  const heartbeat = setInterval(() => {
    try { res.write(': ping\n\n') } catch {}
  }, 15000)
  req.on('close', () => {
    clearInterval(heartbeat)
    todoSseClients.delete(res)
  })
}
