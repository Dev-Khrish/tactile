'use client'

import { useEffect, useState } from 'react'
import { Gamepad2, Pencil, Plus, Rocket, Sparkles, Trash2, X } from 'lucide-react'
import { getApiCandidates } from '@/lib/api'
import { cn } from '@/lib/utils'
import { Widget, WidgetHeader } from '../../ui'

type CardItem = {
  id: string
  name: string
  target: string
  image?: string
}

type InstalledEntry = {
  name: string
  target: string
}

const ART_MATCHERS: Array<{ re: RegExp; image: string }> = [
  { re: /counter-?strike|cs2/i, image: '/assets/cs2.png' },
  { re: /grand theft auto|gta/i, image: '/assets/gta.png' },
  { re: /apex/i, image: '/assets/apex.png' },
  { re: /dota/i, image: '/assets/dota2.png' },
  { re: /pubg/i, image: '/assets/pubg.png' },
  { re: /red dead|rdr2/i, image: '/assets/rdr2.png' },
]

const DEFAULT_CARDS: CardItem[] = [
  { id: 'cs2', name: 'Counter-Strike 2', target: 'steam://rungameid/730', image: '/assets/cs2.png' },
  { id: 'gta', name: 'GTA V', target: 'steam://rungameid/271590', image: '/assets/gta.png' },
  { id: 'apex', name: 'Apex Legends', target: 'steam://rungameid/1172470', image: '/assets/apex.png' },
  { id: 'dota2', name: 'Dota 2', target: 'steam://rungameid/570', image: '/assets/dota2.png' },
  { id: 'pubg', name: 'PUBG', target: 'steam://rungameid/578080', image: '/assets/pubg.png' },
  { id: 'rdr2', name: 'Red Dead 2', target: 'steam://rungameid/1174180', image: '/assets/rdr2.png' },
]

const STORAGE_KEY = 'tactile-cards-v1'

function artForName(name: string): string | undefined {
  return ART_MATCHERS.find((m) => m.re.test(name))?.image
}

