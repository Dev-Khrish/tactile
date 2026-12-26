'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Archive,
  Calendar,
  Check,
  Flame,
  Layers,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import { Widget } from '../../ui'
import { useDevice } from '../../store'
import { cn } from '@/lib/utils'
import { getApiCandidates, withAuthToken } from '@/lib/api'

type TodoBucket = 'today' | 'upcoming' | 'anytime'

type Task = {
  id: number
  title: string
  list: string
  bucket: TodoBucket
  done: boolean
  deleted?: boolean
  high?: boolean
  dueLabel?: string
  createdAt: number
}

type TodoList = {
  name: string
  color: string
}

type TodoPayload = {
  version?: number
  lists: TodoList[]
  tasks: Task[]
}

const DEFAULT_LISTS: TodoList[] = [
  { name: 'Inbox', color: '#2fc4a8' },
  { name: 'Stream', color: '#4d7bff' },
]

const INITIAL_TASKS: Task[] = [
  { id: 1, title: 'Reply to the sponsor email', list: 'Inbox', bucket: 'today', done: false, createdAt: 1 },
  { id: 2, title: 'Post the clip to Instagram', list: 'Stream', bucket: 'today', done: false, createdAt: 2 },
  { id: 3, title: 'Order a new mic arm', list: 'Inbox', bucket: 'upcoming', dueLabel: 'This week', done: false, createdAt: 3 },
  { id: 4, title: 'Gym at 7:30', list: 'Inbox', bucket: 'today', done: false, createdAt: 4 },
  { id: 5, title: "Edit Friday's stream highlights", list: 'Stream', bucket: 'today', done: true, createdAt: 5 },
]

const LIST_COLORS = ['#2fc4a8', '#4d7bff', '#f2b53a', '#e0509a', '#3fd07a', '#f0504f']

const NAV = [
  { key: 'today', label: 'Today', icon: Sparkles, color: '#2fc4a8' },
  { key: 'upcoming', label: 'Upcoming', icon: Calendar, color: '#4d7bff' },
  { key: 'anytime', label: 'Anytime', icon: Layers, color: '#8b8d94' },
  { key: 'completed', label: 'Completed', icon: Check, color: '#3fd07a' },
  { key: 'deleted', label: 'Recently deleted', icon: Trash2, color: '#8b8d94' },
] as const

type NavKey = (typeof NAV)[number]['key'] | `list:${string}`

const STORAGE_KEY = 'tactile-todos-v1'

