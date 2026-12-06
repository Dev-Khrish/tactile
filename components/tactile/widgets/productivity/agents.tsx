'use client'

import { useState } from 'react'
import { Bot } from 'lucide-react'
import { Widget, WidgetHeader } from '../../ui'

export function AgentsWidget() {
  const [answered, setAnswered] = useState<null | 'allow' | 'deny'>(null)
  const [reply, setReply] = useState('')
  return (
    <Widget className="flex flex-col p-[clamp(14px,2cqw,24px)]">
      <WidgetHeader
        icon={<Bot />}
        label="Agents"
        title={<span className="text-[22px]">{answered ? '0' : '1'} needs you · 1 working · 1 done</span>}
      />
      <div className="tc-noscroll mt-[16px] flex min-h-0 flex-1 flex-col gap-[10px] overflow-y-auto">
        {!answered && (
          <div className="shrink-0 rounded-[20px] border border-[#f2b53a]/45 bg-[#2a2210] p-[16px]">
            <div className="text-[14px] text-white/55">portfolio-site wants to run</div>
            <div className="text-[14px] text-white/45">Push the mobile hero fix to main</div>
            <div className="tc-mono mt-[6px] truncate text-[20px] font-bold">git push origin main</div>
            <div className="mt-[12px] flex flex-wrap items-center gap-[8px]">
              <input
                value={reply}
                onChange={(e) => setReply(e.target.value)}
                placeholder="Type what to do instead, then Deny"
                aria-label="Reply to agent"
                className="h-[46px] min-w-[180px] flex-1 rounded-[14px] bg-black/30 px-[14px] text-[15px] outline-none placeholder:text-white/30"
              />
              <button type="button" className="h-[46px] shrink-0 whitespace-nowrap rounded-[14px] bg-white/[0.06] px-[18px] text-[15px] font-semibold text-white/70">
                Edit
              </button>
              <button
                type="button"
                onClick={() => setAnswered('deny')}
                className="h-[46px] shrink-0 whitespace-nowrap rounded-[14px] bg-white/[0.08] px-[18px] text-[15px] font-semibold"
              >
                Deny
              </button>
              <button
                type="button"
                onClick={() => setAnswered('allow')}
                className="h-[46px] shrink-0 whitespace-nowrap rounded-[14px] bg-[#46d4bb] px-[22px] text-[15px] font-bold text-[#06201b]"
              >
                Allow
              </button>
            </div>
          </div>
        )}
        {[
          { n: 'portfolio-site', s: answered ? (answered === 'allow' ? 'Pushed to main' : 'Denied') : 'Needs you · Bash · git push origin main', t: 'just now', c: answered ? '#8b8d94' : '#f2b53a' },
          { n: 'stream-overlay', s: 'Done · The sub goal bar is live, and all 24 tests pass.', t: '3m ago', c: '#3fd07a' },
          { n: 'clip-bot', s: 'Agent · Write tests for !clip', t: 'just now', c: '#f2812f' },
        ].map((r) => (
          <div key={r.n} className="flex items-center gap-[14px] rounded-[18px] bg-white/[0.04] px-[20px] py-[16px]">
            <span className="size-[10px] rounded-full" style={{ background: r.c }} />
            <div className="min-w-0 flex-1 text-[18px]">
              <span className="font-bold" style={{ color: r.c }}>
                {r.n}
              </span>{' '}
              <span className="text-white/60">{r.s}</span>
            </div>
            <span className="text-[14px] text-white/30">{r.t}</span>
          </div>
        ))}
      </div>
    </Widget>
  )
}
