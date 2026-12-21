'use client'

import { useCallback, useEffect, useState } from 'react'
import { Clipboard, Copy, RefreshCw, Send } from 'lucide-react'
import { Widget, WidgetHeader } from '../../ui'
import { getApiCandidates } from '@/lib/api'

export function ClipboardWidget() {
  const [history, setHistory] = useState<string[]>([])
  const [draft, setDraft] = useState('')
  const [statusIdx, setStatusIdx] = useState<{ idx: number; msg: string } | null>(null)
  const [apiBase, setApiBase] = useState('')

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('tactile-clipboard-history') || '[]')
      if (Array.isArray(saved)) setHistory(saved)
    } catch {}
  }, [])

  const pushHistory = useCallback((text: string) => {
    const clean = text.trim()
    if (!clean) return
    setHistory((prev) => {
      const next = [clean, ...prev.filter((item) => item !== clean)].slice(0, 10)
      try {
        localStorage.setItem('tactile-clipboard-history', JSON.stringify(next))
      } catch {}
      return next
    })
  }, [])

  const fetchPcClipboard = useCallback(async () => {
    for (const base of getApiCandidates()) {
      try {
        const res = await fetch(`${base}/api/clipboard`, { cache: 'no-store', signal: AbortSignal.timeout(4000) })
        if (!res.ok) continue
        setApiBase(base)
        const data = await res.json()
        if (typeof data.text === 'string' && data.text.trim()) pushHistory(data.text)
        return
      } catch {}
    }
  }, [pushHistory])

  useEffect(() => {
    void fetchPcClipboard()
    const id = setInterval(() => void fetchPcClipboard(), 5000)
    return () => clearInterval(id)
  }, [fetchPcClipboard])

  const pasteOnWindows = async (value: string, idx: number) => {
    setStatusIdx({ idx, msg: 'Pasting…' })
    let ok = false
    const candidates = [...new Set([...(apiBase ? [apiBase] : []), ...getApiCandidates()])]
    for (const base of candidates) {
      try {
        const res = await fetch(`${base}/api/clipboard/paste`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: value }),
          signal: AbortSignal.timeout(4000),
        })
        if (res.ok) {
          ok = true
          break
        }
      } catch {}
    }
    setStatusIdx({ idx, msg: ok ? 'Pasted to PC!' : 'Failed' })
    window.setTimeout(() => setStatusIdx(null), 1300)
  }

  const copyLocal = async (value: string, idx: number) => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable')
      await navigator.clipboard.writeText(value)
      setStatusIdx({ idx, msg: 'Copied' })
    } catch {
      setStatusIdx({ idx, msg: 'Use HTTPS or PC Paste' })
    }
    window.setTimeout(() => setStatusIdx(null), 1300)
  }

  return (
    <Widget className="flex flex-col px-[28px] pb-[24px] pt-[28px]">
      <WidgetHeader
        icon={<Clipboard />}
        label="TAP TO PASTE ON WINDOWS"
        title="Clipboard"
        right={
          <button
            type="button"
            aria-label="Sync PC clipboard"
            onClick={() => void fetchPcClipboard()}
            className="flex size-[44px] items-center justify-center rounded-full bg-white/[0.06] text-white/70 hover:bg-white/[0.12]"
          >
            <RefreshCw className="size-[18px]" />
          </button>
        }
      />
      <form
        onSubmit={(e) => {
          e.preventDefault()
          const val = draft.trim()
          if (!val) return
          pushHistory(val)
          void pasteOnWindows(val, 0)
          setDraft('')
        }}
        className="mt-[16px] flex items-center gap-[8px] rounded-[16px] bg-[#1b1c22] p-[8px]"
      >
        <input
          aria-label="Text to paste into Windows"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Type & paste directly into Windows…"
          className="min-w-0 flex-1 bg-transparent px-2.5 text-sm text-white placeholder:text-white/35"
        />
        <button
          type="submit"
          className="flex h-[38px] shrink-0 items-center gap-[6px] rounded-[11px] bg-[#d9ae54] px-[12px] text-[13px] font-bold text-[#1a1406]"
          aria-label="Paste on Windows"
        >
          <Send className="size-[14px]" />
          Paste
        </button>
      </form>
      <div className="tc-noscroll mt-[12px] flex min-h-0 flex-1 flex-col gap-[10px] overflow-y-auto">
        {history.length > 0 ? (
          history.map((value, index) => (
            <div
              key={`${index}-${value.slice(0, 20)}`}
              className="group flex shrink-0 items-center gap-[12px] rounded-[16px] bg-[#1b1c22] px-[16px] py-[12px] transition-colors hover:bg-[#24262d]"
            >
              <button
                type="button"
                onClick={() => void pasteOnWindows(value, index)}
                className="flex min-w-0 flex-1 items-center gap-[14px] text-left"
              >
                <span className="grid size-[36px] shrink-0 place-items-center rounded-[10px] bg-white/[0.06] text-[13px] font-bold text-white/55">
                  {index + 1}
                </span>
                <span className="min-w-0 flex-1 truncate text-[16px] text-white/90">{value}</span>
                <span className="shrink-0 rounded-[9px] bg-[#d9ae54]/15 px-[10px] py-[5px] text-[12px] font-semibold text-[#d9ae54]">
                  {statusIdx?.idx === index ? statusIdx.msg : 'Paste'}
                </span>
              </button>
              <button
                type="button"
                title="Copy locally"
                onClick={() => copyLocal(value, index)}
                className="flex size-[32px] shrink-0 items-center justify-center rounded-[9px] text-white/30 hover:bg-white/[0.08] hover:text-white/80"
              >
                <Copy className="size-[15px]" />
              </button>
            </div>
          ))
        ) : (
          <div className="flex flex-1 items-center justify-center rounded-[16px] bg-[#1b1c22] text-[15px] text-white/40">
            Copy anything on PC or type above to paste
          </div>
        )}
      </div>
    </Widget>
  )
}
