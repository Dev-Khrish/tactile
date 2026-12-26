'use client'

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { create } from 'zustand'
import { useShallow } from 'zustand/react/shallow'
import { getApiCandidates, getPairingToken, installApiAuthInterceptor, setPairingToken, setStreamToken, clearAuthTokens, startVisibilityAwarePoll, withAuthToken } from '@/lib/api'
import { LiveServicesProvider } from './live-services'

export type WidgetId =
  | 'obs'
  | 'chat'
  | 'mixer'
  | 'soundboard'
  | 'spotify'
  | 'todo'
  | 'agents'
  | 'clock'
  | 'calendar'
  | 'countdown'
  | 'crypto'
  | 'decision'
  | 'clips'
  | 'airquality'
  | 'clipboard'
  | 'endtask'
  | 'focus'
  | 'hackernews'
  | 'sysmon'
  | 'weather'
  | 'gitpulse'
  | 'scratchpad'

export const LAYOUTS = [
  { id: 'full', cols: [1] },
  { id: 'halves', cols: [1, 1] },
  { id: 'two-one', cols: [2, 1] },
  { id: 'one-two', cols: [1, 2] },
  { id: 'thirds', cols: [1, 1, 1] },
  { id: 'two-small-one-big', cols: [1, 1, 2] },
  { id: 'one-big-two-small', cols: [2, 1, 1] },
  { id: 'quarters', cols: [1, 2, 1] },
  { id: 'quad', cols: [1, 1, 1, 1] },
  { id: 'left-stack', cols: [2, 1, 1] },
  { id: 'right-stack', cols: [1, 1, 2] },
  { id: 'top-bottom', cols: [2, 1, 1] },
] as const

export type LayoutId = (typeof LAYOUTS)[number]['id']

export const BENTO_LAYOUTS = new Set<LayoutId>(['quad', 'left-stack', 'right-stack', 'top-bottom'])

export type DashboardPage = {
  id: string
  name: string
  layout: LayoutId
  columnWeights: number[]
  slots: (WidgetId | null)[]
}

export const PAGE_TEMPLATES: { id: string; name: string; layout: LayoutId; slots: (WidgetId | null)[] }[] = [
  { id: 'stream', name: 'Streaming', layout: 'left-stack', slots: ['obs', 'spotify', 'chat', null, null] },
  { id: 'media', name: 'Media & Audio', layout: 'two-one', slots: ['spotify', 'mixer', null, null, null] },
  { id: 'work', name: 'Productivity', layout: 'left-stack', slots: ['todo', 'calendar', 'countdown', null, null] },
  { id: 'system', name: 'System Monitor', layout: 'thirds', slots: ['endtask', 'clipboard', 'mixer', null, null] },
  { id: 'info', name: 'News & Markets', layout: 'quad', slots: ['hackernews', 'crypto', 'clock', 'decision', null] },
]

export const DEFAULT_PAGES: DashboardPage[] = [
  { id: 'main', name: 'Main', layout: 'full', columnWeights: [1], slots: ['obs', 'chat', 'mixer', 'spotify', 'todo'] },
  { id: 'studio', name: 'Studio', layout: 'left-stack', columnWeights: [2, 1, 1], slots: ['spotify', 'mixer', 'obs', null, null] },
  { id: 'focus', name: 'Focus & Info', layout: 'quad', columnWeights: [1, 1, 1, 1], slots: ['todo', 'calendar', 'hackernews', 'crypto', null] },
]

export function slotLabel(layoutId: LayoutId, index: number) {
  const layout = LAYOUTS.find((l) => l.id === layoutId)!
  const total = layout.cols.reduce((a, b) => a + b, 0)
  const frac = layout.cols[index] / total
  if (frac === 1) return 'Full'
  if (frac === 0.5) return 'Half'
  if (frac === 0.25) return 'Quarter'
  if (Math.abs(frac - 2 / 3) < 0.01) return 'Two-thirds'
  return 'Third'
}

const DEFAULT_SLOTS: (WidgetId | null)[] = ['obs', 'chat', 'mixer', 'spotify', 'todo']

type Wallpaper = 'aurora' | 'earth'

export type ThemePackId = 'tactile' | 'neondusk' | 'frostline' | 'phosphor' | 'inkwell'

export type CryptoCurrency = 'usd' | 'inr' | 'eur' | 'gbp'

export type CountdownState = {
  title: string
  mode: 'duration' | 'date'
  durationSec: number
  left: number
  running: boolean
  endAt: number | null
  targetDateStr: string
  muted: boolean
}

export type CalendarEvent = {
  id: string
  title: string
  time: string
  date: string
  color: string
}

export type DeckSyncState = {
  profileIndex: number
  page: number
  brightness: number
  activeGame: string | null
  pcMuted: boolean
  discordMuted: boolean
  customActive: Record<string, boolean>
  lastClick?: { slotId: string; seq: number }
  picoClick?: { key: number; kind: 'single' | 'double' | 'hold'; seq: number }
  config?: unknown
}