export function TodoWidget() {
  const device = useDevice()
  const [tasks, setTasks] = useState<Task[]>(INITIAL_TASKS)
  const [lists, setLists] = useState<TodoList[]>(DEFAULT_LISTS)
  const nav = (device.todoNav || 'today') as NavKey
  const setNav = (next: NavKey) => device.set({ todoNav: next })
  const [draft, setDraft] = useState('')
  const [draftBucket, setDraftBucket] = useState<TodoBucket>('today')
  const [draftList, setDraftList] = useState('Inbox')
  const [draftHigh, setDraftHigh] = useState(false)
  const [editingId, setEditingId] = useState<number | null>(null)
  const [addingList, setAddingList] = useState(false)
  const [newListName, setNewListName] = useState('')
  const [hideDoneInToday, setHideDoneInToday] = useState(false)
  const apiBaseRef = useRef('')

  const todayLabel = useMemo(() => {
    const d = new Date()
    const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
    return `${days[d.getDay()]}, ${d.getDate()} ${months[d.getMonth()]}`
  }, [])

  // Load & subscribe to live SSE sync from server
  useEffect(() => {
    try {
      const cached = localStorage.getItem(STORAGE_KEY)
      if (cached) {
        const parsed = JSON.parse(cached) as TodoPayload
        if (Array.isArray(parsed.tasks)) setTasks(parsed.tasks)
        if (Array.isArray(parsed.lists) && parsed.lists.length > 0) setLists(parsed.lists)
      }
    } catch {}

    let cancelled = false
    let es: EventSource | null = null

    const connect = async () => {
      for (const base of getApiCandidates()) {
        try {
          const res = await fetch(`${base}/api/todos`, { cache: 'no-store', signal: AbortSignal.timeout(4000) })
          if (!res.ok) continue
          apiBaseRef.current = base
          const data = (await res.json()) as TodoPayload
          if (!cancelled && Array.isArray(data.tasks)) {
            setTasks(data.tasks)
            if (Array.isArray(data.lists) && data.lists.length > 0) setLists(data.lists)
            try {
              localStorage.setItem(STORAGE_KEY, JSON.stringify({ tasks: data.tasks, lists: data.lists }))
            } catch {}
          }
          if (!cancelled) {
            es = new EventSource(withAuthToken(`${base}/api/todos/stream`))
            es.onmessage = (ev) => {
              try {
                const payload = JSON.parse(ev.data) as TodoPayload
                if (!cancelled && Array.isArray(payload.tasks)) {
                  setTasks(payload.tasks)
                  if (Array.isArray(payload.lists) && payload.lists.length > 0) setLists(payload.lists)
                  try {
                    localStorage.setItem(STORAGE_KEY, JSON.stringify({ tasks: payload.tasks, lists: payload.lists }))
                  } catch {}
                }
              } catch {}
            }
          }
          return
        } catch {}
      }
    }

    void connect()
    const onReconnect = () => {
      const base = apiBaseRef.current || getApiCandidates()[0]
      void fetch(`${base}/api/todos`, { cache: 'no-store', signal: AbortSignal.timeout(4000) })
        .then((r) => (r.ok ? r.json() : null))
        .then((data: TodoPayload | null) => {
          if (!cancelled && data && Array.isArray(data.tasks)) {
            setTasks(data.tasks)
            if (Array.isArray(data.lists) && data.lists.length > 0) setLists(data.lists)
          }
        })
        .catch(() => {})
    }
    window.addEventListener('tactile:reconnect', onReconnect)
    return () => {
      cancelled = true
      window.removeEventListener('tactile:reconnect', onReconnect)
      es?.close()
    }
  }, [])

  const persist = (nextTasks: Task[], nextLists: TodoList[] = lists) => {
    setTasks(nextTasks)
    setLists(nextLists)
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ tasks: nextTasks, lists: nextLists }))
    } catch {}
    const base = apiBaseRef.current || getApiCandidates()[0]
    void fetch(`${base}/api/todos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tasks: nextTasks, lists: nextLists }),
    }).catch(() => {})
  }

  const activeTasks = tasks.filter((t) => !t.deleted)
  const deletedTasks = tasks.filter((t) => t.deleted)
  const openToday = activeTasks.filter((t) => !t.done && t.bucket === 'today')
  const openUpcoming = activeTasks.filter((t) => !t.done && t.bucket === 'upcoming')
  const openAnytime = activeTasks.filter((t) => !t.done && t.bucket === 'anytime')
  const doneAll = activeTasks.filter((t) => t.done)
  const doneToday = activeTasks.filter((t) => t.done && t.bucket === 'today')

  const toggle = (id: number) => {
    persist(tasks.map((t) => (t.id === id ? { ...t, done: !t.done } : t)))
  }

  const softDelete = (id: number) => {
    persist(tasks.map((t) => (t.id === id ? { ...t, deleted: true } : t)))
    if (editingId === id) setEditingId(null)
  }

  const restore = (id: number) => {
    persist(tasks.map((t) => (t.id === id ? { ...t, deleted: false } : t)))
  }

  const destroy = (id: number) => {
    persist(tasks.filter((t) => t.id !== id))
  }

  const emptyTrash = () => {
    persist(tasks.filter((t) => !t.deleted))
  }

  const updateTask = (id: number, patch: Partial<Task>) => {
    persist(tasks.map((t) => (t.id === id ? { ...t, ...patch } : t)))
  }

  const add = () => {
    const raw = draft.trim()
    if (!raw) return
    const high = draftHigh || /!high\b/i.test(raw)
    let bucket: TodoBucket = nav === 'upcoming' ? 'upcoming' : nav === 'anytime' ? 'anytime' : draftBucket
    let dueLabel: string | undefined
    if (/\btomorrow\b/i.test(raw)) {
      bucket = 'upcoming'
      dueLabel = 'Tomorrow'
    } else if (/\banytime\b|\bsomeday\b/i.test(raw)) {
      bucket = 'anytime'
    }

    let list = nav.startsWith('list:') ? nav.slice(5) : draftList
    const listTag = raw.match(/#([a-z0-9_-]+)/i)
    if (listTag) {
      const matched = lists.find((l) => l.name.toLowerCase() === listTag[1].toLowerCase())
      if (matched) list = matched.name
    }

    const title = raw
      .replace(/!high\b/gi, '')
      .replace(/#([a-z0-9_-]+)/gi, '')
      .trim()

    if (!title) return
    const newTask: Task = {
      id: Date.now(),
      title,
      list,
      bucket,
      done: false,
      high,
      dueLabel,
      createdAt: Date.now(),
    }
    persist([newTask, ...tasks])
    setDraft('')
    setDraftHigh(false)
  }

  const addCustomList = () => {
    const name = newListName.trim()
    if (!name || lists.some((l) => l.name.toLowerCase() === name.toLowerCase())) {
      setAddingList(false)
      setNewListName('')
      return
    }
    const color = LIST_COLORS[lists.length % LIST_COLORS.length]
    const nextLists = [...lists, { name, color }]
    persist(tasks, nextLists)
    setNewListName('')
    setAddingList(false)
    setNav(`list:${name}`)
  }

  const listColorMap = useMemo(() => {
    const map: Record<string, string> = {}
    for (const l of lists) map[l.name] = l.color
    return map
  }, [lists])

  const isListNav = nav.startsWith('list:')
  const activeListName = isListNav ? nav.slice(5) : null

  const visibleOpen = useMemo(() => {
    if (nav === 'today') return openToday
    if (nav === 'upcoming') return openUpcoming
    if (nav === 'anytime') return openAnytime
    if (activeListName) return activeTasks.filter((t) => !t.done && t.list === activeListName)
    return []
  }, [nav, openToday, openUpcoming, openAnytime, activeListName, activeTasks])

  const visibleDone = useMemo(() => {
    if (nav === 'today') return hideDoneInToday ? [] : doneToday
    if (nav === 'completed') return doneAll
    if (activeListName) return activeTasks.filter((t) => t.done && t.list === activeListName)
    return []
  }, [nav, hideDoneInToday, doneToday, doneAll, activeListName, activeTasks])

  const title = isListNav ? (activeListName ?? 'List') : (NAV.find((n) => n.key === nav)?.label ?? 'Today')
  const todayTotal = openToday.length + doneToday.length
  const ringPct = todayTotal ? doneToday.length / todayTotal : 0

  return (
    <Widget className="flex text-[#f3eee8]">
      <aside className="hidden w-[clamp(240px,28cqw,340px)] shrink-0 flex-col border-r border-white/[0.06] px-5 pb-5 pt-6 @min-[920px]:flex">
        <div className="flex items-baseline justify-between px-[8px]">
          <span className="tc-serif text-[38px] font-semibold leading-none">To-do</span>
          <span className="text-[15px] text-white/40">{todayLabel}</span>
        </div>
        <div className="mt-[22px] flex items-center gap-[18px] rounded-[22px] bg-white/[0.04] p-[18px]">
          <svg viewBox="0 0 44 44" className="size-[64px] -rotate-90">
            <circle cx="22" cy="22" r="18" fill="none" stroke="rgba(255,255,255,0.1)" strokeWidth="5" />
            <circle
              cx="22"
              cy="22"
              r="18"
              fill="none"
              stroke="#2fc4a8"
              strokeWidth="5"
              strokeLinecap="round"
              strokeDasharray={`${ringPct * 113} 113`}
              className="transition-[stroke-dasharray] duration-500"
            />
          </svg>
          <div className="leading-tight">
            <div className="tc-serif text-[34px] font-semibold">{openToday.length}</div>
            <div className="text-[15px] text-white/45">left today</div>
          </div>
        </div>
        <nav className="mt-[20px] flex flex-col gap-[4px]">
          {NAV.map((n) => {
            const Icon = n.icon
            const count =
              n.key === 'today'
                ? openToday.length
                : n.key === 'upcoming'
                  ? openUpcoming.length
                  : n.key === 'anytime'
                    ? openAnytime.length
                    : n.key === 'completed'
                      ? doneAll.length
                      : deletedTasks.length
            return (
              <button
                key={n.key}
                type="button"
                onClick={() => setNav(n.key)}
                className={cn(
                  'flex items-center gap-[14px] rounded-[16px] px-[12px] py-[10px] text-left text-[20px] font-semibold transition-colors',
                  nav === n.key ? 'bg-white/[0.08]' : 'text-white/85 hover:bg-white/[0.04]',
                )}
              >
                <span
                  className="flex size-[34px] items-center justify-center rounded-[10px] text-white [&_svg]:size-[19px]"
                  style={{ background: n.color }}
                >
                  <Icon />
                </span>
                <span className="flex-1">{n.label}</span>
                {count > 0 && <span className="text-[16px] font-medium text-white/35">{count}</span>}
              </button>
            )
          })}
        </nav>
        <div className="mt-[22px] flex items-center justify-between px-[12px] text-[12px] font-semibold tracking-[0.18em] text-white/35">
          LISTS
          <button
            type="button"
            aria-label="Add list"
            onClick={() => setAddingList((v) => !v)}
            className="flex size-[30px] items-center justify-center rounded-full bg-white/[0.06] text-white/75 hover:bg-white/[0.14]"
          >
            <Plus className="size-[16px]" />
          </button>
        </div>
        {addingList && (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              addCustomList()
            }}
            className="mt-[8px] flex items-center gap-[6px] px-[8px]"
          >
            <input
              value={newListName}
              onChange={(e) => setNewListName(e.target.value)}
              placeholder="List name..."
              autoFocus
              className="h-[34px] min-w-0 flex-1 rounded-[10px] bg-white/[0.07] px-[10px] text-[14px] text-white outline-none placeholder:text-white/35"
            />
            <button type="submit" className="rounded-[10px] bg-[#2fc4a8] px-[10px] py-[6px] text-[12px] font-bold text-[#06201b]">
              Add
            </button>
          </form>
        )}
        <div className="tc-noscroll mt-[4px] min-h-0 flex-1 overflow-y-auto">
          {lists.map((l) => {
            const count = activeTasks.filter((t) => !t.done && t.list === l.name).length
            const selected = nav === `list:${l.name}`
            return (
              <button
                key={l.name}
                type="button"
                onClick={() => setNav(`list:${l.name}`)}
                className={cn(
                  'mt-[4px] flex w-full items-center gap-[16px] rounded-[14px] px-[12px] py-[10px] text-left text-[20px] font-semibold transition-colors',
                  selected ? 'bg-white/[0.08]' : 'hover:bg-white/[0.04]',
                )}
              >
                <span className="size-[11px] rounded-full" style={{ background: l.color }} />
                <span className="flex-1 truncate">{l.name}</span>
                {count > 0 && <span className="text-[16px] font-medium text-white/35">{count}</span>}
              </button>
            )
          })}
        </div>
      </aside>

      <div className="m-[14px] flex min-w-0 flex-1 flex-col rounded-[22px] bg-[#1d1815] px-[26px] pb-[16px] pt-[28px] @min-[1050px]:ml-0">
        <div className="flex flex-wrap items-center gap-[12px]">
          <h2 className="tc-serif text-[42px] font-semibold leading-none">{title}</h2>
          <span className="ml-[16px] flex-1 text-[15px] text-white/45">
            {nav === 'deleted'
              ? `${deletedTasks.length} in trash`
              : nav === 'completed'
                ? `${doneAll.length} completed`
                : `${visibleOpen.length} to do`}
          </span>
          {nav === 'today' && doneToday.length > 0 && (
            <button
              type="button"
              onClick={() => setHideDoneInToday((v) => !v)}
              className="rounded-full bg-white/[0.06] px-[14px] py-[8px] text-[13px] font-semibold text-white/65 hover:bg-white/[0.12]"
            >
              {hideDoneInToday ? 'Show completed' : 'Hide completed'}
            </button>
          )}
          {nav === 'deleted' && deletedTasks.length > 0 && (
            <button
              type="button"
              onClick={emptyTrash}
              className="rounded-full bg-[#f0504f]/20 px-[14px] py-[8px] text-[13px] font-semibold text-[#ff8787] hover:bg-[#f0504f]/30"
            >
              Empty trash
            </button>
          )}
        </div>

        <div className="tc-noscroll mt-[18px] min-h-0 flex-1 overflow-y-auto">
          {nav === 'deleted' ? (
            deletedTasks.length > 0 ? (
              deletedTasks.map((t) => (
                <div key={t.id} className="flex items-center justify-between gap-[14px] border-b border-white/[0.04] py-[12px]">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[20px] font-medium text-white/65 line-through">{t.title}</div>
                    <div className="mt-[2px] text-[13px] text-white/35">{t.list}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => restore(t.id)}
                    className="flex items-center gap-[6px] rounded-[10px] bg-white/[0.07] px-[12px] py-[7px] text-[13px] font-semibold text-[#2fc4a8] hover:bg-white/[0.12]"
                  >
                    <RotateCcw className="size-[14px]" /> Restore
                  </button>
                  <button
                    type="button"
                    onClick={() => destroy(t.id)}
                    aria-label="Delete permanently"
                    className="flex size-[34px] items-center justify-center rounded-[10px] bg-[#f0504f]/15 text-[#f0504f] hover:bg-[#f0504f]/25"
                  >
                    <X className="size-[16px]" />
                  </button>
                </div>
              ))
            ) : (
              <EmptyState label="Trash is empty" />
            )
          ) : (
            <>
              {visibleOpen.map((t, i) => (
                <TaskRow
                  key={t.id}
                  task={t}
                  listColor={listColorMap[t.list] || '#2fc4a8'}
                  lists={lists}
                  editing={editingId === t.id}
                  highlight={i === 0}
                  onToggle={() => toggle(t.id)}
                  onDelete={() => softDelete(t.id)}
                  onEditToggle={() => setEditingId((curr) => (curr === t.id ? null : t.id))}
                  onUpdate={(patch) => updateTask(t.id, patch)}
                />
              ))}

              {visibleDone.length > 0 && (
                <>
                  {nav !== 'completed' && (
                    <div className="mb-[8px] mt-[20px] text-[13px] font-semibold tracking-[0.14em] text-white/35">
                      COMPLETED
                    </div>
                  )}
                  {visibleDone.map((t) => (
                    <TaskRow
                      key={t.id}
                      task={t}
                      listColor={listColorMap[t.list] || '#2fc4a8'}
                      lists={lists}
                      editing={editingId === t.id}
                      onToggle={() => toggle(t.id)}
                      onDelete={() => softDelete(t.id)}
                      onEditToggle={() => setEditingId((curr) => (curr === t.id ? null : t.id))}
                      onUpdate={(patch) => updateTask(t.id, patch)}
                    />
                  ))}
                </>
              )}

              {visibleOpen.length === 0 && visibleDone.length === 0 && <EmptyState label="Nothing here" />}
            </>
          )}
        </div>

        {nav !== 'deleted' && (
          <>
            <form
              onSubmit={(e) => {
                e.preventDefault()
                add()
              }}
              className="mt-[10px] flex items-center gap-[10px] rounded-[20px] bg-[#14110e] p-[10px]"
            >
              <button
                type="submit"
                aria-label="Add task"
                className="flex size-[50px] shrink-0 items-center justify-center rounded-full bg-[#2fb7a0] text-[#06201b] active:scale-90"
              >
                <Plus className="size-[24px]" />
              </button>
              <input
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder={'Add a task... (try "tomorrow", "!high", "#stream")'}
                aria-label="New task"
                className="min-w-0 flex-1 bg-transparent text-[19px] outline-none placeholder:text-white/30"
              />
              <button
                type="button"
                title="Toggle high priority"
                onClick={() => setDraftHigh((v) => !v)}
                className={cn(
                  'flex size-[36px] shrink-0 items-center justify-center rounded-[10px] transition-colors',
                  draftHigh ? 'bg-[#f0504f]/25 text-[#f0504f]' : 'bg-white/[0.05] text-white/40 hover:text-white/75',
                )}
              >
                <Flame className="size-[18px]" />
              </button>
              <button
                type="button"
                aria-label="Schedule bucket"
                onClick={() => {
                  const order: TodoBucket[] = ['today', 'upcoming', 'anytime']
                  setDraftBucket(order[(order.indexOf(draftBucket) + 1) % order.length])
                }}
                className="hidden h-[36px] shrink-0 whitespace-nowrap rounded-[10px] bg-white/[0.06] px-[12px] text-[13px] font-semibold text-white/80 hover:bg-white/[0.1] sm:inline-flex sm:items-center"
              >
                {draftBucket === 'today' ? 'Today' : draftBucket === 'upcoming' ? 'Upcoming' : 'Anytime'}
              </button>
              <button
                type="button"
                aria-label="List"
                onClick={() => {
                  const names = lists.map((l) => l.name)
                  if (names.length === 0) return
                  setDraftList(names[(names.indexOf(draftList) + 1) % names.length])
                }}
                className="hidden h-[36px] shrink-0 whitespace-nowrap rounded-[10px] bg-white/[0.06] px-[12px] text-[13px] font-semibold text-white/80 hover:bg-white/[0.1] sm:inline-flex sm:items-center"
              >
                {draftList}
              </button>
            </form>
            <div className="mt-[8px] px-[6px] text-[13px] text-white/25">
              Swipe right to complete, left to delete. Tap a task to edit.
            </div>
          </>
        )}
      </div>
    </Widget>
  )
}

function EmptyState({ label }: { label: string }) {
  return (
    <div className="flex h-full min-h-[160px] flex-col items-center justify-center gap-[10px] text-white/30">
      <Archive className="size-[44px]" />
      <span className="text-[20px]">{label}</span>
    </div>
  )
}

function TaskRow({
  task,
  listColor,
  lists,
  editing,
  highlight,
  onToggle,
  onDelete,
  onEditToggle,
  onUpdate,
}: {
  task: Task
  listColor: string
  lists: TodoList[]
  editing: boolean
  highlight?: boolean
  onToggle: () => void
  onDelete: () => void
  onEditToggle: () => void
  onUpdate: (patch: Partial<Task>) => void
}) {
  const [titleDraft, setTitleDraft] = useState(task.title)
  const [swipeX, setSwipeX] = useState(0)
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null)

  useEffect(() => {
    setTitleDraft(task.title)
  }, [task.title])

  const onPointerDown = (e: React.PointerEvent) => {
    if (editing) return
    swipeStartRef.current = { x: e.clientX, y: e.clientY }
  }

  const onPointerMove = (e: React.PointerEvent) => {
    if (!swipeStartRef.current) return
    const dx = e.clientX - swipeStartRef.current.x
    const dy = e.clientY - swipeStartRef.current.y
    if (Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      setSwipeX(Math.max(-96, Math.min(96, dx)))
    }
  }

  const onPointerEnd = () => {
    if (!swipeStartRef.current) return
    swipeStartRef.current = null
    if (swipeX > 60) {
      onToggle()
    } else if (swipeX < -60) {
      onDelete()
    }
    setSwipeX(0)
  }

  return (
    <div className="group border-b border-white/[0.04] last:border-b-0">
      <div
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        style={{ transform: swipeX ? `translateX(${swipeX}px)` : undefined }}
        className="flex items-center gap-[18px] py-[13px] transition-transform duration-150"
      >
        <button
          type="button"
          aria-label={task.done ? `Mark ${task.title} incomplete` : `Complete ${task.title}`}
          onClick={onToggle}
          className={cn(
            'flex size-[36px] shrink-0 items-center justify-center rounded-[11px] border-[2.5px] transition-colors',
            task.done
              ? 'border-[#2fb7a0] bg-[#2fb7a0] text-[#06201b]'
              : highlight
                ? 'border-[#2fb7a0]'
                : 'border-white/30',
          )}
        >
          {task.done && <Check className="size-[22px]" strokeWidth={3.5} />}
        </button>

        <button type="button" onClick={onEditToggle} className="min-w-0 flex-1 text-left">
          <div className={cn('truncate text-[22px] font-medium leading-tight', task.done && 'text-white/35 line-through')}>
            {task.title}
            {task.high && <span className="ml-[10px] font-bold text-[#f0504f]">!</span>}
          </div>
          <div className="mt-[3px] flex items-center gap-[8px] text-[14px] text-white/40">
            <span className="capitalize">{task.dueLabel || task.bucket}</span>
            <span className="size-[8px] rounded-full" style={{ background: listColor }} />
            <span>{task.list}</span>
          </div>
        </button>

        <button
          type="button"
          aria-label="Delete task"
          onClick={onDelete}
          className="flex size-[34px] shrink-0 items-center justify-center rounded-[10px] text-white/30 opacity-100 transition-colors hover:bg-[#f0504f]/20 hover:text-[#f0504f] sm:opacity-0 sm:group-hover:opacity-100"
        >
          <Trash2 className="size-[17px]" />
        </button>
      </div>

      {editing && (
        <div className="mb-[12px] flex flex-wrap items-center gap-[8px] rounded-[14px] bg-black/30 p-[10px]">
          <input
            value={titleDraft}
            onChange={(e) => setTitleDraft(e.target.value)}
            onBlur={() => {
              const trimmed = titleDraft.trim()
              if (trimmed && trimmed !== task.title) onUpdate({ title: trimmed })
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                const trimmed = titleDraft.trim()
                if (trimmed) onUpdate({ title: trimmed })
                onEditToggle()
              }
            }}
            className="h-[34px] min-w-[160px] flex-1 rounded-[10px] bg-white/[0.06] px-[10px] text-[14px] text-white outline-none"
          />
          <button
            type="button"
            onClick={() => onUpdate({ high: !task.high })}
            className={cn(
              'rounded-[10px] px-[10px] py-[6px] text-[12px] font-bold',
              task.high ? 'bg-[#f0504f]/25 text-[#f0504f]' : 'bg-white/[0.06] text-white/60',
            )}
          >
            ! High
          </button>
          <select
            value={task.bucket}
            onChange={(e) => onUpdate({ bucket: e.target.value as TodoBucket, dueLabel: undefined })}
            className="h-[34px] rounded-[10px] bg-white/[0.06] px-[10px] text-[12px] font-semibold text-white outline-none"
          >
            <option value="today" className="bg-[#1d1815]">
              Today
            </option>
            <option value="upcoming" className="bg-[#1d1815]">
              Upcoming
            </option>
            <option value="anytime" className="bg-[#1d1815]">
              Anytime
            </option>
          </select>
          <select
            value={task.list}
            onChange={(e) => onUpdate({ list: e.target.value })}
            className="h-[34px] rounded-[10px] bg-white/[0.06] px-[10px] text-[12px] font-semibold text-white outline-none"
          >
            {lists.map((l) => (
              <option key={l.name} value={l.name} className="bg-[#1d1815]">
                {l.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={onEditToggle}
            className="rounded-[10px] bg-[#2fb7a0] px-[12px] py-[6px] text-[12px] font-bold text-[#06201b]"
          >
            Done
          </button>
        </div>
      )}
    </div>
  )
}
