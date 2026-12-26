'use client'

import { useEffect, useRef, useState } from 'react'
import {
  ChevronLeft,
  ChevronRight,
  GripVertical,
  Layers,
  LayoutGrid,
  Mic,
  MicOff,
  Pause,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Sun,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { Pressable, RoundButton, Widget, WidgetHeader } from '../../ui'
import { useDevice, useMusic, type DeckSyncState } from '../../store'
import { cn } from '@/lib/utils'
import { getApiCandidates, startVisibilityAwarePoll, withAuthToken } from '@/lib/api'
import {
  createDefaultDeckConfig,
  DECK_ICONS,
  GAME_PRESETS,
  GRID_SLOTS,
  loadDeckConfig,
  makeSlotId,
  saveDeckConfig,
  type DeckConfig,
  type DeckSlot,
} from './deck-config'
import { DeckSlotModal } from './deck-editor'

type PicoGesture = {
  label: string
  count: number
  icon: string
}

type PicoKey = {
  number: number
  title: string
  gestures: PicoGesture[]
}

type PicoLayout = {
  version: number
  columns: number
  rows: number
  profile: { id: string; name: string }
  page: { id: string; name: string }
  keys: PicoKey[]
}

const GESTURE_TAGS = ['1×', '2×', 'Hold']
const GESTURE_COLORS: readonly string[] = ['#46d4bb', '#4d8bff', '#f2b53a']
type GestureKind = 'single' | 'double' | 'hold'

let sharedAudioCtx: AudioContext | null = null

function playGestureCue(kind: GestureKind) {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    if (!AudioCtx) return
    if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
      sharedAudioCtx = new AudioCtx()
    }
    const ctx = sharedAudioCtx
    if (ctx.state === 'suspended') void ctx.resume()
    const tone = (freq: number, start: number, dur: number) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.value = freq
      gain.gain.setValueAtTime(0.001, start)
      gain.gain.exponentialRampToValueAtTime(0.08, start + 0.008)
      gain.gain.exponentialRampToValueAtTime(0.001, start + dur)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(start)
      osc.stop(start + dur + 0.01)
    }
    const now = ctx.currentTime
    if (kind === 'single') tone(720, now, 0.075)
    else if (kind === 'double') {
      tone(640, now, 0.065)
      tone(810, now + 0.09, 0.07)
    } else {
      tone(460, now, 0.145)
    }
  } catch {}
}

type DragState = {
  fromIndex: number
  startX: number
  startY: number
  curX: number
  curY: number
  dragging: boolean
  overIndex: number | null
  slot: DeckSlot
}

