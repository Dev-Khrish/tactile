import type { ComponentType } from 'react'
import {
  Bell,
  Bookmark,
  Camera,
  Circle,
  Clapperboard,
  Coffee,
  Cpu,
  Flame,
  Folder,
  Gamepad2,
  Globe,
  Headphones,
  Heart,
  History,
  Keyboard,
  LayoutGrid,
  Lock,
  MessageCircle,
  Mic,
  Monitor,
  Moon,
  Music,
  Play,
  Power,
  Radio,
  Scissors,
  SkipBack,
  SkipForward,
  Smile,
  Sparkles,
  Star,
  Sun,
  Terminal,
  Video,
  Volume2,
  Wifi,
  Zap,
} from 'lucide-react'

export type DeckActionType =
  | 'live'
  | 'record'
  | 'obs_scene'
  | 'music_toggle'
  | 'music_prev'
  | 'music_next'
  | 'mic_toggle'
  | 'pc_mute'
  | 'discord_mute'
  | 'night_light'
  | 'game_mode'
  | 'display_mode'
  | 'launch_app'
  | 'open_url'
  | 'hotkey'
  | 'type_text'
  | 'run_script'
  | 'power'
  | 'audio_output'
  | 'play_sound'
  | 'stop_sound'
  | 'obs_mute'
  | 'obs_replay'
  | 'open_folder'
  | 'back'
  | 'next_page'
  | 'prev_page'
  | 'goto_profile'
  | 'macro'
  | 'delay'
  | 'custom'

export type DeckMacroStep = {
  action: DeckActionType
  payload?: string
}

export type DeckSlot =
  | {
      kind: 'action'
      id: string
      label: string
      color: string
      iconName: string
      action: DeckActionType
      payload?: string
      steps?: DeckMacroStep[]
      alternateSteps?: DeckMacroStep[]
    }
  | {
      kind: 'game'
      id: string
      label: string
      src: string
      color?: string
      launchUri?: string
    }

export type DeckPage = {
  id: string
  name: string
  slots: (DeckSlot | null)[]
}

export type DeckProfile = {
  id: string
  name: string
  linkedApp?: string
  pages: DeckPage[]
}

export type DeckConfig = {
  version: 1
  profiles: DeckProfile[]
}

export const DECK_ICONS: Record<string, ComponentType<{ className?: string }>> = {
  Radio,
  History,
  LayoutGrid,
  MessageCircle,
  Coffee,
  Circle,
  Play,
  SkipBack,
  SkipForward,
  Mic,
  Volume2,
  Headphones,
  Camera,
  Monitor,
  Clapperboard,
  Zap,
  Scissors,
  Smile,
  Sparkles,
  Terminal,
  Globe,
  Folder,
  Keyboard,
  Lock,
  Power,
  Bell,
  Bookmark,
  Flame,
  Gamepad2,
  Music,
  Cpu,
  Wifi,
  Moon,
  Sun,
  Heart,
  Star,
  Video,
}

export const DECK_ICON_NAMES = Object.keys(DECK_ICONS)

export const DECK_COLORS = [
  '#f0504f',
  '#f2812f',
  '#f2b53a',
  '#3fd07a',
  '#46d4bb',
  '#2fc4a8',
  '#4d8bff',
  '#4d6bff',
  '#7a6bff',
  '#e0509a',
  '#ffffff',
] as const

