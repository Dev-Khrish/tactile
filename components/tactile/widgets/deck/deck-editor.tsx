'use client'

import { useEffect, useState } from 'react'
import { Copy, Gamepad2, Image as ImageIcon, Monitor, Plus, Sparkles, Trash2, X } from 'lucide-react'
import {
  DECK_ACTIONS,
  DECK_COLORS,
  DECK_ICON_NAMES,
  DECK_ICONS,
  GAME_PRESETS,
  makeSlotId,
  PRESET_GROUPS,
  type DeckActionType,
  type DeckMacroStep,
  type DeckSlot,
} from './deck-config'
import { cn } from '@/lib/utils'

type Tab = 'presets' | 'apps' | 'games' | 'customize'

export function DeckSlotModal({
  slotIndex,
  initialSlot,
  onSave,
  onDelete,
  onDuplicate,
  onClose,
}: {
  slotIndex: number
  initialSlot: DeckSlot | null
  onSave: (slot: DeckSlot) => void
  onDelete?: () => void
  onDuplicate?: () => void
  onClose: () => void
}) {
  const isNew = !initialSlot
  const [tab, setTab] = useState<Tab>(isNew ? 'presets' : 'customize')
  const [kind, setKind] = useState<'action' | 'game'>(initialSlot?.kind ?? 'action')
  const [label, setLabel] = useState(initialSlot?.label ?? 'New Key')
  const [color, setColor] = useState(initialSlot?.kind === 'action' ? initialSlot.color : '#46d4bb')
  const [iconName, setIconName] = useState(initialSlot?.kind === 'action' ? initialSlot.iconName : 'Sparkles')
  const [action, setAction] = useState<DeckActionType>(initialSlot?.kind === 'action' ? initialSlot.action : 'custom')
  const [payload, setPayload] = useState(initialSlot?.kind === 'action' ? initialSlot.payload ?? '' : '')
  const [steps, setSteps] = useState<DeckMacroStep[]>(
    initialSlot?.kind === 'action' && initialSlot.steps?.length
      ? initialSlot.steps
      : [{ action: 'hotkey', payload: 'Win+Shift+S' }],
  )
  const [appsList, setAppsList] = useState<{ name: string; appId: string }[]>([])
  const [gamesList, setGamesList] = useState<{ id: string; name: string; source: string; launchUri: string; coverUrl: string }[]>([])
  const [audioOutputs, setAudioOutputs] = useState<{ id: string; name: string; active?: boolean }[]>([])
  const [appQuery, setAppQuery] = useState('')
  const [gameQuery, setGameQuery] = useState('')
  const [altStep, setAltStep] = useState<DeckMacroStep | null>(
    initialSlot?.kind === 'action' && initialSlot.alternateSteps?.[0] ? initialSlot.alternateSteps[0] : null,
  )
  const [imageSrc, setImageSrc] = useState(initialSlot?.kind === 'game' ? initialSlot.src : '/assets/cs2.png')

  useEffect(() => {
    const base =
      typeof window !== 'undefined' &&
      (window.location.hostname === 'appassets.androidplatform.net' || window.location.protocol === 'file:')
        ? 'http://127.0.0.1:3000'
        : ''
    let cancelled = false
    if ((tab === 'apps' || action === 'launch_app') && appsList.length === 0) {
      fetch(`${base}/api/apps`, { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (!cancelled && Array.isArray(d?.apps)) setAppsList(d.apps)
        })
        .catch(() => {})
    }
    if (tab === 'games' && gamesList.length === 0) {
      fetch(`${base}/api/games`, { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (!cancelled && Array.isArray(d?.games)) setGamesList(d.games)
        })
        .catch(() => {})
    }
    if (action === 'audio_output' && audioOutputs.length === 0) {
      fetch(`${base}/api/audio-outputs`, { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (!cancelled && Array.isArray(d?.outputs)) setAudioOutputs(d.outputs)
        })
        .catch(() => {})
    }
    return () => {
      cancelled = true
    }
  }, [tab, action, appsList.length, gamesList.length, audioOutputs.length])

  const PreviewIcon = DECK_ICONS[iconName] || Sparkles
  const actionMeta = DECK_ACTIONS.find((a) => a.id === action)

  const handleSave = () => {
    const cleanLabel = label.trim() || 'Key'
    if (kind === 'game') {
      onSave({
        kind: 'game',
        id: initialSlot?.id ?? makeSlotId('game'),
        label: cleanLabel,
        src: imageSrc.trim() || '/assets/cs2.png',
      })
      return
    }
    onSave({
      kind: 'action',
      id: initialSlot?.id ?? makeSlotId('key'),
      label: cleanLabel,
      color,
      iconName,
      action,
      payload: payload.trim() || undefined,
      steps: action === 'macro' ? steps.filter((s) => s.payload?.trim() || s.action === 'delay') : undefined,
      alternateSteps: altStep && (altStep.payload?.trim() || altStep.action === 'stop_sound') ? [altStep] : undefined,
    })
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-[20px] backdrop-blur-md"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-[680px] flex-col overflow-hidden rounded-[26px] border border-white/10 bg-[#14151a] text-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-white/[0.07] px-[24px] py-[18px]">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#46d4bb]">
              Slot #{slotIndex + 1}
            </div>
            <h2 className="mt-[2px] text-[20px] font-bold">{isNew ? 'Add to Deck' : 'Customize Key'}</h2>
          </div>
          <div className="flex items-center gap-[8px]">
            {!isNew && onDuplicate && (
              <button
                type="button"
                onClick={onDuplicate}
                className="flex items-center gap-[6px] rounded-[12px] bg-white/[0.06] px-[12px] py-[8px] text-[13px] font-semibold text-white/80 hover:bg-white/[0.12]"
              >
                <Copy className="size-[15px]" />
                Duplicate
              </button>
            )}
            {!isNew && onDelete && (
              <button
                type="button"
                onClick={onDelete}
                className="flex items-center gap-[6px] rounded-[12px] bg-[#f0504f]/15 px-[12px] py-[8px] text-[13px] font-semibold text-[#f0504f] hover:bg-[#f0504f]/25"
              >
                <Trash2 className="size-[15px]" />
                Remove
              </button>
            )}
            <button
              type="button"
              aria-label="Close"
              onClick={onClose}
              className="flex size-[36px] items-center justify-center rounded-full bg-white/[0.06] text-white/70 hover:bg-white/[0.12]"
            >
              <X className="size-[18px]" />
            </button>
          </div>
        </div>

        <div className="flex gap-[8px] border-b border-white/[0.07] px-[24px] py-[12px]">
          {(
            [
              { id: 'presets', label: 'Presets' },
              { id: 'apps', label: 'Apps' },
              { id: 'games', label: 'Games' },
              { id: 'customize', label: 'Custom' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={cn(
                'rounded-full px-[14px] py-[7px] text-[13px] font-semibold transition-colors',
                tab === t.id ? 'bg-[#46d4bb] text-[#071c18]' : 'bg-white/[0.05] text-white/65 hover:bg-white/[0.1]',
              )}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-[24px] py-[20px]">
          {tab === 'customize' && (
            <div className="flex flex-col gap-[18px]">
              <div className="flex items-center gap-[18px]">
                {kind === 'action' ? (
                  <div
                    className="flex size-[108px] shrink-0 flex-col justify-between rounded-[20px] p-[14px]"
                    style={{
                      background: `color-mix(in srgb, ${color} 16%, #1a1b21)`,
                      boxShadow: `inset 0 0 0 1.5px color-mix(in srgb, ${color} 45%, transparent)`,
                    }}
                  >
                    <span
                      className="flex size-[38px] items-center justify-center rounded-[12px]"
                      style={{ color, background: `color-mix(in srgb, ${color} 20%, #101116)` }}
                    >
                      <PreviewIcon className="size-[20px]" />
                    </span>
                    <span className="truncate text-[14px] font-bold leading-tight">{label || 'Key'}</span>
                  </div>
                ) : (
                  <div className="relative size-[108px] shrink-0 overflow-hidden rounded-[20px] bg-[#1a1b21] ring-1 ring-white/15">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={imageSrc || '/assets/cs2.png'} alt={label} className="size-full object-cover" />
                  </div>
                )}

                <div className="flex min-w-0 flex-1 flex-col gap-[10px]">
                  <div className="flex gap-[8px]">
                    <button
                      type="button"
                      onClick={() => setKind('action')}
                      className={cn(
                        'flex items-center gap-[6px] rounded-[10px] px-[12px] py-[6px] text-[12px] font-semibold',
                        kind === 'action' ? 'bg-white text-black' : 'bg-white/[0.06] text-white/65',
                      )}
                    >
                      <Sparkles className="size-[13px]" /> Action Button
                    </button>
                    <button
                      type="button"
                      onClick={() => setKind('game')}
                      className={cn(
                        'flex items-center gap-[6px] rounded-[10px] px-[12px] py-[6px] text-[12px] font-semibold',
                        kind === 'game' ? 'bg-white text-black' : 'bg-white/[0.06] text-white/65',
                      )}
                    >
                      <ImageIcon className="size-[13px]" /> Image Tile
                    </button>
                  </div>
                  <input
                    value={label}
                    onChange={(e) => setLabel(e.target.value)}
                    placeholder="Button label"
                    className="h-[42px] rounded-[12px] border border-white/10 bg-black/35 px-[14px] text-[15px] font-semibold text-white outline-none focus:border-[#46d4bb]"
                  />
                </div>
              </div>

              {kind === 'action' ? (
                <>
                  <div className="grid grid-cols-1 gap-[12px] sm:grid-cols-2">
                    <label className="flex flex-col gap-[6px]">
                      <span className="text-[12px] font-semibold uppercase tracking-wider text-white/45">Action</span>
                      <select
                        value={action}
                        onChange={(e) => setAction(e.target.value as DeckActionType)}
                        className="h-[42px] rounded-[12px] border border-white/10 bg-[#1a1b21] px-[12px] text-[14px] font-medium text-white outline-none focus:border-[#46d4bb]"
                      >
                        {DECK_ACTIONS.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    {actionMeta?.needsPayload && action !== 'run_script' && action !== 'power' && (
                      <label className="flex flex-col gap-[6px]">
                        <span className="text-[12px] font-semibold uppercase tracking-wider text-white/45">Target / Value</span>
                        <input
                          value={payload}
                          onChange={(e) => setPayload(e.target.value)}
                          placeholder={actionMeta.payloadPlaceholder}
                          className="h-[42px] rounded-[12px] border border-white/10 bg-black/35 px-[12px] text-[14px] text-white outline-none focus:border-[#46d4bb]"
                        />
                      </label>
                    )}
                    {action === 'power' && (
                      <label className="flex flex-col gap-[6px]">
                        <span className="text-[12px] font-semibold uppercase tracking-wider text-white/45">Power Mode</span>
                        <select
                          value={payload || 'lock'}
                          onChange={(e) => setPayload(e.target.value)}
                          className="h-[42px] rounded-[12px] border border-white/10 bg-[#1a1b21] px-[12px] text-[14px] font-medium text-white outline-none focus:border-[#46d4bb]"
                        >
                          <option value="lock">Lock PC</option>
                          <option value="hibernate">Hibernate</option>
                          <option value="shutdown">Shut Down</option>
                        </select>
                      </label>
                    )}
                  </div>

                  {action === 'run_script' && (
                    <label className="flex flex-col gap-[6px]">
                      <span className="text-[12px] font-semibold uppercase tracking-wider text-white/45">PowerShell Script</span>
                      <textarea
                        rows={3}
                        value={payload}
                        onChange={(e) => setPayload(e.target.value)}
                        placeholder={actionMeta?.payloadPlaceholder}
                        className="rounded-[12px] border border-white/10 bg-black/35 p-[12px] font-mono text-[13px] text-white outline-none focus:border-[#46d4bb]"
                      />
                    </label>
                  )}

                  {action === 'hotkey' && (
                    <div className="flex flex-wrap gap-[6px]">
                      {['Ctrl+C', 'Ctrl+V', 'Ctrl+Z', 'Win+Shift+S', 'Win+D', 'Alt+Tab', 'Ctrl+Shift+M', 'F13'].map((hk) => (
                        <button
                          key={hk}
                          type="button"
                          onClick={() => setPayload(hk)}
                          className={cn(
                            'rounded-full border px-[10px] py-[4px] text-[11px] font-semibold transition-colors',
                            payload === hk ? 'border-[#46d4bb] bg-[#0f2a27] text-[#46d4bb]' : 'border-white/10 bg-white/[0.04] text-white/70 hover:bg-white/[0.09]',
                          )}
                        >
                          {hk}
                        </button>
                      ))}
                    </div>
                  )}

                  {action === 'launch_app' && appsList.length > 0 && (
                    <div className="flex flex-col gap-[8px] rounded-[14px] border border-white/10 bg-black/25 p-[12px]">
                      <div className="flex items-center justify-between gap-[8px]">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-white/45">Pick Installed Windows App</span>
                        <input
                          value={appQuery}
                          onChange={(e) => setAppQuery(e.target.value)}
                          placeholder="Search apps..."
                          className="h-[30px] w-[180px] rounded-[8px] border border-white/10 bg-black/40 px-[10px] text-[12px] text-white outline-none focus:border-[#46d4bb]"
                        />
                      </div>
                      <div className="grid max-h-[140px] grid-cols-2 gap-[6px] overflow-y-auto sm:grid-cols-3">
                        {appsList
                          .filter((a) => !appQuery.trim() || a.name.toLowerCase().includes(appQuery.trim().toLowerCase()))
                          .slice(0, 36)
                          .map((a) => (
                            <button
                              key={a.appId}
                              type="button"
                              onClick={() => {
                                setPayload(a.appId)
                                if (!label.trim() || label === 'New Key' || label === 'Key') setLabel(a.name)
                              }}
                              className={cn(
                                'truncate rounded-[9px] border px-[10px] py-[6px] text-left text-[12px] font-medium transition-colors',
                                payload === a.appId ? 'border-[#46d4bb] bg-[#0f2a27] text-[#46d4bb]' : 'border-white/[0.06] bg-white/[0.03] text-white/75 hover:bg-white/[0.08]',
                              )}
                              title={a.name}
                            >
                              {a.name}
                            </button>
                          ))}
                      </div>
                    </div>
                  )}

                    {action === 'audio_output' && (
                      <div className="flex flex-wrap gap-[6px]">
                        <button
                          type="button"
                          onClick={() => setPayload('next')}
                          className={cn(
                            'rounded-full border px-[10px] py-[4px] text-[11px] font-semibold transition-colors',
                            (payload || 'next') === 'next' ? 'border-[#46d4bb] bg-[#0f2a27] text-[#46d4bb]' : 'border-white/10 bg-white/[0.04] text-white/70 hover:bg-white/[0.09]',
                          )}
                        >
                          Next available output
                        </button>
                        {audioOutputs.map((out) => (
                          <button
                            key={out.id}
                            type="button"
                            onClick={() => setPayload(out.id)}
                            className={cn(
                              'rounded-full border px-[10px] py-[4px] text-[11px] font-semibold transition-colors',
                              payload === out.id ? 'border-[#46d4bb] bg-[#0f2a27] text-[#46d4bb]' : 'border-white/10 bg-white/[0.04] text-white/70 hover:bg-white/[0.09]',
                            )}
                          >
                            {out.name}
                          </button>
                        ))}
                      </div>
                    )}

                    <div className="flex flex-col gap-[8px] rounded-[14px] border border-white/10 bg-black/25 p-[12px]">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-white/45">Alternate (2nd Tap Toggle)</span>
                        <button
                          type="button"
                          onClick={() => setAltStep((prev) => (prev ? null : { action: 'hotkey', payload: '' }))}
                          className="rounded-[8px] bg-white/[0.08] px-[10px] py-[4px] text-[11px] font-semibold text-white/80 hover:bg-white/[0.15]"
                        >
                          {altStep ? 'Remove' : '+ Add Toggle'}
                        </button>
                      </div>
                      {altStep && (
                        <div className="flex items-center gap-[6px]">
                          <select
                            value={altStep.action}
                            onChange={(e) => setAltStep({ ...altStep, action: e.target.value as DeckActionType })}
                            className="h-[36px] w-[150px] shrink-0 rounded-[9px] border border-white/10 bg-[#1a1b21] px-[8px] text-[12px] text-white outline-none"
                          >
                            <option value="hotkey">Hotkey</option>
                            <option value="launch_app">Open App</option>
                            <option value="open_url">Open URL</option>
                            <option value="audio_output">Switch Audio</option>
                            <option value="run_script">PowerShell</option>
                            <option value="type_text">Type Text</option>
                            <option value="stop_sound">Stop Sound</option>
                          </select>
                          <input
                            value={altStep.payload ?? ''}
                            onChange={(e) => setAltStep({ ...altStep, payload: e.target.value })}
                            placeholder="Alternate value / target"
                            className="h-[36px] min-w-0 flex-1 rounded-[9px] border border-white/10 bg-black/40 px-[10px] text-[12px] text-white outline-none"
                          />
                        </div>
                      )}
                    </div>

                  {action === 'macro' && (
                    <div className="flex flex-col gap-[8px] rounded-[14px] border border-white/10 bg-black/25 p-[12px]">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-white/45">Macro Steps</span>
                        <button
                          type="button"
                          onClick={() => setSteps((prev) => [...prev, { action: 'hotkey', payload: '' }])}
                          className="flex items-center gap-[4px] rounded-[8px] bg-[#46d4bb]/15 px-[10px] py-[4px] text-[11px] font-bold text-[#46d4bb] hover:bg-[#46d4bb]/25"
                        >
                          <Plus className="size-[12px]" /> Add Step
                        </button>
                      </div>
                      <div className="flex flex-col gap-[6px]">
                        {steps.map((st, idx) => (
                          <div key={idx} className="flex items-center gap-[6px]">
                            <span className="w-[20px] text-center text-[11px] font-bold text-white/40">{idx + 1}</span>
                            <select
                              value={st.action}
                              onChange={(e) =>
                                setSteps((prev) => prev.map((item, i) => (i === idx ? { ...item, action: e.target.value as DeckActionType } : item)))
                              }
                              className="h-[36px] w-[150px] shrink-0 rounded-[9px] border border-white/10 bg-[#1a1b21] px-[8px] text-[12px] text-white outline-none"
                            >
                              <option value="launch_app">Open App</option>
                              <option value="open_url">Open URL</option>
                              <option value="hotkey">Hotkey</option>
                              <option value="type_text">Type Text</option>
                              <option value="run_script">PowerShell</option>
                              <option value="delay">Delay (ms)</option>
                            </select>
                            <input
                              value={st.payload ?? ''}
                              onChange={(e) =>
                                setSteps((prev) => prev.map((item, i) => (i === idx ? { ...item, payload: e.target.value } : item)))
                              }
                              placeholder={st.action === 'delay' ? '500' : 'Value / Target'}
                              className="h-[36px] min-w-0 flex-1 rounded-[9px] border border-white/10 bg-black/40 px-[10px] text-[12px] text-white outline-none"
                            />
                            {steps.length > 1 && (
                              <button
                                type="button"
                                onClick={() => setSteps((prev) => prev.filter((_, i) => i !== idx))}
                                className="flex size-[32px] shrink-0 items-center justify-center rounded-[8px] text-white/45 hover:bg-white/10 hover:text-[#f0504f]"
                              >
                                <X className="size-[14px]" />
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div>
                    <div className="mb-[8px] text-[12px] font-semibold uppercase tracking-wider text-white/45">Color</div>
                    <div className="flex flex-wrap gap-[10px]">
                      {DECK_COLORS.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setColor(c)}
                          aria-label={`Color ${c}`}
                          className={cn(
                            'size-[32px] rounded-full transition-transform',
                            color === c ? 'scale-110 ring-2 ring-white ring-offset-2 ring-offset-[#14151a]' : 'opacity-80 hover:opacity-100',
                          )}
                          style={{ background: c }}
                        />
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="mb-[8px] text-[12px] font-semibold uppercase tracking-wider text-white/45">Icon</div>
                    <div className="grid grid-cols-8 gap-[8px] sm:grid-cols-10">
                      {DECK_ICON_NAMES.map((name) => {
                        const Ic = DECK_ICONS[name]
                        const selected = iconName === name
                        return (
                          <button
                            key={name}
                            type="button"
                            onClick={() => setIconName(name)}
                            title={name}
                            className={cn(
                              'flex h-[42px] items-center justify-center rounded-[12px] border transition-colors',
                              selected
                                ? 'border-[#46d4bb] bg-[#46d4bb]/20 text-[#46d4bb]'
                                : 'border-white/[0.06] bg-white/[0.04] text-white/70 hover:bg-white/[0.1]',
                            )}
                          >
                            <Ic className="size-[19px]" />
                          </button>
                        )
                      })}
                    </div>
                  </div>
                </>
              ) : (
                <label className="flex flex-col gap-[6px]">
                  <span className="text-[12px] font-semibold uppercase tracking-wider text-white/45">Image URL or Path</span>
                  <input
                    value={imageSrc}
                    onChange={(e) => setImageSrc(e.target.value)}
                    placeholder="/assets/cs2.png or https://..."
                    className="h-[42px] rounded-[12px] border border-white/10 bg-black/35 px-[12px] text-[14px] text-white outline-none focus:border-[#46d4bb]"
                  />
                </label>
              )}
            </div>
          )}

          {tab === 'presets' && (
            <div className="flex flex-col gap-[18px]">
              {PRESET_GROUPS.map((group) => (
                <div key={group.id} className="flex flex-col gap-[8px]">
                  <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/40">{group.title}</div>
                  <div className="grid grid-cols-2 gap-[10px] sm:grid-cols-3">
                    {group.items.map((p) => {
                      const Ic = DECK_ICONS[p.iconName] || Sparkles
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() =>
                            onSave({
                              ...p,
                              id: makeSlotId(p.id),
                            })
                          }
                          className="flex items-center gap-[12px] rounded-[16px] border border-white/[0.07] bg-white/[0.03] p-[12px] text-left transition-colors hover:border-[#46d4bb]/50 hover:bg-white/[0.07]"
                        >
                          <span
                            className="flex size-[38px] shrink-0 items-center justify-center rounded-[11px]"
                            style={{ color: p.color, background: `color-mix(in srgb, ${p.color} 20%, #101116)` }}
                          >
                            <Ic className="size-[18px]" />
                          </span>
                          <span className="min-w-0 flex-1 truncate text-[14px] font-semibold">{p.label}</span>
                          <Plus className="size-[15px] shrink-0 text-white/35" />
                        </button>
                      )
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}

          {tab === 'apps' && (
            <div className="flex flex-col gap-[12px]">
              <div className="flex items-center justify-between gap-[10px]">
                <span className="text-[12px] font-semibold uppercase tracking-wider text-white/45">
                  Installed Windows Apps ({appsList.length})
                </span>
                <input
                  value={appQuery}
                  onChange={(e) => setAppQuery(e.target.value)}
                  placeholder="Search installed apps..."
                  className="h-[36px] w-[220px] rounded-[10px] border border-white/10 bg-black/40 px-[12px] text-[13px] text-white outline-none focus:border-[#46d4bb]"
                />
              </div>
              {appsList.length === 0 ? (
                <div className="rounded-[16px] border border-white/[0.07] bg-white/[0.02] p-[20px] text-center text-[13px] text-white/45">
                  Loading installed Windows apps…
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-[8px] sm:grid-cols-3">
                  {appsList
                    .filter((a) => !appQuery.trim() || a.name.toLowerCase().includes(appQuery.trim().toLowerCase()))
                    .map((a) => (
                      <button
                        key={a.appId}
                        type="button"
                        onClick={() =>
                          onSave({
                            kind: 'action',
                            id: makeSlotId('app'),
                            label: a.name,
                            color: '#46d4bb',
                            iconName: 'Monitor',
                            action: 'launch_app',
                            payload: a.appId,
                          })
                        }
                        className="flex items-center gap-[10px] rounded-[14px] border border-white/[0.07] bg-white/[0.03] p-[10px] text-left transition-colors hover:border-[#46d4bb]/50 hover:bg-white/[0.07]"
                      >
                        <span className="flex size-[34px] shrink-0 items-center justify-center rounded-[10px] bg-[#46d4bb]/15 text-[#46d4bb]">
                          <Monitor className="size-[17px]" />
                        </span>
                        <span className="min-w-0 flex-1 truncate text-[13px] font-semibold">{a.name}</span>
                        <Plus className="size-[14px] shrink-0 text-white/35" />
                      </button>
                    ))}
                </div>
              )}
            </div>
          )}

          {tab === 'games' && (
            <div className="flex flex-col gap-[12px]">
              <div className="flex items-center justify-between gap-[10px]">
                <span className="text-[12px] font-semibold uppercase tracking-wider text-white/45">
                  Installed Games ({gamesList.length})
                </span>
                <input
                  value={gameQuery}
                  onChange={(e) => setGameQuery(e.target.value)}
                  placeholder="Search games..."
                  className="h-[36px] w-[220px] rounded-[10px] border border-white/10 bg-black/40 px-[12px] text-[13px] text-white outline-none focus:border-[#46d4bb]"
                />
              </div>
              {gamesList.length > 0 ? (
                <div className="grid grid-cols-2 gap-[12px] sm:grid-cols-3">
                  {gamesList
                    .filter((g) => !gameQuery.trim() || g.name.toLowerCase().includes(gameQuery.trim().toLowerCase()))
                    .map((g) => (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => {
                          if (g.coverUrl) {
                            onSave({
                              kind: 'game',
                              id: makeSlotId(g.id),
                              label: g.name,
                              src: g.coverUrl,
                              launchUri: g.launchUri,
                            })
                          } else {
                            onSave({
                              kind: 'action',
                              id: makeSlotId(g.id),
                              label: g.name,
                              color: '#46d4bb',
                              iconName: 'Gamepad2',
                              action: 'launch_app',
                              payload: g.launchUri,
                            })
                          }
                        }}
                        className="group flex flex-col overflow-hidden rounded-[18px] border border-white/[0.08] bg-[#1a1b21] text-left transition-colors hover:border-[#46d4bb]"
                      >
                        {g.coverUrl ? (
                          <div className="aspect-[16/9] w-full overflow-hidden bg-black/40">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={g.coverUrl} alt={g.name} className="size-full object-cover transition-transform group-hover:scale-105" />
                          </div>
                        ) : (
                          <div className="flex aspect-[16/9] w-full items-center justify-center bg-white/[0.04] text-[#46d4bb]">
                            <Gamepad2 className="size-[32px]" />
                          </div>
                        )}
                        <div className="flex items-center justify-between gap-[6px] px-[12px] py-[10px]">
                          <span className="truncate text-[13px] font-bold">{g.name}</span>
                          <span className="shrink-0 rounded-full bg-white/[0.08] px-[7px] py-[2px] text-[10px] font-semibold text-white/55">{g.source}</span>
                        </div>
                      </button>
                    ))}
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-[12px] sm:grid-cols-3">
                  {GAME_PRESETS.map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() =>
                        onSave({
                          ...g,
                          id: makeSlotId(g.id),
                        })
                      }
                      className="group flex flex-col overflow-hidden rounded-[18px] border border-white/[0.08] bg-[#1a1b21] text-left transition-colors hover:border-[#46d4bb]"
                    >
                      <div className="aspect-[16/10] w-full overflow-hidden">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={g.src} alt={g.label} className="size-full object-cover transition-transform group-hover:scale-105" />
                      </div>
                      <div className="truncate px-[12px] py-[10px] text-[13px] font-bold">{g.label}</div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {tab === 'customize' && (
          <div className="flex items-center justify-end gap-[10px] border-t border-white/[0.07] px-[24px] py-[16px]">
            <button
              type="button"
              onClick={onClose}
              className="rounded-[12px] bg-white/[0.06] px-[16px] py-[10px] text-[14px] font-semibold text-white/75 hover:bg-white/[0.12]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="rounded-[12px] bg-[#46d4bb] px-[20px] py-[10px] text-[14px] font-bold text-[#071c18] hover:brightness-110"
            >
              {isNew ? 'Add Key' : 'Save Changes'}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
