'use client'

import { useEffect, useState } from 'react'
import { Square, Volume2 } from 'lucide-react'
import { Pressable, RoundButton, Widget, WidgetHeader } from '../../ui'
import { getApiCandidates } from '@/lib/api'

type SfxItem = {
  id: string
  name: string
  color: string
  duration: string
}

const FALLBACK_SFX: SfxItem[] = [
  { id: 'beep', name: 'Beep', color: '#f0504f', duration: '0.4s' },
  { id: 'airhorn', name: 'Airhorn', color: '#f2812f', duration: '0.9s' },
  { id: 'ding', name: 'Ding', color: '#46d4bb', duration: '0.5s' },
  { id: 'levelup', name: 'Level Up', color: '#3fd07a', duration: '0.6s' },
  { id: 'rimshot', name: 'Rimshot', color: '#f2b53a', duration: '0.7s' },
  { id: 'sad', name: 'Sad Horn', color: '#5b72ff', duration: '1.1s' },
  { id: 'bassdrop', name: 'Bass Drop', color: '#e0509a', duration: '0.8s' },
  { id: 'pop', name: 'Pop', color: '#8e9cff', duration: '0.2s' },
]

export function SoundboardWidget() {
  const [sounds, setSounds] = useState<SfxItem[]>(FALLBACK_SFX)
  const [playingId, setPlayingId] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      for (const base of getApiCandidates()) {
        try {
          const res = await fetch(`${base}/api/soundboard`, { cache: 'no-store', signal: AbortSignal.timeout(3500) })
          if (!res.ok) continue
          const data = await res.json()
          if (!cancelled && Array.isArray(data?.sounds) && data.sounds.length > 0) {
            setSounds(data.sounds)
          }
          return
        } catch {}
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [])

  const trigger = async (id: string) => {
    for (const base of getApiCandidates()) {
      try {
        const res = await fetch(`${base}/api/soundboard`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id }),
          signal: AbortSignal.timeout(4000),
        })
        if (res.ok) {
          setPlayingId(id)
          setTimeout(() => setPlayingId((c) => (c === id ? null : c)), 700)
          return
        }
      } catch {}
    }
  }

  const stopAll = async () => {
    setPlayingId(null)
    for (const base of getApiCandidates()) {
      try {
        const res = await fetch(`${base}/api/soundboard`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'stop' }),
          signal: AbortSignal.timeout(3000),
        })
        if (res.ok) return
      } catch {}
    }
  }

  return (
    <Widget className="flex flex-col p-[clamp(14px,2cqw,26px)]">
      <WidgetHeader
        icon={<Volume2 />}
        label="Desktop Audio · Stream SFX"
        title="Soundboard"
        right={
          <RoundButton label="Stop soundboard" onClick={() => void stopAll()} className="text-[#f0504f]">
            <Square className="size-[16px] fill-current" />
          </RoundButton>
        }
      />
      <div className="tc-noscroll mt-[clamp(10px,1.5cqw,18px)] grid min-h-0 flex-1 grid-cols-4 gap-[clamp(8px,1cqw,12px)] overflow-y-auto @max-[560px]:grid-cols-2">
        {sounds.map((s) => {
          const active = playingId === s.id
          return (
            <Pressable
              key={s.id}
              onPress={() => void trigger(s.id)}
              label={`Play ${s.name}`}
              className="flex min-h-[76px] flex-col justify-between rounded-[18px] p-[clamp(10px,1.4cqw,16px)] transition-transform active:scale-95"
              style={{
                background: `color-mix(in srgb, ${s.color} ${active ? 30 : 12}%, #191a20)`,
                boxShadow: active ? `inset 0 0 0 2px ${s.color}` : 'inset 0 0 0 1px rgba(255,255,255,0.06)',
              }}
            >
              <div className="flex items-center justify-between gap-[6px]">
                <span className="size-[8px] shrink-0 rounded-full" style={{ background: s.color }} />
                <span className="text-[11px] font-medium text-white/40">{s.duration}</span>
              </div>
              <div className="min-w-0 truncate text-[clamp(14px,1.6cqw,18px)] font-bold leading-tight text-white">
                {s.name}
              </div>
            </Pressable>
          )
        })}
      </div>
    </Widget>
  )
}