export const DECK_ACTIONS: {
  id: DeckActionType
  label: string
  needsPayload?: boolean
  payloadPlaceholder?: string
}[] = [
  { id: 'live', label: 'Toggle Go Live' },
  { id: 'record', label: 'Toggle Record' },
  { id: 'obs_scene', label: 'Switch OBS Scene', needsPayload: true, payloadPlaceholder: 'Scene name (e.g. Gameplay)' },
  { id: 'obs_mute', label: 'Toggle OBS Input Mute', needsPayload: true, payloadPlaceholder: 'Input name (e.g. Mic/Aux)' },
  { id: 'obs_replay', label: 'Save OBS Replay Buffer' },
  { id: 'audio_output', label: 'Switch Audio Output', needsPayload: true, payloadPlaceholder: 'next or device name/id' },
  { id: 'play_sound', label: 'Play Sound (.wav)', needsPayload: true, payloadPlaceholder: 'C:\\path\\sound.wav' },
  { id: 'stop_sound', label: 'Stop Sound' },
  { id: 'open_folder', label: 'Open Deck Folder / Page', needsPayload: true, payloadPlaceholder: 'Page name or number (e.g. 2)' },
  { id: 'back', label: 'Folder Back' },
  { id: 'next_page', label: 'Next Deck Page' },
  { id: 'prev_page', label: 'Previous Deck Page' },
  { id: 'goto_profile', label: 'Switch Deck Profile', needsPayload: true, payloadPlaceholder: 'Profile name (e.g. Desk)' },
  { id: 'music_toggle', label: 'Media Play / Pause' },
  { id: 'music_prev', label: 'Media Previous' },
  { id: 'music_next', label: 'Media Next' },
  { id: 'mic_toggle', label: 'Toggle Mic Mute' },
  { id: 'pc_mute', label: 'Toggle PC Mute' },
  { id: 'discord_mute', label: 'Toggle Discord Mute' },
  { id: 'night_light', label: 'Toggle Night Light' },
  { id: 'game_mode', label: 'Toggle Game Mode' },
  { id: 'display_mode', label: 'Toggle Display Mode' },
  { id: 'launch_app', label: 'Open App / Program', needsPayload: true, payloadPlaceholder: 'spotify, discord, wt, notepad, calc, or C:\\path\\app.exe' },
  { id: 'open_url', label: 'Open URL / Web App', needsPayload: true, payloadPlaceholder: 'https://...' },
  { id: 'hotkey', label: 'Send Hotkey / Shortcut', needsPayload: true, payloadPlaceholder: 'Ctrl+Shift+S, Win+D, Alt+Tab, F13' },
  { id: 'type_text', label: 'Type Text / Snippet', needsPayload: true, payloadPlaceholder: 'Text to type into active window' },
  { id: 'run_script', label: 'Run PowerShell Script', needsPayload: true, payloadPlaceholder: 'Get-Process | ... or script command' },
  { id: 'power', label: 'System Power Action', needsPayload: true, payloadPlaceholder: 'lock, hibernate, or shutdown' },
  { id: 'macro', label: 'Multi-Step Macro Sequence', needsPayload: false },
  { id: 'custom', label: 'Custom Macro / Toggle', needsPayload: true, payloadPlaceholder: 'Optional note or hotkey' },
]

export const GAME_PRESETS: Extract<DeckSlot, { kind: 'game' }>[] = [
  { kind: 'game', id: 'cs2', label: 'Counter-Strike 2', src: '/assets/cs2.png', launchUri: 'steam://rungameid/730' },
  { kind: 'game', id: 'gta', label: 'Grand Theft Auto V', src: '/assets/gta.png', launchUri: 'steam://rungameid/271590' },
  { kind: 'game', id: 'apex', label: 'Apex Legends', src: '/assets/apex.png', launchUri: 'steam://rungameid/1172470' },
  { kind: 'game', id: 'dota2', label: 'Dota 2', src: '/assets/dota2.png', launchUri: 'steam://rungameid/570' },
  { kind: 'game', id: 'pubg', label: 'PUBG: Battlegrounds', src: '/assets/pubg.png', launchUri: 'steam://rungameid/578080' },
  { kind: 'game', id: 'rdr2', label: 'Red Dead Redemption 2', src: '/assets/rdr2.png', launchUri: 'steam://rungameid/1174180' },
]

export type PresetGroup = {
  id: string
  title: string
  items: Extract<DeckSlot, { kind: 'action' }>[]
}

