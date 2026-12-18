'use client'

import { useEffect, useState } from 'react'
import { Plus, RotateCcw, TrendingUp, X } from 'lucide-react'
import { getApiCandidates } from '@/lib/api'
import { cn } from '@/lib/utils'
import { Widget, WidgetHeader } from '../../ui'
import { useDevice } from '../../store'

type CryptoCoin = {
  id: string
  symbol: string
  name: string
  image?: string | null
  color: string
  price: number
  change24h: number
  currencySymbol?: string
}

type SearchResult = {
  id: string
  symbol: string
  name: string
  thumb?: string | null
}

function formatCryptoPrice(price: number, sym = '$') {
  if (price >= 100) return `${sym}${price.toLocaleString(undefined, { maximumFractionDigits: 0 })}`
  if (price >= 1) return `${sym}${price.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  return `${sym}${price.toFixed(4)}`
}

export function CryptoWidget() {
  const { cryptoCoins, cryptoCurrency, set } = useDevice()
  const ids = cryptoCoins?.length ? cryptoCoins : ['bitcoin', 'ethereum', 'solana', 'ripple', 'dogecoin']
  const currency = cryptoCurrency || 'usd'

  const [coins, setCoins] = useState<CryptoCoin[]>([])
  const [live, setLive] = useState(false)
  const [loading, setLoading] = useState(true)
  const [adding, setAdding] = useState(false)
  const [draft, setDraft] = useState('')
  const [searchResults, setSearchResults] = useState<SearchResult[]>([])
  const [searching, setSearching] = useState(false)

  const fetchPrices = async (idList: string[], vs: string, force = false) => {
    const query = `ids=${encodeURIComponent(idList.join(','))}&vs=${encodeURIComponent(vs)}${force ? '&refresh=1' : ''}`
    for (const base of getApiCandidates()) {
      try {
        const res = await fetch(`${base}/api/crypto?${query}`, {
          cache: 'no-store',
          signal: AbortSignal.timeout(5500),
        })
        if (!res.ok) continue
        const data = await res.json()
        if (Array.isArray(data?.coins) && data.coins.length > 0) {
          setCoins(data.coins)
          setLive(Boolean(data.live))
          setLoading(false)
          return
        }
      } catch {}
    }
    setLoading(false)
  }

  useEffect(() => {
    void fetchPrices(ids, currency)
    const id = setInterval(() => void fetchPrices(ids, currency), 15000)
    return () => clearInterval(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids.join(','), currency])

  useEffect(() => {
    const q = draft.trim()
    if (!adding || q.length < 1) {
      setSearchResults([])
      return
    }
    const timer = setTimeout(async () => {
      setSearching(true)
      for (const base of getApiCandidates()) {
        try {
          const res = await fetch(`${base}/api/crypto/search?q=${encodeURIComponent(q)}`, {
            cache: 'no-store',
            signal: AbortSignal.timeout(4500),
          })
          if (!res.ok) continue
          const data = await res.json()
          setSearchResults(Array.isArray(data?.results) ? data.results : [])
          break
        } catch {}
      }
      setSearching(false)
    }, 250)
    return () => clearTimeout(timer)
  }, [draft, adding])

  const addCoinId = (coinId: string) => {
    if (!ids.includes(coinId)) {
      set({ cryptoCoins: [...ids, coinId] })
    }
    setDraft('')
    setSearchResults([])
    setAdding(false)
  }

  const removeCoinId = (coinId: string) => {
    if (ids.length <= 1) return
    setCoins((prev) => prev.filter((c) => c.id !== coinId))
    set({ cryptoCoins: ids.filter((c) => c !== coinId) })
  }

  return (
    <Widget className="flex flex-col px-[28px] pb-[24px] pt-[30px]">
      <WidgetHeader
        icon={<TrendingUp />}
        label={live ? `Crypto · ${currency.toUpperCase()} · 15s` : 'Crypto'}
        title="Markets"
        dot={live}
        right={
          <div className="flex items-center gap-[8px]">
            <button
              type="button"
              aria-label="Add crypto coin"
              onClick={() => setAdding((v) => !v)}
              className={cn(
                'flex size-[44px] items-center justify-center rounded-full transition-colors active:scale-95',
                adding ? 'bg-[#46d4bb] text-[#071c18]' : 'bg-white/[0.05] text-white/70 hover:bg-white/10',
              )}
            >
              {adding ? <X className="size-[18px]" /> : <Plus className="size-[18px]" />}
            </button>
            <button
              type="button"
              aria-label="Refresh prices"
              onClick={() => void fetchPrices(ids, currency, true)}
              className="flex size-[44px] items-center justify-center rounded-full bg-white/[0.05] text-white/60 transition-colors hover:bg-white/10 active:scale-95"
            >
              <RotateCcw className="size-[18px]" />
            </button>
          </div>
        }
      />

      {adding && (
        <div className="mt-[14px] rounded-[18px] border border-white/10 bg-[#1a1b21] p-[12px]">
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Search any coin (e.g. Bitcoin, Kaspa, Pepe, Monero)…"
            aria-label="Search cryptocurrency"
            className="h-10 w-full rounded-xl border border-white/10 bg-black/40 px-3 text-sm text-white placeholder:text-white/35"
          />
          {searching && <div className="mt-[8px] px-[4px] text-[12px] text-white/40">Searching…</div>}
          {searchResults.length > 0 && (
            <div className="tc-noscroll mt-[8px] flex max-h-[180px] flex-col gap-[4px] overflow-y-auto">
              {searchResults.map((r) => {
                const added = ids.includes(r.id)
                return (
                  <button
                    key={r.id}
                    type="button"
                    disabled={added}
                    onClick={() => addCoinId(r.id)}
                    className="flex items-center gap-[10px] rounded-[12px] px-[10px] py-[8px] text-left transition-colors hover:bg-white/[0.08] disabled:opacity-40"
                  >
                    {r.thumb && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={r.thumb} alt="" className="size-[24px] rounded-full" />
                    )}
                    <span className="font-bold text-white">{r.symbol}</span>
                    <span className="min-w-0 flex-1 truncate text-[13px] text-white/55">{r.name}</span>
                    <span className="text-[12px] font-semibold text-[#46d4bb]">{added ? 'Added' : '+ Add'}</span>
                  </button>
                )
              })}
            </div>
          )}
        </div>
      )}

      <div className="tc-noscroll mt-3 flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto overscroll-contain">
        {coins.length > 0 ? (
          coins.map((c) => {
            const ch = Number(c.change24h || 0)
            return (
              <div key={c.id} className="group flex min-h-[clamp(48px,8cqh,66px)] flex-1 items-center gap-3 rounded-2xl border border-white/[0.06] bg-white/[0.035] px-3.5 py-2">
                {c.image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={c.image} alt={c.symbol} className="size-[clamp(30px,4cqw,40px)] shrink-0 rounded-full object-cover" />
                ) : (
                  <span className="flex size-[clamp(30px,4cqw,40px)] shrink-0 items-center justify-center rounded-full text-sm font-bold text-black" style={{ background: c.color }}>
                    {c.symbol[0]}
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[clamp(14px,2cqw,20px)] font-bold leading-none">{c.symbol}</div>
                  <div className="mt-1 truncate text-xs text-white/45">{c.name}</div>
                </div>
                <div className="text-right">
                  <div className="tc-mono text-[clamp(14px,2cqw,20px)] font-semibold tabular-nums">{formatCryptoPrice(c.price, c.currencySymbol || '$')}</div>
                  <div className={cn('tc-mono text-xs font-semibold tabular-nums', ch >= 0 ? 'text-[#3fd07a]' : 'text-[#f0504f]')}>
                    {ch >= 0 ? '+' : ''}
                    {ch.toFixed(2)}%
                  </div>
                </div>
                {ids.length > 1 && (
                  <button
                    type="button"
                    aria-label={`Remove ${c.symbol}`}
                    onClick={() => removeCoinId(c.id)}
                    className="ml-[4px] rounded-full p-[6px] text-white/25 transition-colors hover:bg-white/10 hover:text-white/80"
                  >
                    <X className="size-[16px]" />
                  </button>
                )}
              </div>
            )
          })
        ) : (
          <div className="flex flex-1 items-center justify-center rounded-[20px] bg-white/[0.03] text-[16px] text-white/45">
            {loading ? 'Fetching live prices…' : 'Markets unavailable · Tap refresh'}
          </div>
        )}
      </div>
    </Widget>
  )
}