export type CalendarViewState = {
  viewYear: number
  viewMonth: number
  selectedDate: string
}

export type NewsViewState = {
  category: string
  selectedId: string | null
}

export type ScratchpadNote = {
  id: string
  text: string
  color: string
  updatedAt: number
}

export type DecisionSyncState = {
  title: string
  options: string[]
  pick: number | null
  seq: number
}

export type DeviceState = {
  layout: LayoutId
  columnWeights: number[]
  slots: (WidgetId | null)[]
  activeSlot: number
  homeScreen: boolean
  controlCentre: boolean
  controlCentreSection: 'widgets' | 'settings'
  displayMode: boolean
  wallpaper: Wallpaper
  themePack?: ThemePackId
  masterVolume: number
  obsScene: string
  micMuted: boolean
  live: boolean
  recording: boolean
  nightLight: boolean
  bluetooth: boolean
  wifi: boolean
  headset: boolean
  gameMode: boolean
  location: string
  timezone: string
  timeFormat: '12h' | '24h'
  lyricsVisible: boolean
  cryptoCurrency: CryptoCurrency
  cryptoCoins: string[]
  countdown?: CountdownState
  calendarEvents?: CalendarEvent[]
  calendarView?: CalendarViewState
  newsState?: NewsViewState
  todoNav?: string
  deckState?: DeckSyncState
  decisionState?: DecisionSyncState
  pages?: DashboardPage[]
  activePageIndex?: number
  twitchChannel: string
  obsPort?: number
  cacheClipsInTab?: boolean
  gitRepoPath?: string
  scratchpadNotes?: ScratchpadNote[]
  scratchpadActiveId?: string
}

export type DeviceApi = DeviceState & {
  set: (patch: Partial<DeviceState>) => void
  setLayout: (id: LayoutId) => void
  placeWidget: (id: WidgetId) => void
  removeSlot: (index: number) => void
  switchPage: (index: number) => void
  addPage: () => void
  removePage: (index: number) => void
  renamePage: (index: number, name: string) => void
  applyTemplate: (templateId: string) => void
  openControlCentre: () => void
  closeControlCentre: () => void
  toggleDisplayMode: () => void
}

const INITIAL_DEVICE_STATE: DeviceState = {
  layout: 'full',
  columnWeights: [...LAYOUTS[0].cols],
  slots: DEFAULT_SLOTS,
  activeSlot: 0,
  homeScreen: true,
  controlCentre: false,
  controlCentreSection: 'widgets',
  displayMode: false,
  wallpaper: 'aurora',
  themePack: 'tactile',
  masterVolume: 72,
  obsScene: 'Just Chatting',
  micMuted: false,
  live: true,
  recording: false,
  nightLight: false,
  bluetooth: true,
  wifi: true,
  headset: true,
  gameMode: false,
  location: 'auto',
  timezone: 'auto',
  timeFormat: '24h',
  lyricsVisible: true,
  cryptoCurrency: 'usd',
  cryptoCoins: ['bitcoin', 'ethereum', 'solana', 'ripple', 'dogecoin'],
  countdown: {
    title: 'Countdown',
    mode: 'duration',
    durationSec: 300,
    left: 300,
    running: false,
    endAt: null,
    targetDateStr: '',
    muted: false,
  },
  calendarEvents: [],
  pages: DEFAULT_PAGES,
  activePageIndex: 0,
  twitchChannel: '',
  obsPort: 4455,
  cacheClipsInTab: true,
}

const LOCAL_ONLY_KEYS = new Set<string>(['controlCentre', 'controlCentreSection'])
const STORAGE_KEY = 'tactile-state-v1'
const PROFILE_ID = 'default'

function pickSyncedState(s: DeviceState) {
  const rec = s as DeviceState & { twitchToken?: string; obsPassword?: string }
  const { controlCentre: _cc, controlCentreSection: _ccs, twitchToken: _tt, obsPassword: _op, ...synced } = rec
  return synced
}

function syncCurrentIntoPages(next: DeviceState): DeviceState {
  const pages = next.pages && next.pages.length > 0 ? [...next.pages] : [...DEFAULT_PAGES]
  const idx = Math.min(pages.length - 1, Math.max(0, next.activePageIndex ?? 0))
  pages[idx] = {
    ...pages[idx],
    layout: next.layout,
    columnWeights: next.columnWeights,
    slots: next.slots,
  }
  return { ...next, pages, activePageIndex: idx }
}

// Runtime refs shared between store actions and DeviceProvider sync loop
let pushStateHandler: (nextState: DeviceState) => void = () => {}
let onLocalAudioWrite: () => void = () => {}