export const PRESET_GROUPS: PresetGroup[] = [
  {
    id: 'obs',
    title: 'OBS & Stream',
    items: [
      { kind: 'action', id: 'live', label: 'Go live', color: '#f0504f', iconName: 'Radio', action: 'live' },
      { kind: 'action', id: 'record', label: 'Record', color: '#f0504f', iconName: 'Circle', action: 'record' },
      { kind: 'action', id: 'obs_replay_key', label: 'Save Replay', color: '#3fd07a', iconName: 'Clapperboard', action: 'obs_replay' },
      { kind: 'action', id: 'obs_mute_key', label: 'OBS Mic', color: '#e0509a', iconName: 'Mic', action: 'obs_mute', payload: 'Mic/Aux' },
      { kind: 'action', id: 'gameplay', label: 'Gameplay', color: '#4d6bff', iconName: 'LayoutGrid', action: 'obs_scene', payload: 'Gameplay' },
      { kind: 'action', id: 'chatting', label: 'Just Chatting', color: '#2fc4a8', iconName: 'MessageCircle', action: 'obs_scene', payload: 'Just Chatting' },
      { kind: 'action', id: 'brb', label: 'Be right back', color: '#f2b53a', iconName: 'Coffee', action: 'obs_scene', payload: 'Be Right Back' },
    ],
  },
  {
    id: 'discord_audio',
    title: 'Discord & Audio',
    items: [
      { kind: 'action', id: 'discord_app', label: 'Open Discord', color: '#7a6bff', iconName: 'MessageCircle', action: 'launch_app', payload: 'discord:' },
      { kind: 'action', id: 'discord', label: 'Discord mute', color: '#7a6bff', iconName: 'Headphones', action: 'discord_mute' },
      { kind: 'action', id: 'mic', label: 'Mic', color: '#e0509a', iconName: 'Mic', action: 'mic_toggle' },
      { kind: 'action', id: 'mutepc', label: 'Mute PC', color: '#4d8bff', iconName: 'Volume2', action: 'pc_mute' },
      { kind: 'action', id: 'audio_next', label: 'Switch Audio', color: '#46d4bb', iconName: 'Headphones', action: 'audio_output', payload: 'next' },
    ],
  },
  {
    id: 'media_hotkeys',
    title: 'Media & Hotkeys',
    items: [
      { kind: 'action', id: 'play', label: 'Play', color: '#3fd07a', iconName: 'Play', action: 'music_toggle' },
      { kind: 'action', id: 'prev', label: 'Previous', color: '#3fd07a', iconName: 'SkipBack', action: 'music_prev' },
      { kind: 'action', id: 'next', label: 'Next', color: '#3fd07a', iconName: 'SkipForward', action: 'music_next' },
      { kind: 'action', id: 'screenshot_key', label: 'Screenshot', color: '#46d4bb', iconName: 'Scissors', action: 'hotkey', payload: 'Win+Shift+S' },
      { kind: 'action', id: 'copy_key', label: 'Copy', color: '#4d8bff', iconName: 'Bookmark', action: 'hotkey', payload: 'Ctrl+C' },
      { kind: 'action', id: 'paste_key', label: 'Paste', color: '#4d8bff', iconName: 'Keyboard', action: 'hotkey', payload: 'Ctrl+V' },
    ],
  },
  {
    id: 'utilities',
    title: 'Utilities & System',
    items: [
      { kind: 'action', id: 'term', label: 'Terminal', color: '#3fd07a', iconName: 'Terminal', action: 'launch_app', payload: 'wt' },
      { kind: 'action', id: 'browser', label: 'Browser', color: '#4d8bff', iconName: 'Globe', action: 'open_url', payload: 'https://google.com' },
      { kind: 'action', id: 'explorer_app', label: 'Files', color: '#f2b53a', iconName: 'Folder', action: 'launch_app', payload: 'explorer' },
      { kind: 'action', id: 'calc_app', label: 'Calculator', color: '#46d4bb', iconName: 'Cpu', action: 'launch_app', payload: 'calc' },
      { kind: 'action', id: 'settings_app', label: 'Settings', color: '#8e9cff', iconName: 'Monitor', action: 'launch_app', payload: 'ms-settings:' },
      { kind: 'action', id: 'spotify_app', label: 'Spotify', color: '#1ed760', iconName: 'Music', action: 'launch_app', payload: 'spotify' },
      { kind: 'action', id: 'night', label: 'Night Light', color: '#f2b53a', iconName: 'Moon', action: 'night_light' },
      { kind: 'action', id: 'gamemode', label: 'Game Mode', color: '#46d4bb', iconName: 'Gamepad2', action: 'game_mode' },
      { kind: 'action', id: 'display', label: 'Display', color: '#4d8bff', iconName: 'Sun', action: 'display_mode' },
      { kind: 'action', id: 'lock_pc', label: 'Lock PC', color: '#f2b53a', iconName: 'Lock', action: 'power', payload: 'lock' },
      { kind: 'action', id: 'next_page_key', label: 'Next Page', color: '#46d4bb', iconName: 'Sparkles', action: 'next_page' },
      { kind: 'action', id: 'back_key', label: 'Back', color: '#8e9cff', iconName: 'History', action: 'back' },
    ],
  },
]