export function DeckWidget() {
  const device = useDevice()
  const music = useMusic()
  const [localConfig, setLocalConfig] = useState<DeckConfig>(() => createDefaultDeckConfig())
  const ds = device.deckState
  const config: DeckConfig = (ds?.config as DeckConfig | undefined) ?? localConfig
  const profileIndex = ds?.profileIndex ?? 1
  const page = ds?.page ?? 0
  const activeGame = ds?.activeGame ?? null
  const pcMuted = ds?.pcMuted ?? false
  const discordMuted = ds?.discordMuted ?? false
  const customActive = ds?.customActive ?? {}
  const brightness = ds?.brightness ?? 1

  const setDeck = (patch: Partial<DeckSyncState>) => {
    const curr: DeckSyncState = {
      profileIndex,
      page,
      brightness,
      activeGame,
      pcMuted,
      discordMuted,
      customActive,
      ...(ds || {}),
    }
    device.set({ deckState: { ...curr, ...patch } })
  }

  const [pico, setPico] = useState<PicoLayout | null>(null)
  const [flash, setFlash] = useState<string | null>(null)
  const [picoFeedback, setPicoFeedback] = useState<{ key: number; kind: GestureKind; seq: number } | null>(null)
  const [pressedKeys, setPressedKeys] = useState<number[]>([])
  const [holdingKey, setHoldingKey] = useState<number | null>(null)
  const [editing, setEditing] = useState(false)
  const [modalSlotIndex, setModalSlotIndex] = useState<number | null>(null)
  const [addingProfile, setAddingProfile] = useState(false)
  const [newProfileName, setNewProfileName] = useState('')
  const [dragState, setDragState] = useState<DragState | null>(null)

  const slotRefs = useRef<(HTMLDivElement | null)[]>([])
  const dragRef = useRef<DragState | null>(null)
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const tapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const lastTapRef = useRef<{ key: number; time: number } | null>(null)
  const holdTriggeredRef = useRef(false)
  const lastClickSeqRef = useRef(0)
  const lastPicoSeqRef = useRef(0)
  const folderHistoryRef = useRef<number[]>([])
  const autoReturnRef = useRef<number | null>(null)
  const lastFgProcRef = useRef('')

  useEffect(() => {
    setLocalConfig(loadDeckConfig())
  }, [])

  const updateConfig = (updater: (prev: DeckConfig) => DeckConfig) => {
    const next = updater(config)
    setLocalConfig(next)
    saveDeckConfig(next)
    setDeck({ config: next })
  }

  const totalProfiles = 1 + config.profiles.length
  const safeProfileIndex = profileIndex < totalProfiles ? profileIndex : 0
  const isPico = safeProfileIndex === 0
  const activeProfile = !isPico ? config.profiles[safeProfileIndex - 1] : null
  const safePageIndex = activeProfile ? Math.min(page, Math.max(0, activeProfile.pages.length - 1)) : 0
  const activePage = activeProfile ? activeProfile.pages[safePageIndex] : null

  const updateCurrentPageSlots = (updater: (slots: (DeckSlot | null)[]) => (DeckSlot | null)[]) => {
    if (!activeProfile || !activePage) return
    updateConfig((prev) => ({
      ...prev,
      profiles: prev.profiles.map((prof) =>
        prof.id !== activeProfile.id
          ? prof
          : {
              ...prof,
              pages: prof.pages.map((pg, idx) =>
                idx !== safePageIndex ? pg : { ...pg, slots: updater([...pg.slots]) },
              ),
            },
      ),
    }))
  }

  // Pointer drag-and-drop listeners (active only while dragging/pressing in edit mode)
  useEffect(() => {
    if (!dragState) return

    const findSlotAtPoint = (x: number, y: number): number | null => {
      for (let i = 0; i < GRID_SLOTS; i++) {
        const el = slotRefs.current[i]
        if (!el) continue
        const r = el.getBoundingClientRect()
        if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) {
          return i
        }
      }
      return null
    }

    const onMove = (e: PointerEvent) => {
      const curr = dragRef.current
      if (!curr) return
      const dx = e.clientX - curr.startX
      const dy = e.clientY - curr.startY
      const started = curr.dragging || Math.hypot(dx, dy) > 8
      const overIndex = started ? findSlotAtPoint(e.clientX, e.clientY) : curr.overIndex
      const next: DragState = {
        ...curr,
        curX: e.clientX,
        curY: e.clientY,
        dragging: started,
        overIndex,
      }
      dragRef.current = next
      setDragState(next)
    }

    const onUp = () => {
      const curr = dragRef.current
      dragRef.current = null
      setDragState(null)
      if (!curr) return
      if (curr.dragging) {
        if (curr.overIndex !== null && curr.overIndex !== curr.fromIndex) {
          const from = curr.fromIndex
          const to = curr.overIndex
          updateCurrentPageSlots((slots) => {
            const tmp = slots[to]
            slots[to] = slots[from]
            slots[from] = tmp
            return slots
          })
        }
      } else {
        setModalSlotIndex(curr.fromIndex)
      }
    }

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Boolean(dragState), activeProfile?.id, safePageIndex])

  const triggerPicoFeedback = (keyNum: number, kind: GestureKind, broadcast = true) => {
    setPicoFeedback((prev) => ({ key: keyNum, kind, seq: (prev?.seq ?? 0) + 1 }))
    playGestureCue(kind)
    if (broadcast) {
      const nextSeq = (ds?.picoClick?.seq ?? lastPicoSeqRef.current) + 1
      lastPicoSeqRef.current = nextSeq
      setDeck({ picoClick: { key: keyNum, kind, seq: nextSeq } })
    }
    if (kind !== 'hold') {
      setTimeout(() => {
        setPicoFeedback((curr) => (curr && curr.key === keyNum && curr.kind === kind ? null : curr))
      }, 620)
    }
  }

  useEffect(() => {
    const seq = ds?.lastClick?.seq ?? 0
    if (seq > lastClickSeqRef.current && ds?.lastClick?.slotId) {
      lastClickSeqRef.current = seq
      const id = ds.lastClick.slotId
      setFlash(id)
      setTimeout(() => setFlash((f) => (f === id ? null : f)), 500)
    }
  }, [ds?.lastClick?.seq, ds?.lastClick?.slotId])

  useEffect(() => {
    const seq = ds?.picoClick?.seq ?? 0
    if (seq > lastPicoSeqRef.current && ds?.picoClick) {
      lastPicoSeqRef.current = seq
      triggerPicoFeedback(ds.picoClick.key, ds.picoClick.kind, false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ds?.picoClick?.seq])

  useEffect(() => {
    if (!isPico) return
    let cancelled = false
    let es: EventSource | null = null
    const poll = async () => {
      for (const base of getApiCandidates()) {
        try {
          const res = await fetch(`${base}/api/picodeck`, {
            cache: 'no-store',
            signal: AbortSignal.timeout(4000),
          })
          if (!res.ok) continue
          const data = await res.json()
          if (!cancelled && data?.available && data.layout) {
            setPico(data.layout)
          } else if (!cancelled && data?.available === false) {
            setPico(null)
          }
          if (!es && !cancelled) {
            es = new EventSource(withAuthToken(`${base}/api/picodeck/stream`))
            es.onmessage = (event) => {
              try {
                const ev = JSON.parse(event.data)
                if (typeof ev?.key !== 'number') return
                if (ev.kind === 'down') {
                  setPressedKeys((prev) => (prev.includes(ev.key) ? prev : [...prev, ev.key]))
                } else if (ev.kind === 'up') {
                  setPressedKeys((prev) => prev.filter((k) => k !== ev.key))
                  setPicoFeedback((curr) => (curr && curr.key === ev.key && curr.kind === 'hold' ? null : curr))
                } else if (ev.kind === 'single' || ev.kind === 'double' || ev.kind === 'hold') {
                  triggerPicoFeedback(ev.key, ev.kind)
                }
              } catch {}
            }
          }
          return
        } catch {}
      }
    }
    const stopPicoPoll = startVisibilityAwarePoll(poll, 1500)
    return () => {
      cancelled = true
      stopPicoPoll()
      es?.close()
    }
  }, [isPico])

  // Smart Auto-Profile: switch Deck profile automatically when a linked Windows app is focused
  useEffect(() => {
    const hasLinked = config.profiles.some((p) => Boolean(p.linkedApp?.trim()))
    if (!hasLinked || editing) return
    let cancelled = false
    const checkFg = async () => {
      for (const base of getApiCandidates()) {
        try {
          const res = await fetch(`${base}/api/active-window`, { cache: 'no-store', signal: AbortSignal.timeout(2000) })
          if (!res.ok) continue
          const data = await res.json()
          const proc = String(data?.processName || '').trim().toLowerCase()
          if (cancelled || !proc || proc === lastFgProcRef.current) break
          lastFgProcRef.current = proc
          const matchIdx = config.profiles.findIndex((p) => p.linkedApp && p.linkedApp.trim().toLowerCase() === proc)
          if (matchIdx >= 0) {
            const targetProfileIdx = matchIdx + 1
            if (profileIndex !== targetProfileIdx) {
              if (autoReturnRef.current === null) autoReturnRef.current = profileIndex
              setDeck({ profileIndex: targetProfileIdx, page: 0 })
            }
          } else if (autoReturnRef.current !== null) {
            const prevIdx = autoReturnRef.current
            autoReturnRef.current = null
            setDeck({ profileIndex: prevIdx, page: 0 })
          }
          break
        } catch {}
      }
    }
    const stopFgPoll = startVisibilityAwarePoll(checkFg, 1500, { immediate: false })
    return () => {
      cancelled = true
      stopFgPoll()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config.profiles, editing, profileIndex])

  const launchOnHost = async (
    endpoint:
      | '/api/launch'
      | '/api/open-url'
      | '/api/hotkey'
      | '/api/type'
      | '/api/script'
      | '/api/power'
      | '/api/audio-outputs/switch'
      | '/api/sound'
      | '/api/obs'
      | '/api/mixer/set',
    body: Record<string, unknown>,
  ) => {
    for (const base of getApiCandidates()) {
      try {
        const res = await fetch(`${base}${endpoint}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(4000),
        })
        if (res.ok) return true
      } catch {}
    }
    return false
  }

  const runSingleAction = async (action: string, payload?: string) => {
    switch (action) {
      case 'launch_app':
        if (payload) await launchOnHost('/api/launch', { target: payload })
        break
      case 'open_url':
        if (payload) {
          const ok = await launchOnHost('/api/open-url', { url: payload })
          if (!ok) window.open(payload, '_blank', 'noopener,noreferrer')
        }
        break
      case 'hotkey':
        if (payload) await launchOnHost('/api/hotkey', { keys: payload })
        break
      case 'type_text':
        if (payload) await launchOnHost('/api/type', { text: payload })
        break
      case 'run_script':
        if (payload) await launchOnHost('/api/script', { script: payload })
        break
      case 'power': {
        const mode = (payload || 'lock').toLowerCase()
        if (mode === 'shutdown' && typeof window !== 'undefined' && !window.confirm('Shut down this PC?')) return
        await launchOnHost('/api/power', { action: mode })
        break
      }
      case 'delay': {
        const ms = Math.min(30000, Math.max(0, Number(payload || 250) || 250))
        await new Promise((r) => setTimeout(r, ms))
        break
      }
      case 'audio_output':
        await launchOnHost('/api/audio-outputs/switch', { targetId: payload || 'next' })
        break
      case 'play_sound':
        if (payload) await launchOnHost('/api/sound', { action: 'play', path: payload })
        break
      case 'stop_sound':
        await launchOnHost('/api/sound', { action: 'stop' })
        break
      case 'obs_mute':
        await launchOnHost('/api/obs', { action: 'mute', value: payload || 'Mic/Aux' })
        break
      case 'obs_replay':
        await launchOnHost('/api/obs', { action: 'replay' })
        break
    }
  }

  const pressSlot = (slot: Extract<DeckSlot, { kind: 'action' }>) => {
    const nextSeq = (ds?.lastClick?.seq ?? lastClickSeqRef.current) + 1
    lastClickSeqRef.current = nextSeq
    setFlash(slot.id)
    setTimeout(() => setFlash((f) => (f === slot.id ? null : f)), 500)
    const clickPatch: Partial<DeckSyncState> = { lastClick: { slotId: slot.id, seq: nextSeq } }

    if (slot.alternateSteps?.length) {
      const isAlt = Boolean(customActive[slot.id])
      setDeck({ customActive: { ...customActive, [slot.id]: !isAlt }, ...clickPatch })
      const seq = isAlt ? slot.alternateSteps : slot.steps?.length ? slot.steps : [{ action: slot.action, payload: slot.payload }]
      void (async () => {
        for (const st of seq) await runSingleAction(st.action, st.payload)
      })()
      return
    }

    switch (slot.action) {
      case 'live': {
        const prev = device.live
        device.set({ live: !prev, deckState: { ...ds, profileIndex, page, brightness, activeGame, pcMuted, discordMuted, customActive, ...clickPatch } })
        void launchOnHost('/api/obs', { action: 'stream' }).then((ok) => {
          if (!ok) device.set({ live: prev })
        })
        break
      }
      case 'record': {
        const prev = device.recording
        device.set({ recording: !prev, deckState: { ...ds, profileIndex, page, brightness, activeGame, pcMuted, discordMuted, customActive, ...clickPatch } })
        void launchOnHost('/api/obs', { action: 'record' }).then((ok) => {
          if (!ok) device.set({ recording: prev })
        })
        break
      }
      case 'obs_scene':
        if (slot.payload) {
          const prev = device.obsScene
          device.set({ obsScene: slot.payload, deckState: { ...ds, profileIndex, page, brightness, activeGame, pcMuted, discordMuted, customActive, ...clickPatch } })
          void launchOnHost('/api/obs', { action: 'scene', value: slot.payload }).then((ok) => {
            if (!ok) device.set({ obsScene: prev })
          })
        } else setDeck(clickPatch)
        break
      case 'obs_mute':
      case 'obs_replay':
      case 'audio_output':
      case 'play_sound':
      case 'stop_sound':
        setDeck(clickPatch)
        void runSingleAction(slot.action, slot.payload)
        break
      case 'open_folder': {
        if (activeProfile) {
          const target = (slot.payload || '').trim()
          const byName = activeProfile.pages.findIndex((p) => p.name.toLowerCase() === target.toLowerCase())
          const byNum = Number(target)
          const idx = byName >= 0 ? byName : Number.isFinite(byNum) && byNum >= 1 ? Math.min(activeProfile.pages.length - 1, byNum - 1) : -1
          if (idx >= 0) {
            folderHistoryRef.current.push(safePageIndex)
            setDeck({ page: idx, ...clickPatch })
            break
          }
        }
        setDeck(clickPatch)
        break
      }
      case 'back': {
        const prevPage = folderHistoryRef.current.pop() ?? 0
        setDeck({ page: prevPage, ...clickPatch })
        break
      }
      case 'next_page': {
        const len = activeProfile?.pages.length ?? 1
        setDeck({ page: (safePageIndex + 1) % len, ...clickPatch })
        break
      }
      case 'prev_page': {
        const len = activeProfile?.pages.length ?? 1
        setDeck({ page: (safePageIndex - 1 + len) % len, ...clickPatch })
        break
      }
      case 'goto_profile': {
        const target = (slot.payload || '').trim().toLowerCase()
        const idx = config.profiles.findIndex((p) => p.name.toLowerCase() === target)
        if (idx >= 0) setDeck({ profileIndex: idx + 1, page: 0, ...clickPatch })
        else setDeck(clickPatch)
        break
      }
      case 'music_toggle':
        music.toggle()
        setDeck(clickPatch)
        break
      case 'music_prev':
        music.prev()
        setDeck(clickPatch)
        break
      case 'music_next':
        music.next()
        setDeck(clickPatch)
        break
      case 'mic_toggle': {
        const nextMicMuted = !device.micMuted
        device.set({ micMuted: nextMicMuted, deckState: { ...ds, profileIndex, page, brightness, activeGame, pcMuted, discordMuted, customActive, ...clickPatch } })
        void launchOnHost('/api/mixer/set', { target: 'mic', muted: nextMicMuted })
        break
      }
      case 'pc_mute': {
        const nextPcMuted = !pcMuted
        setDeck({ pcMuted: nextPcMuted, ...clickPatch })
        void launchOnHost('/api/mixer/set', { target: 'master', muted: nextPcMuted })
        break
      }
      case 'discord_mute':
        setDeck({ discordMuted: !discordMuted, ...clickPatch })
        void launchOnHost('/api/mixer/set', { target: 'discord', muted: !discordMuted })
        break
      case 'night_light':
        device.set({ nightLight: !device.nightLight, deckState: { ...ds, profileIndex, page, brightness, activeGame, pcMuted, discordMuted, customActive, ...clickPatch } })
        break
      case 'game_mode':
        device.set({ gameMode: !device.gameMode, deckState: { ...ds, profileIndex, page, brightness, activeGame, pcMuted, discordMuted, customActive, ...clickPatch } })
        break
      case 'display_mode':
        device.toggleDisplayMode()
        break
      case 'launch_app':
      case 'open_url':
      case 'hotkey':
      case 'type_text':
      case 'run_script':
      case 'power':
        setDeck(clickPatch)
        void runSingleAction(slot.action, slot.payload)
        break
      case 'macro':
        setDeck(clickPatch)
        if (slot.steps?.length) {
          void (async () => {
            for (const st of slot.steps!) {
              await runSingleAction(st.action, st.payload)
            }
          })()
        }
        break
      case 'custom':
        setDeck({ customActive: { ...customActive, [slot.id]: !customActive[slot.id] }, ...clickPatch })
        break
    }
  }

  const slotView = (slot: Extract<DeckSlot, { kind: 'action' }>) => {
    let label = slot.label
    let Icon = DECK_ICONS[slot.iconName] || Sparkles
    let active = false

    switch (slot.action) {
      case 'live':
        active = device.live
        break
      case 'record':
        active = device.recording
        break
      case 'obs_scene':
        active = Boolean(slot.payload && device.obsScene === slot.payload)
        break
      case 'music_toggle':
        Icon = music.playing ? Pause : Play
        if (slot.label === 'Play' || slot.label === 'Pause') label = music.playing ? 'Pause' : 'Play'
        active = music.playing
        break
      case 'mic_toggle':
        active = device.micMuted
        Icon = device.micMuted ? MicOff : Mic
        break
      case 'pc_mute':
        active = pcMuted
        Icon = pcMuted ? VolumeX : Volume2
        break
      case 'discord_mute':
        active = discordMuted
        break
      case 'night_light':
        active = device.nightLight
        break
      case 'game_mode':
        active = device.gameMode
        break
      case 'display_mode':
        active = device.displayMode
        break
      case 'custom':
        active = Boolean(customActive[slot.id])
        break
    }

    return { label, Icon, active }
  }

  const addPage = () => {
    if (!activeProfile) return
    const nextConfig: DeckConfig = {
      ...config,
      profiles: config.profiles.map((prof) =>
        prof.id !== activeProfile.id
          ? prof
          : {
              ...prof,
              pages: [
                ...prof.pages,
                {
                  id: makeSlotId('page'),
                  name: `Page ${prof.pages.length + 1}`,
                  slots: Array.from({ length: GRID_SLOTS }, () => null),
                },
              ],
            },
      ),
    }
    setLocalConfig(nextConfig)
    saveDeckConfig(nextConfig)
    setDeck({ config: nextConfig, page: activeProfile.pages.length })
  }

  const deleteCurrentPage = () => {
    if (!activeProfile || activeProfile.pages.length <= 1) return
    const nextConfig: DeckConfig = {
      ...config,
      profiles: config.profiles.map((prof) =>
        prof.id !== activeProfile.id
          ? prof
          : { ...prof, pages: prof.pages.filter((_, idx) => idx !== safePageIndex) },
      ),
    }
    setLocalConfig(nextConfig)
    saveDeckConfig(nextConfig)
    setDeck({ config: nextConfig, page: Math.max(0, page - 1) })
  }

  const createProfile = () => {
    const name = newProfileName.trim()
    if (!name) return
    const newId = makeSlotId('prof')
    const nextConfig: DeckConfig = {
      ...config,
      profiles: [
        ...config.profiles,
        {
          id: newId,
          name,
          pages: [
            {
              id: makeSlotId('page'),
              name: 'Page 1',
              slots: Array.from({ length: GRID_SLOTS }, () => null),
            },
          ],
        },
      ],
    }
    setLocalConfig(nextConfig)
    saveDeckConfig(nextConfig)
    setDeck({ config: nextConfig, profileIndex: 1 + config.profiles.length, page: 0 })
    setNewProfileName('')
    setAddingProfile(false)
  }

  const deleteCurrentProfile = () => {
    if (!activeProfile || config.profiles.length <= 1) return
    const nextConfig: DeckConfig = {
      ...config,
      profiles: config.profiles.filter((p) => p.id !== activeProfile.id),
    }
    setLocalConfig(nextConfig)
    saveDeckConfig(nextConfig)
    setDeck({ config: nextConfig, profileIndex: 1, page: 0 })
  }

  const resetAllProfiles = () => {
    const fresh = createDefaultDeckConfig()
    setLocalConfig(fresh)
    saveDeckConfig(fresh)
    setDeck({ config: fresh, page: 0 })
  }

  const openAddFirstEmpty = () => {
    if (!activePage) return
    const emptyIdx = activePage.slots.findIndex((s) => s === null)
    setModalSlotIndex(emptyIdx >= 0 ? emptyIdx : 0)
  }

  const startDrag = (e: React.PointerEvent, index: number, slot: DeckSlot) => {
    if (!editing) return
    e.preventDefault()
    const next: DragState = {
      fromIndex: index,
      startX: e.clientX,
      startY: e.clientY,
      curX: e.clientX,
      curY: e.clientY,
      dragging: false,
      overIndex: null,
      slot,
    }
    dragRef.current = next
    setDragState(next)
  }

  return (
    <Widget className="flex flex-col px-[28px] pb-[28px] pt-[30px]">
      <WidgetHeader
        dot
        icon={<LayoutGrid />}
        label={isPico ? 'Stream Deck · Live' : 'Stream Deck'}
        title={isPico ? pico?.profile?.name || 'PicoDeck' : activeProfile?.name || 'Main'}
        right={
          <div className="flex items-center gap-[10px]">
            {!isPico && activeProfile && (
              <div className="flex h-[52px] items-center gap-[4px] rounded-full bg-white/[0.05] px-[10px] text-[17px] font-semibold text-white/60">
                <button
                  type="button"
                  aria-label="Previous page"
                  onClick={() => setDeck({ page: Math.max(0, page - 1) })}
                  className="p-[6px]"
                >
                  <ChevronLeft className="size-[18px]" />
                </button>
                <span className="tabular-nums">
                  {safePageIndex + 1}/{activeProfile.pages.length}
                </span>
                <button
                  type="button"
                  aria-label="Next page"
                  onClick={() => setDeck({ page: Math.min(activeProfile.pages.length - 1, page + 1) })}
                  className="p-[6px]"
                >
                  <ChevronRight className="size-[18px]" />
                </button>
              </div>
            )}
            <RoundButton
              label="Switch profile"
              onClick={() => {
                setEditing(false)
                setModalSlotIndex(null)
                setDeck({ page: 0, profileIndex: (profileIndex + 1) % totalProfiles })
              }}
            >
              <Layers />
            </RoundButton>
            {!isPico && (
              <RoundButton
                label={editing ? 'Done editing' : 'Edit layout'}
                onClick={() => {
                  setEditing((e) => !e)
                  setModalSlotIndex(null)
                  setAddingProfile(false)
                }}
                className={editing ? '!bg-[#46d4bb] !text-[#071c18]' : undefined}
              >
                <Pencil />
              </RoundButton>
            )}
            <RoundButton
              label="Brightness"
              onClick={() => setDeck({ brightness: brightness === 1 ? 0.72 : brightness === 0.72 ? 0.45 : 1 })}
            >
              <Sun />
            </RoundButton>
          </div>
        }
      />

      {!isPico && editing && activeProfile && (
        <div className="mt-[14px] flex flex-wrap items-center gap-[8px] rounded-[16px] border border-[#46d4bb]/35 bg-[#0f2a27] px-[14px] py-[10px]">
          <span className="mr-[4px] text-[12px] font-semibold text-[#46d4bb]">
            Drag keys to move/swap · Tap any slot to edit or add
          </span>
          <button
            type="button"
            onClick={openAddFirstEmpty}
            className="flex items-center gap-[5px] rounded-[10px] bg-white/10 px-[11px] py-[6px] text-[12px] font-semibold text-white hover:bg-white/20"
          >
            <Plus className="size-[14px]" /> Add Key
          </button>
          <button
            type="button"
            onClick={addPage}
            className="flex items-center gap-[5px] rounded-[10px] bg-white/10 px-[11px] py-[6px] text-[12px] font-semibold text-white hover:bg-white/20"
          >
            <Plus className="size-[14px]" /> Page
          </button>
          {activeProfile.pages.length > 1 && (
            <button
              type="button"
              onClick={deleteCurrentPage}
              className="flex items-center gap-[5px] rounded-[10px] bg-[#f0504f]/20 px-[11px] py-[6px] text-[12px] font-semibold text-[#ff8787] hover:bg-[#f0504f]/30"
            >
              <Trash2 className="size-[13px]" /> Del Page
            </button>
          )}
          {addingProfile ? (
            <div className="flex items-center gap-[6px]">
              <input
                value={newProfileName}
                onChange={(e) => setNewProfileName(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && createProfile()}
                placeholder="Profile name"
                className="h-[30px] w-[120px] rounded-[8px] bg-black/45 px-[10px] text-[12px] text-white outline-none"
              />
              <button
                type="button"
                onClick={createProfile}
                className="rounded-[8px] bg-[#46d4bb] px-[10px] py-[5px] text-[12px] font-bold text-[#071c18]"
              >
                Save
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setAddingProfile(true)}
              className="flex items-center gap-[5px] rounded-[10px] bg-white/10 px-[11px] py-[6px] text-[12px] font-semibold text-white hover:bg-white/20"
            >
              <Plus className="size-[14px]" /> Profile
            </button>
          )}
          {config.profiles.length > 1 && (
            <button
              type="button"
              onClick={deleteCurrentProfile}
              className="flex items-center gap-[5px] rounded-[10px] bg-[#f0504f]/20 px-[11px] py-[6px] text-[12px] font-semibold text-[#ff8787] hover:bg-[#f0504f]/30"
            >
              <Trash2 className="size-[13px]" /> Del Profile
            </button>
          )}
          <button
            type="button"
            onClick={resetAllProfiles}
            title="Reset default Stream & Desk layouts"
            className="flex items-center gap-[5px] rounded-[10px] bg-white/10 px-[11px] py-[6px] text-[12px] font-semibold text-white/75 hover:bg-white/20"
          >
            <RotateCcw className="size-[13px]" /> Reset
          </button>
          <input
            value={activeProfile.linkedApp ?? ''}
            onChange={(e) => {
              const val = e.target.value
              updateConfig((prev) => ({
                ...prev,
                profiles: prev.profiles.map((prof) =>
                  prof.id === activeProfile.id ? { ...prof, linkedApp: val } : prof,
                ),
              }))
            }}
            placeholder="Auto-app (e.g. obs64)"
            title="Auto-switch to this profile when this Windows process is focused"
            className="h-[30px] w-[145px] rounded-[8px] border border-white/10 bg-black/40 px-[9px] text-[12px] text-white outline-none focus:border-[#46d4bb]"
          />
          <button
            type="button"
            onClick={() => {
              setEditing(false)
              setModalSlotIndex(null)
              setAddingProfile(false)
            }}
            className="ml-auto rounded-[10px] bg-[#46d4bb] px-[14px] py-[6px] text-[12px] font-bold text-[#071c18]"
          >
            Done
          </button>
        </div>
      )}

      {isPico ? (
        pico ? (
          <div className="@container mt-[18px] grid min-h-0 flex-1 grid-cols-4 grid-rows-3 gap-[10px] @max-[720px]:grid-cols-3 @max-[720px]:grid-rows-4 @max-[480px]:grid-cols-2 @max-[480px]:overflow-y-auto">
            {pico.keys.map((k) => {
              const gestures = k.gestures || []
              const primary = gestures[0]
              const primaryLabel = k.title || primary?.label || `Key ${k.number}`
              const activeFb = picoFeedback?.key === k.number ? picoFeedback : null
              const isPhysPressed = pressedKeys.includes(k.number)
              return (
                <button
                  key={k.number}
                  type="button"
                  onClick={() => triggerPicoFeedback(k.number, 'single')}
                  className={cn(
                    'relative flex min-w-0 cursor-pointer flex-col justify-between overflow-hidden rounded-[20px] border border-white/[0.06] bg-[#1a1b21] p-[14px] text-left transition-transform duration-150 select-none active:scale-[0.97]',
                    isPhysPressed && !activeFb && 'scale-[0.965] border-white/25 bg-[#24262f]',
                    activeFb && 'tc-pico-single',
                  )}
                >
                  <div className="flex items-center justify-between gap-[8px]">
                    <div className="flex size-[38px] shrink-0 items-center justify-center rounded-[11px] bg-white/90 p-[5px]">
                      {primary?.icon ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={`data:image/png;base64,${primary.icon}`}
                          alt={primaryLabel}
                          className="size-full object-contain"
                          draggable={false}
                        />
                      ) : (
                        <Sparkles className="size-[18px] text-[#2d344e]" />
                      )}
                    </div>
                    <span className="tc-mono shrink-0 text-[11px] font-semibold text-white/30">#{k.number}</span>
                  </div>
                  <span className="mt-[10px] truncate text-[15px] font-bold leading-tight text-white">{primaryLabel}</span>
                </button>
              )
            })}
          </div>
        ) : (
          <div className="mt-[22px] flex flex-1 items-center justify-center rounded-[24px] border border-dashed border-white/15 text-[18px] text-white/45">
            Waiting for PicoDeckStudio (`tablet-reference.json`)…
          </div>
        )
      ) : (
        <div className="@container mt-[18px] grid min-h-0 flex-1 grid-cols-6 grid-rows-3 gap-[10px] @max-[780px]:grid-cols-3 @max-[780px]:grid-rows-6">
          {(activePage?.slots || []).map((slot, idx) => {
            const isDraggingThis = Boolean(dragState?.dragging && dragState.fromIndex === idx)
            const isDropTarget = Boolean(
              dragState?.dragging && dragState.overIndex === idx && dragState.fromIndex !== idx,
            )

            if (!slot) {
              return (
                <div
                  key={`empty-${idx}`}
                  ref={(el) => {
                    slotRefs.current[idx] = el
                  }}
                  className={cn(
                    'rounded-[22px] transition-[transform,opacity,border-color,background-color]',
                    editing
                      ? 'flex cursor-pointer flex-col items-center justify-center gap-[6px] border border-dashed border-white/15 bg-white/[0.02] text-white/35 hover:border-[#46d4bb]/60 hover:text-[#46d4bb]'
                      : 'pointer-events-none opacity-0',
                    isDropTarget && '!border-solid !border-[#46d4bb] !bg-[#46d4bb]/15 !text-[#46d4bb]',
                  )}
                  onClick={() => editing && setModalSlotIndex(idx)}
                >
                  {editing && (
                    <>
                      <Plus className="size-[22px]" />
                      <span className="text-[12px] font-semibold">Add</span>
                    </>
                  )}
                </div>
              )
            }

            if (slot.kind === 'game') {
              return (
                <div
                  key={slot.id}
                  ref={(el) => {
                    slotRefs.current[idx] = el
                  }}
                  onPointerDown={(e) => editing && startDrag(e, idx, slot)}
                  className={cn(
                    'relative h-full w-full overflow-hidden rounded-[22px] transition-[transform,opacity,box-shadow]',
                    editing && 'touch-none cursor-grab select-none',
                    isDraggingThis && 'scale-95 opacity-30',
                    isDropTarget && 'ring-2 ring-[#46d4bb] ring-offset-2 ring-offset-[#14151a]',
                  )}
                >
                  <Pressable
                    label={`Launch ${slot.label}`}
                    onPress={() => {
                      if (editing) return
                      const nextActive = activeGame === slot.id ? null : slot.id
                      setDeck({ activeGame: nextActive })
                      const launchUri = slot.launchUri || GAME_PRESETS.find((g) => g.id === slot.id)?.launchUri
                      if (nextActive && launchUri) {
                        void launchOnHost('/api/launch', { target: launchUri })
                      }
                    }}
                    className={cn(
                      'size-full rounded-[22px] bg-[#1a1b21]',
                      activeGame === slot.id && !editing && 'shadow-[0_0_0_3px_#fff]',
                    )}
                    style={{ opacity: brightness }}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={slot.src} alt={slot.label} className="size-full object-cover" draggable={false} />
                  </Pressable>
                  {editing && (
                    <span className="pointer-events-none absolute right-[8px] top-[8px] flex size-[26px] items-center justify-center rounded-full bg-black/65 text-white/80">
                      <GripVertical className="size-[14px]" />
                    </span>
                  )}
                </div>
              )
            }

            const { label, Icon, active } = slotView(slot)
            return (
              <div
                key={slot.id}
                ref={(el) => {
                  slotRefs.current[idx] = el
                }}
                onPointerDown={(e) => editing && startDrag(e, idx, slot)}
                className={cn(
                  'relative h-full w-full rounded-[22px] transition-[transform,opacity,box-shadow]',
                  editing && 'touch-none cursor-grab select-none',
                  isDraggingThis && 'scale-95 opacity-30',
                  isDropTarget && 'ring-2 ring-[#46d4bb] ring-offset-2 ring-offset-[#14151a]',
                )}
              >
                <Pressable
                  onPress={() => {
                    if (editing) return
                    pressSlot(slot)
                  }}
                  label={label}
                  className="flex size-full flex-col justify-between rounded-[20px] p-[14px] @max-[900px]:p-[11px]"
                  style={{
                    opacity: brightness,
                    background: `color-mix(in srgb, ${slot.color} ${active ? 28 : 11}%, #1a1b21)`,
                    boxShadow: active ? `inset 0 0 0 2px ${slot.color}` : undefined,
                  }}
                >
                  <span
                    className="flex size-[46px] shrink-0 items-center justify-center rounded-[14px] @max-[900px]:size-[36px] @max-[900px]:rounded-[11px] [&_svg]:size-[22px] @max-[900px]:[&_svg]:size-[18px]"
                    style={{
                      color: slot.color,
                      background: `color-mix(in srgb, ${slot.color} 20%, #101116)`,
                      animation: flash === slot.id ? 'tc-pulse 0.5s' : undefined,
                    }}
                  >
                    <Icon />
                  </span>
                  <span className="truncate text-[18px] font-bold leading-[1.1] tracking-[-0.01em] @max-[1100px]:text-[15px] @max-[780px]:text-[13px]">{label}</span>
                </Pressable>
                {editing && (
                  <span className="pointer-events-none absolute right-[10px] top-[10px] flex size-[26px] items-center justify-center rounded-full bg-black/45 text-white/75">
                    <GripVertical className="size-[14px]" />
                  </span>
                )}
              </div>
            )
          })}
        </div>
      )}

      {dragState?.dragging && (
        <div
          className="pointer-events-none fixed z-50 flex h-[110px] w-[140px] -translate-x-1/2 -translate-y-1/2 flex-col justify-between overflow-hidden rounded-[20px] border-2 border-[#46d4bb] bg-[#1a1b21] p-[14px] shadow-2xl"
          style={{ left: dragState.curX, top: dragState.curY }}
        >
          {dragState.slot.kind === 'game' ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={dragState.slot.src} alt={dragState.slot.label} className="size-full rounded-[12px] object-cover" />
          ) : (
            <>
              <span
                className="flex size-[40px] items-center justify-center rounded-[12px]"
                style={{
                  color: dragState.slot.color,
                  background: `color-mix(in srgb, ${dragState.slot.color} 20%, #101116)`,
                }}
              >
                {(() => {
                  const Ic = DECK_ICONS[dragState.slot.iconName] || Sparkles
                  return <Ic className="size-[20px]" />
                })()}
              </span>
              <span className="truncate text-[16px] font-bold text-white">{dragState.slot.label}</span>
            </>
          )}
        </div>
      )}

      {modalSlotIndex !== null && activePage && (
        <DeckSlotModal
          slotIndex={modalSlotIndex}
          initialSlot={activePage.slots[modalSlotIndex] ?? null}
          onClose={() => setModalSlotIndex(null)}
          onSave={(saved) => {
            updateCurrentPageSlots((slots) => {
              slots[modalSlotIndex] = saved
              return slots
            })
            setModalSlotIndex(null)
          }}
          onDelete={() => {
            updateCurrentPageSlots((slots) => {
              slots[modalSlotIndex] = null
              return slots
            })
            setModalSlotIndex(null)
          }}
          onDuplicate={() => {
            const src = activePage.slots[modalSlotIndex]
            if (!src) return
            updateCurrentPageSlots((slots) => {
              const emptyIdx = slots.findIndex((s) => s === null)
              if (emptyIdx >= 0) {
                slots[emptyIdx] = { ...src, id: makeSlotId(src.kind) }
              }
              return slots
            })
            setModalSlotIndex(null)
          }}
        />
      )}
    </Widget>
  )
}