export const useDeviceStore = create<DeviceApi>(() => ({
  ...INITIAL_DEVICE_STATE,
  set: (patch) => {
    if ('masterVolume' in patch || 'micMuted' in patch) {
      onLocalAudioWrite()
    }
    const prev = useDeviceStore.getState()
    let localChanged = false
    let syncedChanged = false
    for (const key of Object.keys(patch) as (keyof DeviceState)[]) {
      const val = patch[key]
      if (!Object.is(prev[key], val)) {
        localChanged = true
        if (!LOCAL_ONLY_KEYS.has(key)) syncedChanged = true
      }
    }
    if (!localChanged) return

    let next: DeviceApi = { ...prev, ...patch }
    if ('columnWeights' in patch || 'slots' in patch || 'layout' in patch) {
      next = { ...next, ...syncCurrentIntoPages(next) }
      syncedChanged = true
    }
    useDeviceStore.setState(next)
    if (syncedChanged) {
      pushStateHandler(next)
    }
  },
  setLayout: (id) => {
    const prev = useDeviceStore.getState()
    const count = LAYOUTS.find((l) => l.id === id)!.cols.length
    const next: DeviceApi = {
      ...prev,
      ...syncCurrentIntoPages({
        ...prev,
        homeScreen: false,
        displayMode: false,
        layout: id,
        columnWeights: [...LAYOUTS.find((l) => l.id === id)!.cols],
        activeSlot: Math.min(prev.activeSlot, count - 1),
      }),
    }
    useDeviceStore.setState(next)
    pushStateHandler(next)
  },
  placeWidget: (id) => {
    const prev = useDeviceStore.getState()
    const slots = [...prev.slots]
    const existing = slots.indexOf(id)
    const target = prev.activeSlot
    if (existing !== -1 && existing !== target) {
      slots[existing] = slots[target] ?? null
    }
    slots[target] = id
    const count = LAYOUTS.find((l) => l.id === prev.layout)!.cols.length
    const calRemoved = prev.slots.includes('calendar') && !slots.includes('calendar')
    const next: DeviceApi = {
      ...prev,
      ...syncCurrentIntoPages({
        ...prev,
        homeScreen: false,
        displayMode: false,
        slots,
        activeSlot: Math.min(target + 1, count - 1),
        ...(calRemoved ? { calendarView: undefined } : {}),
      }),
    }
    useDeviceStore.setState(next)
    pushStateHandler(next)
  },
  removeSlot: (index) => {
    const prev = useDeviceStore.getState()
    const slots = [...prev.slots]
    slots[index] = null
    const calRemoved = prev.slots.includes('calendar') && !slots.includes('calendar')
    const next: DeviceApi = {
      ...prev,
      ...syncCurrentIntoPages({
        ...prev,
        homeScreen: false,
        displayMode: false,
        slots,
        ...(calRemoved ? { calendarView: undefined } : {}),
      }),
    }
    useDeviceStore.setState(next)
    pushStateHandler(next)
  },
  switchPage: (index) => {
    const prev = useDeviceStore.getState()
    const pages = prev.pages && prev.pages.length > 0 ? prev.pages : DEFAULT_PAGES
    const idx = Math.min(pages.length - 1, Math.max(0, index))
    const pg = pages[idx]
    const next: DeviceApi = {
      ...prev,
      pages,
      activePageIndex: idx,
      layout: pg.layout,
      columnWeights: [...pg.columnWeights],
      slots: [...pg.slots],
      activeSlot: 0,
      homeScreen: false,
      displayMode: false,
    }
    useDeviceStore.setState(next)
    pushStateHandler(next)
  },
  addPage: () => {
    const prev = useDeviceStore.getState()
    const pages = prev.pages && prev.pages.length > 0 ? [...prev.pages] : [...DEFAULT_PAGES]
    const newPage: DashboardPage = {
      id: `page-${Date.now().toString(36)}`,
      name: `Page ${pages.length + 1}`,
      layout: 'halves',
      columnWeights: [1, 1],
      slots: [null, null, null, null, null],
    }
    const nextPages = [...pages, newPage]
    const next: DeviceApi = {
      ...prev,
      pages: nextPages,
      activePageIndex: nextPages.length - 1,
      layout: newPage.layout,
      columnWeights: [...newPage.columnWeights],
      slots: [...newPage.slots],
      activeSlot: 0,
      homeScreen: false,
      displayMode: false,
    }
    useDeviceStore.setState(next)
    pushStateHandler(next)
  },
  removePage: (index) => {
    const prev = useDeviceStore.getState()
    const pages = prev.pages && prev.pages.length > 0 ? prev.pages : DEFAULT_PAGES
    if (pages.length <= 1) return
    const nextPages = pages.filter((_, i) => i !== index)
    const idx = Math.min(nextPages.length - 1, Math.max(0, index > 0 ? index - 1 : 0))
    const pg = nextPages[idx]
    const next: DeviceApi = {
      ...prev,
      pages: nextPages,
      activePageIndex: idx,
      layout: pg.layout,
      columnWeights: [...pg.columnWeights],
      slots: [...pg.slots],
      activeSlot: 0,
    }
    useDeviceStore.setState(next)
    pushStateHandler(next)
  },
  renamePage: (index, name) => {
    const clean = name.trim().slice(0, 24)
    if (!clean) return
    const prev = useDeviceStore.getState()
    const pages = prev.pages && prev.pages.length > 0 ? [...prev.pages] : [...DEFAULT_PAGES]
    if (!pages[index] || pages[index].name === clean) return
    pages[index] = { ...pages[index], name: clean }
    const next: DeviceApi = { ...prev, pages }
    useDeviceStore.setState(next)
    pushStateHandler(next)
  },
  applyTemplate: (templateId) => {
    const tpl = PAGE_TEMPLATES.find((t) => t.id === templateId)
    if (!tpl) return
    const layoutDef = LAYOUTS.find((l) => l.id === tpl.layout)!
    const prev = useDeviceStore.getState()
    const next: DeviceApi = {
      ...prev,
      ...syncCurrentIntoPages({
        ...prev,
        homeScreen: false,
        displayMode: false,
        layout: tpl.layout,
        columnWeights: [...layoutDef.cols],
        slots: [...tpl.slots],
        activeSlot: 0,
      }),
    }
    useDeviceStore.setState(next)
    pushStateHandler(next)
  },
  openControlCentre: () => {
    if (!useDeviceStore.getState().controlCentre) {
      useDeviceStore.setState({ controlCentre: true })
    }
  },
  closeControlCentre: () => {
    if (useDeviceStore.getState().controlCentre) {
      useDeviceStore.setState({ controlCentre: false })
    }
  },
  toggleDisplayMode: () => {
    const prev = useDeviceStore.getState()
    const next: DeviceApi = {
      ...prev,
      displayMode: !prev.displayMode,
      controlCentre: false,
      wallpaper: prev.displayMode ? (prev.wallpaper === 'aurora' ? 'earth' : 'aurora') : prev.wallpaper,
    }
    useDeviceStore.setState(next)
    pushStateHandler(next)
  },
}))

