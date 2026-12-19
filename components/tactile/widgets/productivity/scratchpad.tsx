'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, Copy, Eraser, Plus, StickyNote, Trash2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useDevice, type ScratchpadNote } from '../../store'
import { Widget } from '../../ui'

const NOTE_COLORS = ['#f59e0b', '#2fc4a8', '#38bdf8', '#a78bfa', '#fb7185'] as const

const DEFAULT_NOTES: ScratchpadNote[] = [
  {
    id: 'note-1',
    text: 'Welcome to Scratchpad\n\nJot down notes, snippets, or reminders — synced live across your devices.',
    color: '#f59e0b',
    updatedAt: 1,
  },
]

function noteTitle(text: string, idx: number) {
  const firstLine = text.split(/\r?\n/).find((l) => l.trim().length > 0)?.trim()
  if (!firstLine) return `Note ${idx + 1}`
  return firstLine.length > 18 ? `${firstLine.slice(0, 17)}…` : firstLine
}

export function ScratchpadWidget() {
  const device = useDevice()
  const notes = useMemo(
    () => (device.scratchpadNotes && device.scratchpadNotes.length > 0 ? device.scratchpadNotes : DEFAULT_NOTES),
    [device.scratchpadNotes],
  )
  const activeId = useMemo(() => {
    if (device.scratchpadActiveId && notes.some((n) => n.id === device.scratchpadActiveId)) {
      return device.scratchpadActiveId
    }
    return notes[0].id
  }, [device.scratchpadActiveId, notes])

  const activeNote = useMemo(() => notes.find((n) => n.id === activeId) || notes[0], [notes, activeId])

  const [draft, setDraft] = useState(activeNote.text)
  const [copied, setCopied] = useState(false)
  const syncTimerRef = useRef<number | null>(null)
  const lastLocalEditRef = useRef(0)

  // Keep local textarea synced when switching notes or receiving remote SSE updates
  useEffect(() => {
    if (Date.now() - lastLocalEditRef.current < 400) return
    setDraft(activeNote.text)
  }, [activeNote.id, activeNote.text])

  useEffect(() => {
    return () => {
      if (syncTimerRef.current !== null) window.clearTimeout(syncTimerRef.current)
    }
  }, [])

  const commitNotes = (nextNotes: ScratchpadNote[], nextActiveId?: string) => {
    device.set({
      scratchpadNotes: nextNotes,
      ...(nextActiveId ? { scratchpadActiveId: nextActiveId } : {}),
    })
  }

  const clearPendingSync = () => {
    if (syncTimerRef.current !== null) {
      window.clearTimeout(syncTimerRef.current)
      syncTimerRef.current = null
    }
  }

  const handleTextChange = (value: string) => {
    setDraft(value)
    lastLocalEditRef.current = Date.now()
    clearPendingSync()
    const targetId = activeNote.id
    syncTimerRef.current = window.setTimeout(() => {
      syncTimerRef.current = null
      const next = notes.map((n) =>
        n.id === targetId ? { ...n, text: value, updatedAt: Date.now() } : n,
      )
      commitNotes(next, targetId)
    }, 220)
  }

  const addNote = () => {
    clearPendingSync()
    const color = NOTE_COLORS[notes.length % NOTE_COLORS.length]
    const created: ScratchpadNote = {
      id: `note-${Date.now()}`,
      text: '',
      color,
      updatedAt: Date.now(),
    }
    const baseNotes = notes.map((n) => (n.id === activeNote.id ? { ...n, text: draft, updatedAt: Date.now() } : n))
    const next = [...baseNotes, created].slice(-10)
    setDraft('')
    commitNotes(next, created.id)
  }

  const deleteActiveNote = () => {
    clearPendingSync()
    if (notes.length <= 1) {
      setDraft('')
      commitNotes([{ ...activeNote, text: '', updatedAt: Date.now() }], activeNote.id)
      return
    }
    const remaining = notes.filter((n) => n.id !== activeNote.id)
    const fallback = remaining[Math.max(0, remaining.length - 1)]
    setDraft(fallback.text)
    commitNotes(remaining, fallback.id)
  }

  const setColor = (color: string) => {
    clearPendingSync()
    const next = notes.map((n) =>
      n.id === activeNote.id ? { ...n, text: draft, color, updatedAt: Date.now() } : n,
    )
    commitNotes(next)
  }

  const copyNote = async () => {
    try {
      await navigator.clipboard.writeText(draft)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    } catch {
      // ignore clipboard errors in restricted contexts
    }
  }

  const stats = useMemo(() => {
    const trimmed = draft.trim()
    const words = trimmed ? trimmed.split(/\s+/).length : 0
    return { chars: draft.length, words }
  }, [draft])

  return (
    <Widget
      className="flex flex-col overflow-hidden bg-[#12141c] p-[clamp(14px,1.5cqw,20px)]"
      style={{ backgroundImage: `radial-gradient(circle at 85% 12%, ${activeNote.color}1e, transparent 55%)` }}
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 pb-2.5 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <div
            className="w-7 h-7 rounded-lg border flex items-center justify-center shrink-0"
            style={{
              backgroundColor: `${activeNote.color}20`,
              borderColor: `${activeNote.color}45`,
            }}
          >
            <StickyNote className="w-3.5 h-3.5" style={{ color: activeNote.color }} />
          </div>
          <span className="text-[13px] font-semibold text-white truncate">Scratchpad</span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <div className="flex items-center gap-1 mr-1">
            {NOTE_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setColor(c)}
                title="Note color"
                className={cn(
                  'w-3 h-3 rounded-full transition-transform',
                  activeNote.color === c ? 'scale-125 ring-2 ring-white/70' : 'opacity-65 hover:opacity-100',
                )}
                style={{ backgroundColor: c }}
              />
            ))}
          </div>
          <button
            type="button"
            onClick={copyNote}
            title="Copy note"
            className="p-1.5 rounded-full bg-white/[0.05] text-white/65 hover:text-white transition-colors"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-[#3fd07a]" /> : <Copy className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={deleteActiveNote}
            title={notes.length > 1 ? 'Delete note' : 'Clear note'}
            className="p-1.5 rounded-full bg-white/[0.05] text-white/65 hover:text-[#f0504f] transition-colors"
          >
            {notes.length > 1 ? <Trash2 className="w-3.5 h-3.5" /> : <Eraser className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={addNote}
            title="New sticky note"
            className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-[10px] font-semibold text-white transition-colors"
          >
            <Plus className="w-3 h-3" />
            <span>New</span>
          </button>
        </div>
      </div>

      <div className="flex-1 flex flex-col gap-2.5 min-h-0">
        {/* Sticky note tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 shrink-0">
          {notes.map((note, idx) => {
            const isActive = note.id === activeNote.id
            return (
              <button
                key={note.id}
                type="button"
                onClick={() => {
                  setDraft(note.text)
                  device.set({ scratchpadActiveId: note.id })
                }}
                className={cn(
                  'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium shrink-0 transition-all border',
                  isActive
                    ? 'bg-white/[0.1] text-white border-white/[0.14]'
                    : 'bg-white/[0.03] text-white/55 border-transparent hover:bg-white/[0.06] hover:text-white/80',
                )}
              >
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: note.color }}
                />
                <span>{noteTitle(note.text, idx)}</span>
              </button>
            )
          })}
        </div>

        {/* Note Editor Surface */}
        <div
          className="flex-1 min-h-0 flex flex-col rounded-xl border p-3 transition-colors"
          style={{
            backgroundColor: `${activeNote.color}12`,
            borderColor: `${activeNote.color}30`,
          }}
        >
          <textarea
            aria-label="Scratchpad notes"
            value={draft}
            onChange={(e) => handleTextChange(e.target.value)}
            placeholder="Jot something down… syncs across your desktop & kiosk."
            spellCheck={false}
            className="flex-1 w-full min-h-0 resize-none bg-transparent text-[13px] leading-relaxed text-white/90 placeholder:text-white/35"
          />
          <div className="flex items-center justify-between pt-2 mt-1 border-t border-white/[0.06] text-[10px] text-white/45 shrink-0">
            <span className="tabular-nums">
              {stats.words} {stats.words === 1 ? 'word' : 'words'} · {stats.chars} chars
            </span>
            <span>Live synced</span>
          </div>
        </div>
      </div>
    </Widget>
  )
}
