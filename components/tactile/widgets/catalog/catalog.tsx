'use client'

import { useState } from 'react'
import {
  Clipboard,
  Code2,
  Focus,
  Gift,
  Newspaper,
  Palette,
  ShieldCheck,
  Sparkles,
  Timer,
  Wind,
  type LucideIcon,
} from 'lucide-react'
import { Widget, WidgetHeader } from '../../ui'
import { ClipboardWidget } from './clipboard'
import { EndTaskWidget } from './end-task'
import { FocusTimer } from './focus'
import { NewsWidget } from './news'

export type CatalogWidgetId =
  | 'aim'
  | 'airquality'
  | 'cards'
  | 'clipboard'
  | 'colours'
  | 'deals'
  | 'devtools'
  | 'endtask'
  | 'focus'
  | 'hackernews'

const CATALOG: Record<CatalogWidgetId, { title: string; label: string; icon: LucideIcon; detail: string }> = {
  aim: { title: 'Aim Trainer', label: 'AIM', icon: Focus, detail: 'Warm-up · 60 seconds' },
  airquality: { title: 'Air quality', label: 'ENVIRONMENT', icon: Wind, detail: 'Indoor · Updated just now' },
  cards: { title: 'Cards', label: 'QUICK ACCESS', icon: Sparkles, detail: 'Your shortcuts, one tap away' },
  clipboard: { title: 'Clipboard', label: 'PC ↔ PHONE', icon: Clipboard, detail: 'Tap any item to paste on Windows' },
  colours: { title: 'Colours', label: 'PICKER', icon: Palette, detail: 'Saved palette' },
  deals: { title: 'Free & Deals', label: 'DISCOVER', icon: Gift, detail: 'Hand-picked for your library' },
  devtools: { title: 'Dev Toolbox', label: 'DEVELOPER', icon: Code2, detail: 'Quick utilities' },
  endtask: { title: 'End Task', label: 'WINDOWS SYSTEM', icon: ShieldCheck, detail: 'Open applications' },
  focus: { title: 'Focus', label: 'DEEP WORK', icon: Timer, detail: 'A little quiet goes a long way' },
  hackernews: { title: 'News', label: '', icon: Newspaper, detail: 'Auto-updating world & tech news' },
}

