'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, Monitor, Newspaper, RefreshCw } from 'lucide-react'
import { Widget, WidgetHeader } from '../../ui'
import { useDevice } from '../../store'
import { cn } from '@/lib/utils'
import { getApiCandidates } from '@/lib/api'

type NewsStory = {
  id: string
  title: string
  url: string
  summary?: string
  source: string
  category: string
  publishedAt: number
}

function relativeTime(ts: number): string {
  const mins = Math.max(1, Math.floor((Date.now() - ts) / 60000))
  if (mins < 60) return `${mins}m ago`
  const hrs = Math.floor(mins / 60)
  if (hrs < 24) return `${hrs}h ago`
  return `${Math.floor(hrs / 24)}d ago`
}

const NEWS_CATEGORIES = ['All', 'World', 'Tech', 'Business', 'Science'] as const

export function NewsWidget() {
  const device = useDevice()
  const [stories, setStories] = useState<NewsStory[]>([])
  const [loading, setLoading] = useState(true)
  const category = (NEWS_CATEGORIES.includes(device.newsState?.category as (typeof NEWS_CATEGORIES)[number])
    ? device.newsState!.category
    : 'All') as (typeof NEWS_CATEGORIES)[number]
  const selectedId = device.newsState?.selectedId ?? null
  const selected = useMemo(() => stories.find((s) => s.id === selectedId) ?? null, [stories, selectedId])
  const setNewsState = (patch: Partial<{ category: string; selectedId: string | null }>) =>
    device.set({ newsState: { category, selectedId, ...patch } })
  const [visibleCount, setVisibleCount] = useState(14)
  const [embedNonce, setEmbedNonce] = useState(0)
  const [openStatus, setOpenStatus] = useState<string | null>(null)
  const [apiBase, setApiBase] = useState('')
  const scrollRef = useRef<HTMLDivElement>(null)

  const refresh = useCallback(async (force = false) => {
    setLoading(true)
    for (const base of getApiCandidates()) {
      try {
        const res = await fetch(`${base}/api/news${force ? '?refresh=1' : ''}`, {
          cache: 'no-store',
          signal: AbortSignal.timeout(7000),
        })
        if (!res.ok) continue
        setApiBase(base)
        const data = await res.json()
        if (Array.isArray(data.stories)) setStories(data.stories)
        setLoading(false)
        return
      } catch {}
    }
    setLoading(false)
  }, [])

  useEffect(() => {
    void refresh(false)
    const id = setInterval(() => void refresh(false), 10_000)
    return () => clearInterval(id)
  }, [refresh])

  const filtered = useMemo(
    () => (category === 'All' ? stories : stories.filter((s) => s.category === category)),
    [stories, category],
  )
  const visibleStories = filtered.slice(0, visibleCount)

  const handleScroll = () => {
    const el = scrollRef.current
    if (!el) return
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 120) {
      setVisibleCount((c) => Math.min(filtered.length, c + 12))
    }
  }

  const openOnWindows = async (url: string) => {
    setOpenStatus('Opening…')
    const bases = apiBase ? [apiBase, ...getApiCandidates().filter((b) => b !== apiBase)] : getApiCandidates()
    for (const base of bases) {
      try {
        const res = await fetch(`${base}/api/open-url`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url }),
        })
        if (res.ok) {
          setOpenStatus('Opened on PC!')
          window.setTimeout(() => setOpenStatus(null), 2000)
          return
        }
      } catch {}
    }
    setOpenStatus('Could not open')
    window.setTimeout(() => setOpenStatus(null), 2000)
  }

  if (selected) {
    const embedBase = apiBase || getApiCandidates()[0] || ''
    const embedUrl = `${embedBase}/api/news/embed?url=${encodeURIComponent(selected.url)}&r=${embedNonce}`
    return (
      <Widget className="flex flex-col px-[22px] pb-[20px] pt-[22px]">
        <div className="flex items-center justify-between gap-[8px]">
          <button
            type="button"
            onClick={() => {
              setNewsState({ selectedId: null })
              setOpenStatus(null)
            }}
            className="flex shrink-0 items-center gap-[6px] rounded-full bg-white/[0.08] px-[14px] py-[8px] text-[14px] font-semibold text-white hover:bg-white/[0.16]"
          >
            <ArrowLeft className="size-[16px]" />
            Back
          </button>
          <span className="min-w-0 truncate rounded-full bg-[#ff884d]/15 px-[12px] py-[5px] text-[12px] font-bold text-[#ff884d]">
            {selected.source} · {relativeTime(selected.publishedAt)}
          </span>
          <div className="flex shrink-0 items-center gap-[8px]">
            <button
              type="button"
              aria-label="Refresh article"
              onClick={() => setEmbedNonce((n) => n + 1)}
              className="flex size-[36px] items-center justify-center rounded-full bg-white/[0.08] text-white/80 hover:bg-white/[0.16]"
            >
              <RefreshCw className="size-[16px]" />
            </button>
            <button
              type="button"
              onClick={() => void openOnWindows(selected.url)}
              className="flex items-center gap-[6px] rounded-full bg-[#ff884d] px-[14px] py-[8px] text-[13px] font-bold text-[#1c0c04] active:scale-[0.97]"
            >
              <Monitor className="size-[15px]" />
              {openStatus || 'Open on PC'}
            </button>
          </div>
        </div>

        <iframe
          key={`${selected.url}-${embedNonce}`}
          src={embedUrl}
          title={selected.title}
          sandbox="allow-same-origin"
          className="mt-[14px] min-h-0 w-full flex-1 rounded-[18px] border border-white/10 bg-[#14151a]"
        />
      </Widget>
    )
  }

  return (
    <Widget className="flex flex-col px-[28px] pb-[24px] pt-[28px]">
      <WidgetHeader
        icon={<Newspaper />}
        label=""
        title="News"
        right={
          <button
            type="button"
            aria-label="Refresh News"
            onClick={() => void refresh(true)}
            className="flex size-[44px] items-center justify-center rounded-full bg-white/[0.06] text-white/70 hover:bg-white/[0.12]"
          >
            <RefreshCw className={`size-[18px] ${loading ? 'animate-spin' : ''}`} />
          </button>
        }
      />
      <div className="tc-noscroll mt-[14px] flex items-center gap-[8px] overflow-x-auto">
        {NEWS_CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => {
              setNewsState({ category: cat })
              setVisibleCount(14)
            }}
            className={cn(
              'shrink-0 rounded-full px-[14px] py-[6px] text-[13px] font-semibold transition-colors',
              category === cat ? 'bg-[#ff884d] text-[#1c0c04]' : 'bg-white/[0.06] text-white/60 hover:bg-white/[0.12]',
            )}
          >
            {cat}
          </button>
        ))}
        <span className="ml-auto shrink-0 text-[12px] text-white/35">{filtered.length}</span>
      </div>

      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="tc-noscroll mt-[12px] flex min-h-0 flex-1 flex-col gap-[10px] overflow-y-auto"
      >
        {visibleStories.length > 0 ? (
          visibleStories.map((story) => (
            <button
              key={story.id}
              type="button"
              onClick={() => {
                setNewsState({ selectedId: story.id })
                setOpenStatus(null)
              }}
              className="group flex shrink-0 flex-col gap-[6px] rounded-[18px] bg-[#1b1c22] px-[18px] py-[14px] text-left transition-colors hover:bg-[#24262d]"
            >
              <div className="flex items-center justify-between gap-[10px]">
                <span className="rounded-full bg-[#ff884d]/15 px-[10px] py-[3px] text-[11px] font-bold text-[#ff884d]">
                  {story.source}
                </span>
                <span className="text-[12px] text-white/40">{relativeTime(story.publishedAt)}</span>
              </div>
              <div className="line-clamp-2 text-[17px] font-semibold leading-snug text-white group-hover:text-[#ff884d]">
                {story.title}
              </div>
            </button>
          ))
        ) : (
          <div className="flex flex-1 items-center justify-center rounded-[18px] bg-[#1b1c22] text-[16px] text-white/45">
            {loading ? 'Fetching latest news…' : 'Could not load news'}
          </div>
        )}
      </div>
    </Widget>
  )
}