export function useDevice(): DeviceApi {
  return useDeviceStore()
}

export function useDeviceSelector<T>(selector: (state: DeviceApi) => T): T {
  return useDeviceStore(selector)
}

export function useDeviceShallow<T>(selector: (state: DeviceApi) => T): T {
  return useDeviceStore(useShallow(selector))
}

export type SyncedLyric = {
  time: number
  text: string
}

export type Track = {
  title: string
  artist: string
  duration: number
  position: string
  coverUrl?: string
  lyrics: string[]
  syncedLyrics?: SyncedLyric[]
}

export const TRACKS: Track[] = [
  {
    title: 'Aurora',
    artist: 'TACTILE',
    duration: 204,
    position: '50% 40%',
    lyrics: [
      'screen on',
      'the room goes quiet',
      'one more song',
      'the chat can wait',
      'turn it up a little',
      'let the colours in',
      'stay a little longer',
      'the night is ours',
      'hold the light',
      'until the morning',
    ],
  },
  {
    title: 'Night Drive',
    artist: 'TACTILE',
    duration: 188,
    position: '50% 55%',
    lyrics: [
      'city in the rear view',
      'one hand on the wheel',
      'turn the bass up',
      "we don't stop tonight",
      'green lights all the way',
      'the radio hums low',
      'miles fall behind',
      'headlights on the rain',
      'take me home',
    ],
  },
]

export type MusicMetadataApi = {
  trackIndex: number
  track: Track | null
  playing: boolean
  shuffle: boolean
  repeat: boolean
  liveConnected: boolean
  toggle: () => void
  next: () => void
  prev: () => void
  seek: (seconds: number) => void
  setShuffle: (v: boolean) => void
  setRepeat: (v: boolean) => void
  selectTrack: (index: number) => void
}

export type MusicApi = MusicMetadataApi & {
  position: number
}

export type MixerSessionState = { key: string; name: string; volume: number; muted: boolean; peak: number }
export type SharedMixerState = {
  live: boolean
  outputName: string
  masterVolume: number
  masterMuted: boolean
  masterPeak: number
  hasMic: boolean
  micVolume: number
  micMuted: boolean
  micPeak: number
  sessions: MixerSessionState[]
}

const DEFAULT_MIXER: SharedMixerState = {
  live: false,
  outputName: 'Speakers',
  masterVolume: 72,
  masterMuted: false,
  masterPeak: 0,
  hasMic: true,
  micVolume: 86,
  micMuted: false,
  micPeak: 0,
  sessions: [],
}

let refreshMixerHandler: () => Promise<void> = async () => {}

export const useMixerStore = create<{ mixer: SharedMixerState; refreshMixer: () => Promise<void> }>(() => ({
  mixer: DEFAULT_MIXER,
  refreshMixer: () => refreshMixerHandler(),
}))

