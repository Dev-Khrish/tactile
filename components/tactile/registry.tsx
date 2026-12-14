import type { ComponentType } from 'react'
import {
  Activity,
  Aperture,
  Bot,
  CalendarDays,
  Camera,
  Clock,
  CloudSun,
  Dices,
  GitBranch,
  History,
  ListChecks,
  MessageSquare,
  Music2,
  SlidersHorizontal,
  StickyNote,
  Timer,
  TrendingUp,
  Volume2,
  Wind,
  Clipboard,
  ShieldCheck,
  AlignLeft,
} from 'lucide-react'
import type { WidgetId } from './store'
import { ObsWidget } from './widgets/stream/obs'
import { TwitchWidget } from './widgets/stream/twitch'
import { SoundboardWidget } from './widgets/stream/soundboard'
import { ClipsWidget } from './widgets/stream/clips'
import { TempCamWidget } from './widgets/stream/temp-cam'
import { MixerWidget } from './widgets/media/mixer'
import { SpotifyWidget } from './widgets/media/spotify'
import { CatalogWidget } from './widgets/catalog/catalog'
import { TodoWidget } from './widgets/productivity/todo'
import { AgentsWidget } from './widgets/productivity/agents'
import { GitPulseWidget } from './widgets/productivity/git-pulse'
import { ScratchpadWidget } from './widgets/productivity/scratchpad'
import { ClockWidget } from './widgets/time/clock'
import { CalendarWidget } from './widgets/time/calendar'
import { CountdownWidget } from './widgets/time/countdown'
import { CryptoWidget } from './widgets/info/crypto'
import { DecisionWidget } from './widgets/info/decision'
import { WeatherWidget } from './widgets/info/weather'
import { SystemMonitorWidget } from './widgets/system/system-monitor'

export type Category = 'Time' | 'Info' | 'Media' | 'Tools' | 'System' | 'Social'

export type WidgetDef = {
  id: WidgetId
  name: string
  categories: Category[]
  color: string
  icon: ComponentType<{ className?: string }>
  component: ComponentType
}

export const WIDGETS: Record<WidgetId, WidgetDef> = {
  obs: { id: 'obs', name: 'OBS', categories: ['Tools', 'Media'], color: '#e8e9ec', icon: Aperture, component: ObsWidget },
  chat: { id: 'chat', name: 'Twitch', categories: ['Social'], color: '#9146ff', icon: MessageSquare, component: TwitchWidget },
  mixer: { id: 'mixer', name: 'Mixer', categories: ['Media', 'System'], color: '#f2b53a', icon: SlidersHorizontal, component: MixerWidget },
  spotify: { id: 'spotify', name: 'Spotify', categories: ['Media'], color: '#1ed760', icon: Music2, component: SpotifyWidget },
  soundboard: { id: 'soundboard', name: 'Soundboard', categories: ['Media', 'Tools'], color: '#f2812f', icon: Volume2, component: SoundboardWidget },
  clips: { id: 'clips', name: 'Clips', categories: ['Media', 'Social'], color: '#f0504f', icon: History, component: ClipsWidget },
  tempcam: { id: 'tempcam', name: 'Temp Cam', categories: ['Tools', 'Media'], color: '#46d4bb', icon: Camera, component: TempCamWidget },
  agents: { id: 'agents', name: 'Agents', categories: ['Tools'], color: '#46d4bb', icon: Bot, component: AgentsWidget },
  calendar: { id: 'calendar', name: 'Calendar', categories: ['Time', 'Info'], color: '#b9bcc4', icon: CalendarDays, component: CalendarWidget },
  todo: { id: 'todo', name: 'To-do', categories: ['Tools', 'Time'], color: '#2fc4a8', icon: ListChecks, component: TodoWidget },
  clock: { id: 'clock', name: 'Clock', categories: ['Time'], color: '#b9bcc4', icon: Clock, component: ClockWidget },
  countdown: { id: 'countdown', name: 'Countdown', categories: ['Time', 'Tools'], color: '#b9bcc4', icon: Timer, component: CountdownWidget },
  crypto: { id: 'crypto', name: 'Crypto', categories: ['Info'], color: '#3fd07a', icon: TrendingUp, component: CryptoWidget },
  decision: { id: 'decision', name: 'Decision', categories: ['Tools'], color: '#f2b53a', icon: Dices, component: DecisionWidget },
  airquality: { id: 'airquality', name: 'Air Quality', categories: ['Info'], color: '#37cfa5', icon: Wind, component: () => <CatalogWidget id="airquality" /> },
  clipboard: { id: 'clipboard', name: 'Clipboard', categories: ['Tools'], color: '#d9ae54', icon: Clipboard, component: () => <CatalogWidget id="clipboard" /> },
  endtask: { id: 'endtask', name: 'End Task', categories: ['System'], color: '#f36d66', icon: ShieldCheck, component: () => <CatalogWidget id="endtask" /> },
  focus: { id: 'focus', name: 'Focus', categories: ['Time', 'Tools'], color: '#43c7b0', icon: Timer, component: () => <CatalogWidget id="focus" /> },
  hackernews: { id: 'hackernews', name: 'News', categories: ['Social', 'Info'], color: '#ff884d', icon: AlignLeft, component: () => <CatalogWidget id="hackernews" /> },
  sysmon: { id: 'sysmon', name: 'System Monitor', categories: ['System', 'Info'], color: '#53a6ff', icon: Activity, component: SystemMonitorWidget },
  weather: { id: 'weather', name: 'Weather', categories: ['Info'], color: '#38bdf8', icon: CloudSun, component: WeatherWidget },
  gitpulse: { id: 'gitpulse', name: 'Git Pulse', categories: ['Tools', 'System'], color: '#f97316', icon: GitBranch, component: GitPulseWidget },
  scratchpad: { id: 'scratchpad', name: 'Scratchpad', categories: ['Tools'], color: '#f59e0b', icon: StickyNote, component: ScratchpadWidget },
}

export const CURRENT_ORDER: WidgetId[] = ['obs', 'chat', 'mixer', 'soundboard', 'spotify', 'clips', 'tempcam']
export const ALL_ORDER: WidgetId[] = [
  'agents',
  'sysmon',
  'weather',
  'gitpulse',
  'scratchpad',
  'calendar',
  'clock',
  'countdown',
  'crypto',
  'decision',
  'todo',
  'airquality',
  'clipboard',
  'endtask',
  'focus',
  'hackernews',
]
