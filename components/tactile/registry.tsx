import type { ComponentType } from 'react'
import {
  Aperture,
  Bot,
  CalendarDays,
  Clock,
  Dices,
  History,
  ListChecks,
  MessageSquare,
  Music2,
  SlidersHorizontal,
  Terminal,
  Timer,
  TrendingUp,
  Users,
  Video,
  Volume2,
  Focus,
  Wind,
  Sparkles,
  Clipboard,
  Palette,
  Gift,
  Code2,
  ShieldCheck,
  AlignLeft,
} from 'lucide-react'
import type { WidgetId } from './store'
import { ObsWidget } from './widgets/stream/obs'
import { TwitchWidget } from './widgets/stream/twitch'
import { SoundboardWidget } from './widgets/stream/soundboard'
import { ClipsWidget } from './widgets/stream/clips'
import { MixerWidget } from './widgets/media/mixer'
import { SpotifyWidget } from './widgets/media/spotify'
import { VideoWidget } from './widgets/media/video'
import { CatalogWidget } from './widgets/catalog/catalog'
import { TodoWidget } from './widgets/productivity/todo'
import { ClaudeWidget } from './widgets/productivity/claude'
import { AgentsWidget } from './widgets/productivity/agents'
import { ClockWidget } from './widgets/time/clock'
import { CalendarWidget } from './widgets/time/calendar'
import { CountdownWidget } from './widgets/time/countdown'
import { CryptoWidget } from './widgets/info/crypto'
import { DecisionWidget } from './widgets/info/decision'
import { FriendsWidget } from './widgets/info/friends'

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
  agents: { id: 'agents', name: 'Agents', categories: ['Tools'], color: '#b9bcc4', icon: Bot, component: AgentsWidget },
  claude: { id: 'claude', name: 'Claude Code', categories: ['Tools'], color: '#e8825a', icon: Terminal, component: ClaudeWidget },
  calendar: { id: 'calendar', name: 'Calendar', categories: ['Time', 'Info'], color: '#b9bcc4', icon: CalendarDays, component: CalendarWidget },
  todo: { id: 'todo', name: 'To-do', categories: ['Tools', 'Time'], color: '#2fc4a8', icon: ListChecks, component: TodoWidget },
  clock: { id: 'clock', name: 'Clock', categories: ['Time'], color: '#b9bcc4', icon: Clock, component: ClockWidget },
  countdown: { id: 'countdown', name: 'Countdown', categories: ['Time', 'Tools'], color: '#b9bcc4', icon: Timer, component: CountdownWidget },
  crypto: { id: 'crypto', name: 'Crypto', categories: ['Info'], color: '#3fd07a', icon: TrendingUp, component: CryptoWidget },
  decision: { id: 'decision', name: 'Decision', categories: ['Tools'], color: '#f2b53a', icon: Dices, component: DecisionWidget },
  friends: { id: 'friends', name: 'Friends', categories: ['Social'], color: '#4d8bff', icon: Users, component: FriendsWidget },
  video: { id: 'video', name: 'Video', categories: ['Media'], color: '#4d8bff', icon: Video, component: VideoWidget },
  aim: { id: 'aim', name: 'Aim', categories: ['Tools', 'Info'], color: '#4d8bff', icon: Focus, component: () => <CatalogWidget id="aim" /> },
  airquality: { id: 'airquality', name: 'Air Quality', categories: ['Info'], color: '#37cfa5', icon: Wind, component: () => <CatalogWidget id="airquality" /> },
  cards: { id: 'cards', name: 'Cards', categories: ['Tools'], color: '#43c7b0', icon: Sparkles, component: () => <CatalogWidget id="cards" /> },
  clipboard: { id: 'clipboard', name: 'Clipboard', categories: ['Tools'], color: '#d9ae54', icon: Clipboard, component: () => <CatalogWidget id="clipboard" /> },
  colours: { id: 'colours', name: 'Colours', categories: ['Tools'], color: '#be82f5', icon: Palette, component: () => <CatalogWidget id="colours" /> },
  deals: { id: 'deals', name: 'Free & Deals', categories: ['Info'], color: '#f2b53a', icon: Gift, component: () => <CatalogWidget id="deals" /> },
  devtools: { id: 'devtools', name: 'Dev Toolbox', categories: ['Tools', 'System'], color: '#53a6ff', icon: Code2, component: () => <CatalogWidget id="devtools" /> },
  endtask: { id: 'endtask', name: 'End Task', categories: ['System'], color: '#f36d66', icon: ShieldCheck, component: () => <CatalogWidget id="endtask" /> },
  focus: { id: 'focus', name: 'Focus', categories: ['Time', 'Tools'], color: '#43c7b0', icon: Timer, component: () => <CatalogWidget id="focus" /> },
  hackernews: { id: 'hackernews', name: 'News', categories: ['Social', 'Info'], color: '#ff884d', icon: AlignLeft, component: () => <CatalogWidget id="hackernews" /> },
}

export const CURRENT_ORDER: WidgetId[] = ['obs', 'chat', 'mixer', 'soundboard', 'spotify', 'clips']
export const ALL_ORDER: WidgetId[] = [
  'agents',
  'calendar',
  'claude',
  'clock',
  'countdown',
  'crypto',
  'decision',
  'friends',
  'todo',
  'video',
  'aim',
  'airquality',
  'cards',
  'clipboard',
  'colours',
  'deals',
  'devtools',
  'endtask',
  'focus',
  'hackernews',
]
