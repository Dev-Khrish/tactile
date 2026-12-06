'use client'

import { useEffect, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, CornerDownLeft, RotateCcw, SlidersHorizontal } from 'lucide-react'
import { Widget } from '../../ui'

type Line = { id: number; node: React.ReactNode }

const ORANGE = '#e8825a'

function Welcome() {
  return (
    <div>
      <div>
        <span style={{ color: ORANGE }}>✻</span> Welcome to <b>Claude Code</b>
      </div>
      <div className="pl-[34px] text-white/40">cwd: C:\dev\stream-overlay</div>
    </div>
  )
}

function Prompt({ text }: { text: string }) {
  return (
    <div>
      <span className="text-white/40">&gt;</span> {text}
    </div>
  )
}

const SCRIPT: React.ReactNode[] = [
  <div key="a">
    <span style={{ color: ORANGE }}>●</span> I&apos;ll add a sub goal bar. Reading the overlay.
  </div>,
  <div key="b">
    <span className="text-[#3fd07a]">●</span> <b>Read</b>(src/overlay.tsx)
    <div className="pl-[34px] text-white/40">⎿ Read 142 lines</div>
  </div>,
  <div key="c">
    <span className="text-[#3fd07a]">●</span> <b>Update</b>(src/overlay.tsx)
    <div className="pl-[34px] text-white/40">⎿ 18 additions</div>
    <div className="pl-[34px] text-[#3fd07a]">+ &lt;SubGoal current={'{82}'} goal={'{100}'} /&gt;</div>
  </div>,
  <div key="d">
    <span className="text-[#3fd07a]">●</span> <b>Bash</b>(npm test)
    <div className="pl-[34px] text-[#3fd07a]">⎿ ✓ 24 tests passed</div>
  </div>,
  <div key="e">
    <span style={{ color: ORANGE }}>●</span> Done. The sub goal bar is live, and all 24 tests pass.
  </div>,
]

export function ClaudeWidget() {
  const id = useRef(10)
  const [lines, setLines] = useState<Line[]>([
    { id: 1, node: <Welcome /> },
    { id: 2, node: <Prompt text="add a sub goal bar to my stream overlay" /> },
  ])
  const [step, setStep] = useState(0)
  const [thinking, setThinking] = useState(true)
  const [seconds, setSeconds] = useState(1)
  const [draft, setDraft] = useState('')
  const endRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!thinking) return
    const t = setInterval(() => setSeconds((s) => s + 1), 1000)
    return () => clearInterval(t)
  }, [thinking])

  useEffect(() => {
    if (!thinking) return
    if (step >= SCRIPT.length) {
      setThinking(false)
      return
    }
    const t = setTimeout(() => {
      const node = SCRIPT[step]
      setLines((l) => [...l, { id: id.current++, node }])
      setStep((s) => s + 1)
    }, step === 0 ? 2200 : 2000)
    return () => clearTimeout(t)
  }, [step, thinking])

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' })
  }, [lines, thinking])

  const run = (cmd: string) => {
    const text = cmd.trim()
    if (!text) return
    setLines((l) => [...l, { id: id.current++, node: <Prompt text={text} /> }])
    setDraft('')
    setThinking(true)
    setSeconds(1)
    setStep(SCRIPT.length - 2)
  }

  const key = (label: React.ReactNode, onClick?: () => void, danger?: boolean, aria?: string) => (
    <button
      type="button"
      aria-label={aria}
      onClick={onClick}
      className={
        'flex h-[40px] min-w-[44px] shrink-0 whitespace-nowrap items-center justify-center rounded-[11px] px-[11px] text-[14px] font-medium transition-colors active:bg-white/20 ' +
        (danger ? 'bg-[#4a1f27] text-[#ff6b7a]' : 'bg-white/[0.07] text-white/80')
      }
    >
      {label}
    </button>
  )

  return (
    <Widget className="tc-mono flex flex-col bg-[#0f1015] p-[clamp(14px,2cqw,26px)] text-[clamp(14px,1.7cqw,22px)] leading-[1.5]">
      <div className="tc-noscroll flex min-h-0 flex-1 flex-col gap-[10px] overflow-y-auto">
        {lines.map((l) => (
          <div key={l.id} style={{ animation: 'tc-msg-in 300ms ease' }}>
            {l.node}
          </div>
        ))}
        {thinking && (
          <div>
            <span style={{ color: ORANGE }}>✻</span> Thinking… <span className="text-white/40">({seconds}s · esc to interrupt)</span>
          </div>
        )}
        <div className="mt-[4px] rounded-[10px] border border-dashed border-white/35 px-[16px] py-[8px]">
          <form
            onSubmit={(e) => {
              e.preventDefault()
              run(draft)
            }}
            className="flex items-center gap-[10px]"
          >
            <span className="text-white/60">&gt;</span>
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              aria-label="Claude Code prompt"
              className="tc-mono min-w-0 flex-1 bg-transparent outline-none"
            />
          </form>
        </div>
        <div ref={endRef} />
      </div>

      <div className="mt-[10px] flex h-[40px] shrink-0 items-center rounded-[12px] bg-white/[0.05] px-[14px] text-[14px] text-white/35 font-sans">
        Tap here, then type a command
      </div>
      <div className="mt-[8px] flex shrink-0 flex-wrap gap-[6px] font-sans">
        {key('Esc', () => setThinking(false))}
        {key('Tab')}
        {key(<ArrowUp className="size-[22px]" />, undefined, false, 'Up')}
        {key(<ArrowDown className="size-[22px]" />, undefined, false, 'Down')}
        {key(<CornerDownLeft className="size-[22px]" />, () => run(draft), false, 'Enter')}
        {key('Ctrl C', () => setThinking(false), true)}
        {key(<RotateCcw className="size-[22px]" />, () => {
          setLines([{ id: id.current++, node: <Welcome /> }])
          setThinking(false)
        }, false, 'Reset')}
        {key(<SlidersHorizontal className="size-[22px]" />, undefined, false, 'Options')}
      </div>
    </Widget>
  )
}