export const ACTION_PRESETS: Extract<DeckSlot, { kind: 'action' }>[] = PRESET_GROUPS.flatMap((g) => g.items)

export const GRID_SLOTS = 18

function cloneSlot(slot: DeckSlot): DeckSlot {
  return { ...slot }
}

function padSlots(items: (DeckSlot | null)[]): (DeckSlot | null)[] {
  const out = items.slice(0, GRID_SLOTS).map((s) => (s ? cloneSlot(s) : null))
  while (out.length < GRID_SLOTS) out.push(null)
  return out
}

const byId = (id: string): DeckSlot => {
  const found = ACTION_PRESETS.find((p) => p.id === id)
  return found ? cloneSlot(found) : { kind: 'action', id, label: id, color: '#46d4bb', iconName: 'Sparkles', action: 'custom' }
}

export function createDefaultDeckConfig(): DeckConfig {
  return {
    version: 1,
    profiles: [
      {
        id: 'stream',
        name: 'Stream',
        pages: [
          {
            id: 'stream-p1',
            name: 'Page 1',
            slots: padSlots([
              ...GAME_PRESETS.map(cloneSlot),
              byId('live'),
              byId('clip'),
              byId('gameplay'),
              byId('chatting'),
              byId('brb'),
              byId('record'),
              byId('play'),
              byId('prev'),
              byId('next'),
              byId('mic'),
              byId('mutepc'),
              byId('discord'),
            ]),
          },
          {
            id: 'stream-p2',
            name: 'Page 2',
            slots: padSlots([
              byId('cam'),
              byId('screen'),
              byId('replay'),
              byId('hype'),
              byId('cut'),
              byId('emote'),
              byId('play'),
              byId('prev'),
              byId('next'),
              byId('mic'),
              byId('mutepc'),
              byId('discord'),
              null,
              null,
              null,
              null,
              null,
              null,
            ]),
          },
        ],
      },
      {
        id: 'desk',
        name: 'Desk',
        pages: [
          {
            id: 'desk-p1',
            name: 'Page 1',
            slots: padSlots([
              byId('night'),
              byId('gamemode'),
              byId('display'),
              byId('term'),
              byId('browser'),
              byId('focus'),
              byId('play'),
              byId('prev'),
              byId('next'),
              byId('mic'),
              byId('mutepc'),
              byId('discord'),
              null,
              null,
              null,
              null,
              null,
              null,
            ]),
          },
        ],
      },
    ],
  }
}

const STORAGE_KEY = 'tactile-deck-config-v1'
const LEGACY_LABELS_KEY = 'tactile-deck-labels'

export function loadDeckConfig(): DeckConfig {
  const fallback = createDefaultDeckConfig()
  if (typeof window === 'undefined') return fallback
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as DeckConfig
      if (parsed && Array.isArray(parsed.profiles) && parsed.profiles.length > 0) {
        return {
          version: 1,
          profiles: parsed.profiles.map((p) => ({
            ...p,
            pages: (p.pages?.length ? p.pages : [{ id: `${p.id}-p1`, name: 'Page 1', slots: [] }]).map((pg) => ({
              ...pg,
              slots: padSlots(pg.slots || []),
            })),
          })),
        }
      }
    }
    const legacyRaw = localStorage.getItem(LEGACY_LABELS_KEY)
    if (legacyRaw) {
      const legacy = JSON.parse(legacyRaw) as Record<string, string>
      for (const prof of fallback.profiles) {
        for (const pg of prof.pages) {
          pg.slots = pg.slots.map((s) => (s && legacy[s.id] ? { ...s, label: legacy[s.id] } : s))
        }
      }
    }
  } catch {}
  return fallback
}

export function saveDeckConfig(config: DeckConfig) {
  if (typeof window === 'undefined') return
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(config))
  } catch {}
}

export function makeSlotId(prefix = 'key'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
}