export function useMixer() {
  return useMixerStore()
}

export function useMixerSelector<T>(selector: (state: { mixer: SharedMixerState; refreshMixer: () => Promise<void> }) => T): T {
  return useMixerStore(selector)
}

export const usePlaybackPositionStore = create<{ position: number }>(() => ({
  position: 0,
}))

export function usePlaybackPosition(): number {
  return usePlaybackPositionStore((s) => s.position)
}

let sendMusicControl: (action: string, extra?: { position?: number; value?: boolean }) => Promise<boolean> = async () => false

export const useMusicStore = create<MusicMetadataApi>(() => ({
  trackIndex: 0,
  track: null,
  playing: false,
  shuffle: false,
  repeat: false,
  liveConnected: false,
  toggle: () => {
    const prev = useMusicStore.getState().playing
    const next = !prev
    useMusicStore.setState({ playing: next })
    void sendMusicControl('toggle').then((ok) => {
      if (!ok) useMusicStore.setState({ playing: prev })
    })
  },
  next: () => {
    void sendMusicControl('next')
  },
  prev: () => {
    void sendMusicControl('prev')
  },
  seek: (s) => {
    usePlaybackPositionStore.setState({ position: s })
    void sendMusicControl('seek', { position: s })
  },
  setShuffle: (v) => {
    useMusicStore.setState({ shuffle: v })
    void sendMusicControl('shuffle', { value: v })
  },
  setRepeat: (v) => {
    useMusicStore.setState({ repeat: v })
    void sendMusicControl('repeat', { value: v })
  },
  selectTrack: (index) => {
    useMusicStore.setState({ trackIndex: index })
  },
}))

export function useMusicSelector<T>(selector: (state: MusicMetadataApi) => T): T {
  return useMusicStore(selector)
}

export function useMusicShallow<T>(selector: (state: MusicMetadataApi) => T): T {
  return useMusicStore(useShallow(selector))
}

export function useMusic(): MusicApi {
  const meta = useMusicStore()
  const position = usePlaybackPositionStore((s) => s.position)
  return { ...meta, position }
}