export function CatalogWidget({ id }: { id: CatalogWidgetId }) {
  if (id === 'focus') return <FocusTimer />
  if (id === 'endtask') return <EndTaskWidget />
  if (id === 'clipboard') return <ClipboardWidget />
  if (id === 'hackernews') return <NewsWidget />

  const item = CATALOG[id]
  const Icon = item.icon
  const [copied, setCopied] = useState(false)
  const [launchedGame, setLaunchedGame] = useState<string | null>(null)

  const copyText = (value: string) => {
    void navigator.clipboard?.writeText(value)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1200)
  }

  return (
    <Widget className="flex flex-col px-[28px] pb-[24px] pt-[28px]">
      <WidgetHeader icon={<Icon />} label={item.label} title={item.title} />
      <div className="mt-[22px] flex min-h-0 flex-1 flex-col gap-[12px]">
        {id === 'aim' && (
          <>
            <div className="flex flex-1 items-center justify-between rounded-[20px] bg-[#1b1c22] px-[24px]">
              <div>
                <div className="text-[18px] text-white/45">Accuracy</div>
                <div className="mt-[8px] text-[58px] font-bold tabular-nums">
                  94<span className="text-[28px] text-white/40">%</span>
                </div>
              </div>
              <div className="grid size-[118px] place-items-center rounded-full border-[8px] border-[#4d8bff]/70 text-[22px] font-bold">
                +12
              </div>
            </div>
            <div className="grid grid-cols-3 gap-[10px]">
              {[
                ['Hits', '184'],
                ['Reaction', '218 ms'],
                ['Best', '92,460'],
              ].map(([k, v]) => (
                <div key={k} className="rounded-[16px] bg-white/[0.04] p-[14px]">
                  <div className="text-[14px] text-white/40">{k}</div>
                  <div className="mt-[6px] text-[20px] font-bold">{v}</div>
                </div>
              ))}
            </div>
            <div className="text-[14px] text-white/35">{item.detail}</div>
          </>
        )}
        {id === 'airquality' && (
          <>
            <div className="flex flex-1 items-center gap-[24px] rounded-[20px] bg-[#1b1c22] px-[24px]">
              <div className="grid size-[118px] place-items-center rounded-full border-[8px] border-[#37cfa5]/70 text-[36px] font-bold">
                18
              </div>
              <div>
                <div className="text-[18px] text-white/45">AQI · Excellent</div>
                <div className="mt-[8px] text-[34px] font-bold">Fresh air</div>
                <div className="mt-[5px] text-[15px] text-white/40">CO₂ 612 ppm</div>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-[10px]">
              {[
                ['PM2.5', '4 μg'],
                ['Humidity', '42%'],
                ['Temp', '21°'],
              ].map(([k, v]) => (
                <div key={k} className="rounded-[16px] bg-white/[0.04] p-[14px]">
                  <div className="text-[14px] text-white/40">{k}</div>
                  <div className="mt-[6px] text-[20px] font-bold">{v}</div>
                </div>
              ))}
            </div>
            <div className="text-[14px] text-white/35">{item.detail}</div>
          </>
        )}
        {id === 'cards' && (
          <div className="grid flex-1 grid-cols-3 gap-[12px]">
            {[
              ['/assets/cs2.png', 'Counter-Strike'],
              ['/assets/gta.png', 'GTA V'],
              ['/assets/apex.png', 'Apex'],
              ['/assets/dota2.png', 'Dota 2'],
              ['/assets/pubg.png', 'PUBG'],
              ['/assets/rdr2.png', 'Red Dead'],
            ].map(([image, name]) => (
              <button
                type="button"
                key={name}
                onClick={() => {
                  setLaunchedGame(name)
                  window.setTimeout(() => setLaunchedGame(null), 1600)
                }}
                className="group relative overflow-hidden rounded-[18px] bg-[#1b1c22] text-left transition-transform hover:scale-[1.02] active:scale-[0.98]"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={image} alt="" className="absolute inset-0 size-full object-cover opacity-75 transition-opacity group-hover:opacity-100" />
                {launchedGame === name && (
                  <span className="absolute right-[8px] top-[8px] rounded-full bg-[#46d4bb] px-[10px] py-[4px] text-[11px] font-bold text-[#071c18]">
                    Launching
                  </span>
                )}
                <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 to-transparent px-[12px] pb-[12px] pt-[30px] text-[15px] font-semibold">
                  {name}
                </span>
              </button>
            ))}
          </div>
        )}
        {id === 'colours' && (
          <>
            <div className="grid flex-1 grid-cols-4 gap-[12px]">
              {['#46D4BB', '#5B72FF', '#F2B53A', '#F0504F', '#9146FF', '#1ED760', '#E8E9EC', '#121317'].map((color) => (
                <button
                  key={color}
                  type="button"
                  aria-label={`Copy ${color}`}
                  onClick={() => copyText(color)}
                  className="group relative rounded-[18px] transition-transform hover:scale-[1.04]"
                  style={{ background: color }}
                >
                  <span className="absolute inset-x-0 bottom-0 rounded-b-[18px] bg-black/30 py-[7px] text-[13px] font-semibold opacity-0 transition-opacity group-hover:opacity-100">
                    {color}
                  </span>
                </button>
              ))}
            </div>
            <div className="flex items-center justify-between text-[14px] text-white/40">
              <span>{copied ? 'Copied colour' : item.detail}</span>
              <span>HEX · RGB · HSL</span>
            </div>
          </>
        )}
        {id === 'deals' && (
          <>
            {[
              ['Apex Legends', 'Free to play', '/assets/apex.png'],
              ['Dota 2', 'Free to play', '/assets/dota2.png'],
              ['PUBG: BATTLEGROUNDS', 'Free weekend', '/assets/pubg.png'],
            ].map(([name, offer, image]) => (
              <div key={name} className="flex min-w-0 flex-1 items-center gap-[clamp(10px,1.5cqw,18px)] overflow-hidden rounded-[18px] bg-[#1b1c22] p-[10px]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={image} alt="" className="h-full w-[clamp(72px,20cqw,140px)] shrink-0 rounded-[12px] object-cover" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[clamp(14px,2cqw,19px)] font-bold">{name}</div>
                  <div className="mt-[4px] truncate text-[clamp(12px,1.4cqw,14px)] text-[#46d4bb]">{offer}</div>
                </div>
                <Gift className="ml-auto mr-[6px] size-[20px] shrink-0 text-[#f2b53a]" />
              </div>
            ))}
            <div className="text-[14px] text-white/35">{item.detail}</div>
          </>
        )}
        {id === 'devtools' && (
          <>
            {[
              ['Color picker', '#46d4bb', '#46d4bb'],
              ['JSON formatter', 'Ready', '{"ok":true}'],
              ['Timestamp', 'Copy current', new Date().toISOString()],
            ].map(([label, value, clip]) => (
              <button
                key={label}
                type="button"
                onClick={() => copyText(clip)}
                className="flex flex-1 items-center justify-between rounded-[18px] bg-[#1b1c22] px-[22px] text-left transition-colors hover:bg-[#24262d]"
              >
                <div className="flex items-center gap-[14px]">
                  <Code2 className="size-[22px] text-[#53a6ff]" />
                  <span className="text-[19px] font-semibold">{label}</span>
                </div>
                <span className="tc-mono text-[17px] text-white/55">{value}</span>
              </button>
            ))}
            <div className="text-[14px] text-white/35">{copied ? 'Copied to clipboard' : item.detail}</div>
          </>
        )}
      </div>
    </Widget>
  )
}