export function CardsWidget() {
  const [cards, setCards] = useState<CardItem[]>(DEFAULT_CARDS)
  const [games, setGames] = useState<InstalledEntry[]>([])
  const [apps, setApps] = useState<InstalledEntry[]>([])
  const [editing, setEditing] = useState(false)
  const [search, setSearch] = useState('')
  const [launchingId, setLaunchingId] = useState<string | null>(null)
  const [statusMsg, setStatusMsg] = useState('')

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY)
      if (saved) {
        const parsed = JSON.parse(saved) as CardItem[]
        if (Array.isArray(parsed) && parsed.length > 0) setCards(parsed)
      }
    } catch {}
  }, [])

  const persistCards = (next: CardItem[]) => {
    setCards(next)
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
    } catch {}
  }

  useEffect(() => {
    let cancelled = false
    const loadInstalled = async () => {
      for (const base of getApiCandidates()) {
        try {
          const [gRes, aRes] = await Promise.all([
            fetch(`${base}/api/games`, { cache: 'no-store', signal: AbortSignal.timeout(5000) }),
            fetch(`${base}/api/apps`, { cache: 'no-store', signal: AbortSignal.timeout(5000) }),
          ])
          if (!gRes.ok && !aRes.ok) continue
          const gData = gRes.ok ? await gRes.json() : {}
          const aData = aRes.ok ? await aRes.json() : {}
          if (cancelled) return
          const gList: InstalledEntry[] = Array.isArray(gData?.games) ? gData.games : []
          const aList: InstalledEntry[] = Array.isArray(aData?.apps) ? aData.apps : []
          setGames(gList)
          setApps(aList)

          // If user hasn't customized cards yet and PC has installed games, auto-populate top 6 installed games
          if (!localStorage.getItem(STORAGE_KEY) && gList.length > 0) {
            const auto = gList.slice(0, 6).map((g, idx) => ({
              id: `g-${idx}-${g.name.toLowerCase().replace(/[^a-z0-9]/g, '')}`,
              name: g.name,
              target: g.target,
              image: artForName(g.name),
            }))
            setCards(auto)
          }
          return
        } catch {}
      }
    }
    void loadInstalled()
    return () => {
      cancelled = true
    }
  }, [])

  const launchCard = async (card: CardItem) => {
    setLaunchingId(card.id)
    setStatusMsg('')
    const isUrl = /^https?:\/\//i.test(card.target)
    const endpoint = isUrl ? '/api/open-url' : '/api/launch'
    const body = isUrl ? { url: card.target } : { target: card.target }
    for (const base of getApiCandidates()) {
      try {
        const res = await fetch(`${base}${endpoint}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(5000),
        })
        const data = await res.json().catch(() => null)
        if (res.ok && data?.ok) {
          setTimeout(() => setLaunchingId(null), 1500)
          return
        }
        if (data?.error) setStatusMsg(String(data.error))
      } catch {}
    }
    setLaunchingId(null)
  }

  const addEntry = (entry: InstalledEntry) => {
    if (cards.some((c) => c.target === entry.target)) return
    const next: CardItem = {
      id: `c-${Date.now().toString(36)}`,
      name: entry.name,
      target: entry.target,
      image: artForName(entry.name),
    }
    persistCards([...cards, next])
  }

  const removeCard = (id: string) => {
    persistCards(cards.filter((c) => c.id !== id))
  }

  const q = search.trim().toLowerCase()
  const available = [...games, ...apps]
    .filter((item) => !q || item.name.toLowerCase().includes(q))
    .slice(0, 24)

  return (
    <Widget className="flex flex-col px-[22px] pb-[20px] pt-[22px]">
      <WidgetHeader
        icon={<Sparkles className="text-[#43c7b0]" />}
        label="QUICK LAUNCH"
        title="Cards"
        right={
          <button
            type="button"
            aria-label={editing ? 'Done editing' : 'Edit cards'}
            onClick={() => setEditing((v) => !v)}
            className={cn(
              'flex size-[38px] items-center justify-center rounded-full transition-colors',
              editing ? 'bg-[#46d4bb] text-[#071c18]' : 'bg-white/[0.06] text-white/70 hover:bg-white/[0.12]',
            )}
          >
            {editing ? <X className="size-[17px]" /> : <Pencil className="size-[17px]" />}
          </button>
        }
      />

      {statusMsg && (
        <div className="mt-[8px] rounded-[10px] bg-[#f0504f]/15 px-[10px] py-[5px] text-[12px] text-[#ff8786]">
          {statusMsg}
        </div>
      )}

      {editing ? (
        <div className="mt-[12px] flex min-h-0 flex-1 flex-col gap-[10px]">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search installed PC games & apps…"
            className="h-[38px] rounded-[11px] border border-white/10 bg-black/35 px-[12px] text-[13px] text-white outline-none placeholder:text-white/35 focus:border-[#46d4bb]"
          />
          <div className="tc-noscroll flex min-h-0 flex-1 flex-col gap-[6px] overflow-y-auto">
            {available.length === 0 ? (
              <div className="flex flex-1 items-center justify-center text-[12px] text-white/40">
                No matching PC games or apps found
              </div>
            ) : (
              available.map((entry) => {
                const added = cards.some((c) => c.target === entry.target)
                return (
                  <button
                    key={`${entry.name}-${entry.target}`}
                    type="button"
                    disabled={added}
                    onClick={() => addEntry(entry)}
                    className="flex items-center gap-[10px] rounded-[12px] bg-white/[0.04] px-[12px] py-[8px] text-left hover:bg-white/[0.08] disabled:opacity-45"
                  >
                    <Gamepad2 className="size-[15px] shrink-0 text-[#46d4bb]" />
                    <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-white">{entry.name}</span>
                    <span className="flex items-center gap-[4px] text-[11px] font-bold text-[#46d4bb]">
                      {added ? 'Added' : <><Plus className="size-[12px]" /> Add</>}
                    </span>
                  </button>
                )
              })
            )}
          </div>
        </div>
      ) : (
        <div className="tc-noscroll mt-[14px] grid min-h-0 flex-1 grid-cols-3 gap-[10px] overflow-y-auto">
          {cards.map((card) => (
            <div key={card.id} className="group relative min-h-[100px] overflow-hidden rounded-[16px] bg-[#1b1c22]">
              <button
                type="button"
                onClick={() => void launchCard(card)}
                className="relative flex size-full items-end text-left transition-transform hover:scale-[1.02] active:scale-[0.98]"
              >
                {card.image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={card.image}
                    alt=""
                    className="absolute inset-0 size-full object-cover opacity-75 transition-opacity group-hover:opacity-100"
                  />
                ) : (
                  <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-[#232736] to-[#13151d]">
                    <Rocket className="size-[26px] text-[#46d4bb]/65" />
                  </div>
                )}
                {launchingId === card.id && (
                  <span className="absolute right-[8px] top-[8px] rounded-full bg-[#46d4bb] px-[9px] py-[3px] text-[10px] font-bold text-[#071c18]">
                    Launching
                  </span>
                )}
                <span className="relative inset-x-0 w-full bg-gradient-to-t from-black/95 via-black/60 to-transparent px-[10px] pb-[10px] pt-[28px] text-[13px] font-semibold leading-tight text-white">
                  <span className="line-clamp-2">{card.name}</span>
                </span>
              </button>
              <button
                type="button"
                aria-label={`Remove ${card.name}`}
                onClick={() => removeCard(card.id)}
                className="absolute left-[6px] top-[6px] hidden size-[24px] items-center justify-center rounded-full bg-black/75 text-white/75 hover:text-[#ff7b7b] group-hover:flex"
              >
                <Trash2 className="size-[12px]" />
              </button>
            </div>
          ))}
        </div>
      )}
    </Widget>
  )
}