export function DeviceProvider({ children }: { children: ReactNode }) {
  installApiAuthInterceptor()
  const [hydrated, setHydrated] = useState(false)
  const [authStatus, setAuthStatus] = useState<'checking' | 'paired' | 'unpaired'>('checking')
  const [pairDraft, setPairDraft] = useState('')
  const [pairError, setPairError] = useState('')
  const [pairBusy, setPairBusy] = useState(false)

  const remoteUpdatedAtRef = useRef(0)
  const lastLocalAudioAtRef = useRef(0)
  const syncBaseRef = useRef('')
  const pushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const pushState = useCallback((nextState: DeviceState) => {
    if (pushTimerRef.current) clearTimeout(pushTimerRef.current)
    pushTimerRef.current = setTimeout(() => {
      const synced = pickSyncedState(nextState)
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(synced))
      } catch {}
      const base = syncBaseRef.current || getApiCandidates()[0]
      void fetch(`${base}/api/state?profile=${PROFILE_ID}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ state: synced }),
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((record) => {
          if (record && typeof record.updatedAt === 'number') {
            remoteUpdatedAtRef.current = Math.max(remoteUpdatedAtRef.current, record.updatedAt)
          }
        })
        .catch(() => {})
    }, 120)
  }, [])

  useEffect(() => {
    pushStateHandler = pushState
    onLocalAudioWrite = () => {
      lastLocalAudioAtRef.current = Date.now()
    }
  }, [pushState])

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY)
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<DeviceState>
        useDeviceStore.setState({
          ...useDeviceStore.getState(),
          ...parsed,
          controlCentre: false,
        })
      }
    } catch {
      // ignore storage errors
    } finally {
      setHydrated(true)
    }
  }, [])

  // Cross-device profile + laptop hardware sync (SSE + poll + wake/online reconnect)
  useEffect(() => {
    let cancelled = false
    let es: EventSource | null = null
    let lastBuildId: string | null = null

    const applyRemote = (record: { version?: number; updatedAt?: number; state?: Partial<DeviceState> | null }) => {
      if (!record || typeof record.updatedAt !== 'number' || !record.state) return
      if (record.updatedAt <= remoteUpdatedAtRef.current) return
      remoteUpdatedAtRef.current = record.updatedAt
      const prev = useDeviceStore.getState()
      const merged: DeviceApi = {
        ...prev,
        ...record.state,
        controlCentre: prev.controlCentre,
        controlCentreSection: prev.controlCentreSection,
      }
      useDeviceStore.setState(merged)
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(pickSyncedState(merged)))
      } catch {}
    }

    const syncHardwareAudio = async (base: string) => {
      try {
        const mRes = await fetch(`${base}/api/mixer`, { cache: 'no-store', signal: AbortSignal.timeout(3500) })
        if (!mRes.ok) return
        const data = await mRes.json()
        if (cancelled) return
        if (!data?.live) {
          const prevMixer = useMixerStore.getState().mixer
          if (prevMixer.live) {
            useMixerStore.setState({ mixer: { ...prevMixer, live: false } })
          }
          return
        }
        useMixerStore.setState({
          mixer: {
            live: true,
            outputName: data.outputName ? String(data.outputName) : 'Speakers',
            masterVolume: typeof data.masterVolume === 'number' ? data.masterVolume : 72,
            masterMuted: Boolean(data.masterMuted),
            masterPeak: Number(data.masterPeak || 0),
            hasMic: Boolean(data.hasMic),
            micVolume: typeof data.micVolume === 'number' ? data.micVolume : 86,
            micMuted: Boolean(data.micMuted),
            micPeak: Number(data.micPeak || 0),
            sessions: Array.isArray(data.sessions) ? data.sessions : [],
          },
        })
        if (Date.now() - lastLocalAudioAtRef.current >= 1800) {
          const prev = useDeviceStore.getState()
          const nextVol = typeof data.masterVolume === 'number' ? data.masterVolume : prev.masterVolume
          const nextMic = typeof data.micMuted === 'boolean' ? data.micMuted : prev.micMuted
          if (nextVol !== prev.masterVolume || nextMic !== prev.micMuted) {
            useDeviceStore.setState({ masterVolume: nextVol, micMuted: nextMic })
          }
        }
      } catch {}
    }

    const checkVersion = async (base: string) => {
      try {
        const vRes = await fetch(`${base}/api/version`, { cache: 'no-store', signal: AbortSignal.timeout(2000) })
        if (vRes.ok) {
          const { buildId } = await vRes.json()
          if (buildId && lastBuildId && buildId !== lastBuildId) {
            window.location.replace(`${window.location.pathname}?v=${encodeURIComponent(buildId)}`)
          }
          if (buildId) lastBuildId = buildId
        }
      } catch {}
    }

    let sseOpen = false
    const syncStateFallback = async () => {
      if (!syncBaseRef.current) {
        await connect()
        return
      }
      if (sseOpen) return
      const base = syncBaseRef.current
      try {
        const res = await fetch(`${base}/api/state?profile=${PROFILE_ID}`, {
          cache: 'no-store',
          signal: AbortSignal.timeout(3000),
        })
        if (res.ok) applyRemote(await res.json())
      } catch {}
    }

    const openStream = (base: string) => {
      if (es) {
        es.close()
        es = null
      }
      sseOpen = false
      es = new EventSource(withAuthToken(`${base}/api/state/stream?profile=${PROFILE_ID}`))
      es.onopen = () => {
        sseOpen = true
        void checkVersion(base)
      }
      es.onmessage = (event) => {
        try {
          applyRemote(JSON.parse(event.data))
        } catch {}
      }
      es.onerror = () => {
        sseOpen = false
        es?.close()
        es = null
      }
    }

    const connect = async () => {
      for (const base of getApiCandidates()) {
        try {
          const res = await fetch(`${base}/api/state?profile=${PROFILE_ID}`, {
            cache: 'no-store',
            signal: AbortSignal.timeout(4000),
          })
          if (!res.ok) continue
          syncBaseRef.current = base
          const record = await res.json()
          if (cancelled) return
          if (record?.state) {
            applyRemote(record)
          } else {
            pushState(useDeviceStore.getState())
          }
          void checkVersion(base)
          openStream(base)
          void syncHardwareAudio(base)
          return
        } catch {}
      }
    }

    const pairToken = async (token: string): Promise<boolean> => {
      for (const base of getApiCandidates()) {
        try {
          const res = await fetch(`${base}/api/pair`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ token }),
            signal: AbortSignal.timeout(4000),
          })
          if (!res.ok) continue
          const data = await res.json()
          if (data?.ok) {
            syncBaseRef.current = base
            setPairingToken(token)
            if (data.streamToken) setStreamToken(String(data.streamToken))
            return true
          }
        } catch {}
      }
      return false
    }

    let stopFallbackPoll: (() => void) | null = null
    let stopMixerPoll: (() => void) | null = null

    const onUnauthorized = () => {
      clearAuthTokens()
      sseOpen = false
      es?.close()
      es = null
      if (!cancelled) setAuthStatus('unpaired')
    }
    window.addEventListener('tactile:unauthorized', onUnauthorized)

    const onWake = () => {
      if (cancelled || document.hidden) return
      const base = syncBaseRef.current
      if (base && (!es || es.readyState === EventSource.CLOSED)) {
        openStream(base)
      }
      if (base) {
        void checkVersion(base)
        void syncHardwareAudio(base)
      } else {
        void connect()
      }
      window.dispatchEvent(new Event('tactile:reconnect'))
    }

    const bootstrapAuth = async () => {
      let urlPair = ''
      try {
        const sp = new URLSearchParams(window.location.search)
        urlPair = sp.get('pair')?.trim() || ''
        if (urlPair) {
          sp.delete('pair')
          const nextQs = sp.toString()
          const nextUrl = `${window.location.pathname}${nextQs ? `?${nextQs}` : ''}${window.location.hash}`
          window.history.replaceState({}, '', nextUrl)
        }
      } catch {}

      const candidate = urlPair || getPairingToken()
      if (!candidate) {
        if (!cancelled) setAuthStatus('unpaired')
        return
      }
      const ok = await pairToken(candidate)
      if (cancelled) return
      if (ok) {
        setAuthStatus('paired')
        await connect()
        stopFallbackPoll = startVisibilityAwarePoll(syncStateFallback, 3000, { immediate: false })
        stopMixerPoll = startVisibilityAwarePoll(async () => {
          const base = syncBaseRef.current || getApiCandidates()[0]
          if (base !== undefined) await syncHardwareAudio(base)
        }, 1800, { immediate: false })
      } else {
        setAuthStatus('unpaired')
      }
    }

    void bootstrapAuth()

    window.addEventListener('online', onWake)
    window.addEventListener('focus', onWake)
    document.addEventListener('visibilitychange', onWake)

    return () => {
      cancelled = true
      stopFallbackPoll?.()
      stopMixerPoll?.()
      window.removeEventListener('tactile:unauthorized', onUnauthorized)
      window.removeEventListener('online', onWake)
      window.removeEventListener('focus', onWake)
      document.removeEventListener('visibilitychange', onWake)
      es?.close()
    }
  }, [pushState])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.altKey && e.key.toLowerCase() === 'd') {
        e.preventDefault()
        useDeviceStore.getState().toggleDisplayMode()
      } else if (e.key === 'Escape') {
        useDeviceStore.getState().closeControlCentre()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const submitPair = async (e: React.FormEvent) => {
    e.preventDefault()
    const clean = pairDraft.trim().toUpperCase()
    if (!clean) {
      setPairError('Enter the pairing token shown in the Windows launcher')
      return
    }
    setPairBusy(true)
    setPairError('')
    try {
      let matched = false
      for (const base of getApiCandidates()) {
        try {
          const res = await fetch(`${base}/api/pair`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ token: clean }),
            signal: AbortSignal.timeout(4000),
          })
          if (res.status === 401 || res.status === 403) {
            setPairError('Invalid pairing token')
            return
          }
          if (!res.ok) continue
          const data = await res.json()
          if (data?.ok) {
            setPairingToken(clean)
            if (data.streamToken) setStreamToken(String(data.streamToken))
            matched = true
            break
          }
        } catch {}
      }
      if (matched) {
        setPairDraft('')
        setAuthStatus('paired')
        window.location.reload()
      } else {
        setPairError('Could not reach TACTILE server')
      }
    } finally {
      setPairBusy(false)
    }
  }

  useEffect(() => {
    refreshMixerHandler = async () => {
      const base = syncBaseRef.current || getApiCandidates()[0] || ''
      try {
        const mRes = await fetch(`${base}/api/mixer`, { cache: 'no-store', signal: AbortSignal.timeout(3500) })
        if (!mRes.ok) return
        const data = await mRes.json()
        if (!data?.live) return
        useMixerStore.setState({
          mixer: {
            live: true,
            outputName: data.outputName ? String(data.outputName) : 'Speakers',
            masterVolume: typeof data.masterVolume === 'number' ? data.masterVolume : 72,
            masterMuted: Boolean(data.masterMuted),
            masterPeak: Number(data.masterPeak || 0),
            hasMic: Boolean(data.hasMic),
            micVolume: typeof data.micVolume === 'number' ? data.micVolume : 86,
            micMuted: Boolean(data.micMuted),
            micPeak: Number(data.micPeak || 0),
            sessions: Array.isArray(data.sessions) ? data.sessions : [],
          },
        })
      } catch {}
    }
  }, [])

  return (
    <>
      <LiveServicesProvider enabled={authStatus === 'paired'}>
        <MusicProvider>{hydrated ? children : null}</MusicProvider>
      </LiveServicesProvider>
      {authStatus === 'unpaired' && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center bg-[#06070a]/95 p-6 backdrop-blur-md">
          <form
            onSubmit={(e) => void submitPair(e)}
            className="w-full max-w-[380px] rounded-[20px] border border-white/15 bg-[#12141c] p-6 shadow-2xl"
          >
            <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#46d4bb]">Device Pairing</div>
            <h2 className="mt-1 text-[20px] font-bold text-white">Enter Pairing Token</h2>
            <p className="mt-1.5 text-[12px] text-white/55">
              Copy the token shown in the TACTILE Windows Launcher (or server/data/auth.json) to pair this device.
            </p>
            <input
              type="text"
              autoFocus
              value={pairDraft}
              onChange={(e) => setPairDraft(e.target.value)}
              placeholder="e.g. A3F9B2C1D4E0"
              className="tc-mono mt-4 h-[42px] w-full rounded-[12px] border border-white/15 bg-[#1a1d27] px-3 text-[14px] font-bold uppercase tracking-[0.08em] text-white outline-none focus:border-[#46d4bb]"
            />
            {pairError && <div className="mt-2 text-[12px] font-semibold text-[#ff7b7b]">{pairError}</div>}
            <button
              type="submit"
              disabled={pairBusy}
              className="mt-4 h-[42px] w-full rounded-[12px] bg-[#46d4bb] text-[13px] font-bold text-[#051a16] transition-opacity hover:brightness-110 disabled:opacity-60"
            >
              {pairBusy ? 'Pairing…' : 'Pair Device'}
            </button>
          </form>
        </div>
      )}
    </>
  )
}

function MusicProvider({ children }: { children: ReactNode }) {
  const activeBaseRef = useRef<string>('')
  const lastTrackSigRef = useRef<string>('')
  const playing = useMusicStore((s) => s.playing)
  const trackDuration = useMusicStore((s) => s.track?.duration ?? 0)

  useEffect(() => {
    let cancelled = false
    const poll = async () => {
      const candidates = getApiCandidates()
      let data: Record<string, unknown> | null = null
      let reachedServer = false
      for (const base of candidates) {
        try {
          const res = await fetch(`${base}/api/spotify`, { cache: 'no-store', signal: AbortSignal.timeout(5000) })
          if (!res.ok) continue
          data = await res.json()
          activeBaseRef.current = base
          reachedServer = true
          break
        } catch {}
      }
      if (cancelled) return
      if (!reachedServer) {
        if (lastTrackSigRef.current !== 'disconnected') {
          lastTrackSigRef.current = 'disconnected'
          useMusicStore.setState({ liveConnected: false, track: null, playing: false })
        }
        return
      }
      if (data?.active && data.title) {
        const lyricsArr = Array.isArray(data.lyrics) ? data.lyrics : []
        const syncedArr = Array.isArray(data.syncedLyrics) ? data.syncedLyrics : []
        const sig = `${data.title}|${data.artist || ''}|${data.duration || 180}|${data.coverUrl || ''}|${Boolean(data.playing)}|${Boolean(data.shuffle)}|${Boolean(data.repeat)}|${lyricsArr.length}|${syncedArr.length}`
        if (sig !== lastTrackSigRef.current) {
          lastTrackSigRef.current = sig
          useMusicStore.setState({
            liveConnected: true,
            track: {
              title: String(data.title),
              artist: String(data.artist || 'Unknown Artist'),
              duration: Math.max(1, Number(data.duration || 180)),
              position: '50% 50%',
              coverUrl: data.coverUrl ? String(data.coverUrl) : undefined,
              lyrics: lyricsArr.length > 0 ? lyricsArr.map(String) : ['♪ Playing on Spotify'],
              syncedLyrics: syncedArr.length > 0 ? (syncedArr as SyncedLyric[]) : undefined,
            },
            playing: Boolean(data.playing),
            shuffle: Boolean(data.shuffle),
            repeat: Boolean(data.repeat),
          })
        }
        const nextPos = Number(data.position || 0)
        if (Math.abs(nextPos - usePlaybackPositionStore.getState().position) >= 0.05) {
          usePlaybackPositionStore.setState({ position: nextPos })
        }
      } else {
        if (lastTrackSigRef.current !== 'idle') {
          lastTrackSigRef.current = 'idle'
          useMusicStore.setState({ liveConnected: false, track: null, playing: false })
          usePlaybackPositionStore.setState({ position: 0 })
        }
      }
    }
    const stopPoll = startVisibilityAwarePoll(poll, 1500)
    return () => {
      cancelled = true
      stopPoll()
    }
  }, [])

  useEffect(() => {
    sendMusicControl = async (action: string, extra?: { position?: number; value?: boolean }): Promise<boolean> => {
      const base = activeBaseRef.current || getApiCandidates()[0]
      try {
        const res = await fetch(`${base}/api/spotify/control`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action, ...extra }),
        })
        return res.ok
      } catch {
        return false
      }
    }
  }, [])

  useEffect(() => {
    if (!playing || trackDuration <= 0) return
    const id = setInterval(() => {
      const p = usePlaybackPositionStore.getState().position
      const nextPos = p + 0.25 >= trackDuration ? trackDuration : p + 0.25
      if (nextPos !== p) {
        usePlaybackPositionStore.setState({ position: nextPos })
      }
    }, 250)
    return () => clearInterval(id)
  }, [playing, trackDuration])

  return <>{children}</>
}
