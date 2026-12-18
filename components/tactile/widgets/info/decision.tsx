'use client'

import { useState } from 'react'
import { Dices, Pencil, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Pressable, Widget, WidgetHeader } from '../../ui'
import { useDevice } from '../../store'

const DECISION_PRESETS = [
  { label: 'Stream', title: 'What should I play?', options: ['Ranked', 'Just chatting', 'Co-op night', 'Horror game'] },
  { label: 'Coin', title: 'Coin Flip', options: ['Heads', 'Tails'] },
  { label: 'Dice', title: 'Roll a Die', options: ['1', '2', '3', '4', '5', '6'] },
  { label: 'Yes / No', title: 'Should I do it?', options: ['Yes', 'No'] },
]

function playRollTone(final: boolean) {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    if (!AudioCtx) return
    const ctx = new AudioCtx()
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.value = final ? 784 : 420
    gain.gain.setValueAtTime(0.001, ctx.currentTime)
    gain.gain.exponentialRampToValueAtTime(final ? 0.09 : 0.04, ctx.currentTime + 0.01)
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + (final ? 0.25 : 0.05))
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start()
    osc.stop(ctx.currentTime + 0.28)
    setTimeout(() => void ctx.close(), 350)
  } catch {}
}

export function DecisionWidget() {
  const device = useDevice()
  const ds = device.decisionState ?? {
    title: 'What should I play?',
    options: ['Ranked', 'Just chatting', 'Co-op night', 'Horror game'],
    pick: null,
    seq: 0,
  }
  const setDecision = (patch: Partial<typeof ds>) => device.set({ decisionState: { ...ds, ...patch } })

  const [rollingPick, setRollingPick] = useState<number | null>(null)
  const [spinning, setSpinning] = useState(false)
  const [editing, setEditing] = useState(false)
  const [newOpt, setNewOpt] = useState('')

  const activePick = spinning ? rollingPick : ds.pick

  const roll = () => {
    if (spinning || ds.options.length === 0) return
    setSpinning(true)
    let n = 0
    const id = setInterval(() => {
      const idx = Math.floor(Math.random() * ds.options.length)
      setRollingPick(idx)
      playRollTone(false)
      if (++n > 14) {
        clearInterval(id)
        const finalIdx = Math.floor(Math.random() * ds.options.length)
        setRollingPick(null)
        setSpinning(false)
        playRollTone(true)
        setDecision({ pick: finalIdx, seq: ds.seq + 1 })
      }
    }, 85)
  }

  const addOption = () => {
    const val = newOpt.trim()
    if (!val || ds.options.length >= 8) return
    setDecision({ options: [...ds.options, val], pick: null })
    setNewOpt('')
  }

  const removeOption = (idx: number) => {
    if (ds.options.length <= 2) return
    setDecision({ options: ds.options.filter((_, i) => i !== idx), pick: null })
  }

  return (
    <Widget className="flex flex-col px-[28px] pb-[24px] pt-[28px]">
      <WidgetHeader
        icon={<Dices />}
        label="Decision"
        title={ds.title || 'Decision'}
        right={
          <button
            type="button"
            aria-label={editing ? 'Done editing' : 'Edit options'}
            onClick={() => setEditing((v) => !v)}
            className={cn(
              'flex size-[42px] items-center justify-center rounded-full transition-colors',
              editing ? 'bg-[#46d4bb] text-[#071c18]' : 'bg-white/[0.06] text-white/75 hover:bg-white/[0.12]',
            )}
          >
            {editing ? <X className="size-[18px]" /> : <Pencil className="size-[18px]" />}
          </button>
        }
      />

      {editing ? (
        <div className="mt-[14px] flex min-h-0 flex-1 flex-col gap-[10px] rounded-[20px] bg-[#1b1c22] p-[16px]">
          <div className="flex flex-wrap gap-[6px]">
            {DECISION_PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => setDecision({ title: p.title, options: p.options, pick: null })}
                className="rounded-full bg-white/[0.07] px-[12px] py-[5px] text-[12px] font-semibold text-white/80 hover:bg-white/[0.15]"
              >
                {p.label}
              </button>
            ))}
          </div>
          <input
            aria-label="Decision question"
            value={ds.title}
            onChange={(e) => setDecision({ title: e.target.value })}
            placeholder="Question title…"
            className="h-9 rounded-xl border border-white/10 bg-black/35 px-3 text-sm font-semibold text-white"
          />
          <form
            onSubmit={(e) => {
              e.preventDefault()
              addOption()
            }}
            className="flex gap-[8px]"
          >
            <input
              aria-label="New decision option"
              value={newOpt}
              onChange={(e) => setNewOpt(e.target.value)}
              placeholder="Add option (max 8)…"
              className="h-9 min-w-0 flex-1 rounded-xl border border-white/10 bg-black/35 px-3 text-sm text-white"
            />
            <button type="submit" className="rounded-[10px] bg-[#46d4bb] px-[14px] text-[13px] font-bold text-[#071c18]">
              Add
            </button>
          </form>
          <div className="tc-noscroll flex min-h-0 flex-1 flex-wrap content-start gap-[8px] overflow-y-auto">
            {ds.options.map((o, i) => (
              <span
                key={`${o}-${i}`}
                className="flex items-center gap-[6px] rounded-full bg-white/[0.07] px-[12px] py-[6px] text-[13px] font-semibold"
              >
                {o}
                {ds.options.length > 2 && (
                  <button type="button" onClick={() => removeOption(i)} className="text-white/45 hover:text-[#f0504f]">
                    <X className="size-[13px]" />
                  </button>
                )}
              </span>
            ))}
          </div>
        </div>
      ) : (
        <>
          <div className="mt-[20px] grid min-h-0 flex-1 grid-cols-2 gap-[10px]">
            {ds.options.map((o, i) => (
              <div
                key={`${o}-${i}`}
                className={cn(
                  'flex items-center justify-center rounded-[20px] bg-[#1b1c22] px-[12px] text-center font-bold transition-all',
                  ds.options.length > 4 ? 'text-[19px]' : 'text-[24px]',
                  activePick === i && 'scale-[1.02] bg-[#f2b53a] text-black shadow-[0_0_24px_rgba(242,181,58,0.28)]',
                )}
              >
                <span className="line-clamp-2">{o}</span>
              </div>
            ))}
          </div>
          <Pressable
            onPress={roll}
            label="Roll"
            className="mt-[14px] flex h-[72px] items-center justify-center rounded-[20px] bg-white text-[22px] font-bold text-black"
          >
            {spinning ? 'Rolling…' : 'Decide for me'}
          </Pressable>
        </>
      )}
    </Widget>
  )
}
