'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  CloudDownload,
  FileDiff,
  FolderGit2,
  GitBranch,
  GitCommitHorizontal,
  RefreshCw,
  Tag,
} from 'lucide-react'
import { getApiCandidates } from '@/lib/api'
import { cn } from '@/lib/utils'
import { useDevice } from '../../store'
import { Widget } from '../../ui'

type ChangedFile = {
  status: string
  file: string
  staged: boolean
}

type CommitItem = {
  hash: string
  subject: string
  author: string
  relativeTime: string
}

type GitPulsePayload = {
  ok: boolean
  repoPath?: string
  repoName?: string
  branch?: string
  upstream?: string | null
  ahead?: number
  behind?: number
  remoteUrl?: string | null
  latestTag?: string | null
  dirtyCount?: number
  stagedCount?: number
  unstagedCount?: number
  untrackedCount?: number
  changedFiles?: ChangedFile[]
  commits?: CommitItem[]
  checkedAt?: number
  error?: string
  actionOk?: boolean
  actionMessage?: string
}

type DiscoveredRepo = {
  name: string
  path: string
}

export function GitPulseWidget() {
  const device = useDevice()
  const repoPath = device.gitRepoPath || ''
  const [data, setData] = useState<GitPulsePayload | null>(null)
  const [repos, setRepos] = useState<DiscoveredRepo[]>([])
  const [loading, setLoading] = useState(true)
  const [busyAction, setBusyAction] = useState<'fetch' | 'pull' | 'push' | null>(null)
  const [banner, setBanner] = useState<{ text: string; ok: boolean } | null>(null)
  const [editingPath, setEditingPath] = useState(false)
  const [draftPath, setDraftPath] = useState(repoPath)
  const [mobileTab, setMobileTab] = useState<'commits' | 'changes'>('commits')
  const apiBaseRef = useRef<string | null>(null)

  const loadRepos = useCallback(async () => {
    const bases = apiBaseRef.current !== null ? [apiBaseRef.current] : getApiCandidates()
    for (const base of bases) {
      try {
        const res = await fetch(`${base}/api/git/repos`, { cache: 'no-store' })
        if (!res.ok) continue
        const json = (await res.json()) as { repos?: DiscoveredRepo[] }
        apiBaseRef.current = base
        if (Array.isArray(json.repos)) setRepos(json.repos)
        return
      } catch {
        // try next
      }
    }
  }, [])

  useEffect(() => {
    setDraftPath(repoPath)
  }, [repoPath])

  const load = useCallback(async () => {
    setLoading(true)
    const qs = repoPath ? `?path=${encodeURIComponent(repoPath)}` : ''
    const bases = apiBaseRef.current !== null ? [apiBaseRef.current] : getApiCandidates()
    for (const base of bases) {
      try {
        const res = await fetch(`${base}/api/git${qs}`, { cache: 'no-store' })
        if (!res.ok) continue
        const json = (await res.json()) as GitPulsePayload
        apiBaseRef.current = base
        setData(json)
        if (!json.ok) void loadRepos()
        setLoading(false)
        return
      } catch {
        // try next API base
      }
    }
    setLoading(false)
  }, [repoPath, loadRepos])

  useEffect(() => {
    load()
    const id = window.setInterval(load, 20_000)
    return () => window.clearInterval(id)
  }, [load])

  const runAction = async (action: 'fetch' | 'pull' | 'push') => {
    setBusyAction(action)
    setBanner(null)
    const bases = apiBaseRef.current !== null ? [apiBaseRef.current] : getApiCandidates()
    for (const base of bases) {
      try {
        const res = await fetch(`${base}/api/git/action`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action, path: repoPath }),
        })
        if (!res.ok) continue
        const json = (await res.json()) as GitPulsePayload
        apiBaseRef.current = base
        setData(json)
        if (json.actionMessage) {
          setBanner({ text: json.actionMessage, ok: json.actionOk !== false })
          window.setTimeout(() => setBanner(null), 3500)
        }
        break
      } catch {
        // try next
      }
    }
    setBusyAction(null)
  }

  const commitPath = (e: React.FormEvent) => {
    e.preventDefault()
    device.set({ gitRepoPath: draftPath.trim() })
    setEditingPath(false)
  }

  const statusTone = (status: string, staged: boolean) => {
    if (status === '?') return 'text-[#38bdf8] bg-[#38bdf8]/15 border-[#38bdf8]/30'
    if (status === 'D') return 'text-[#f0504f] bg-[#f0504f]/15 border-[#f0504f]/30'
    if (staged) return 'text-[#3fd07a] bg-[#3fd07a]/15 border-[#3fd07a]/30'
    return 'text-[#f59e0b] bg-[#f59e0b]/15 border-[#f59e0b]/30'
  }

  const dirtyCount = data?.dirtyCount ?? 0
  const commitCount = data?.commits?.length ?? 0

  return (
    <Widget
      className="flex flex-col overflow-hidden bg-[#12141c] p-3.5 sm:p-4"
      style={{ backgroundImage: 'radial-gradient(circle at 85% 10%, rgba(249,115,22,0.14), transparent 55%)' }}
    >
      {/* Top Row: Repo + Branch + Utility Icons */}
      <div className="flex items-center justify-between gap-2 pb-2.5 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[#f97316]/15 border border-[#f97316]/30 flex items-center justify-center shrink-0">
            <GitBranch className="w-4 h-4 text-[#f97316]" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-[15px] font-semibold text-white truncate">
                {data?.repoName || 'Git Pulse'}
              </span>
              {data?.latestTag && (
                <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/[0.07] text-[11px] font-mono text-white/80 shrink-0">
                  <Tag className="w-3 h-3 text-white/50" />
                  {data.latestTag}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2 mt-0.5 text-[12px] text-white/60">
              <span className="font-mono text-[#fb923c] truncate max-w-[150px]">{data?.branch || '…'}</span>
              {(data?.ahead ?? 0) > 0 && (
                <span className="inline-flex items-center gap-0.5 text-[#3fd07a] font-semibold tabular-nums">
                  <ArrowUp className="w-3 h-3" />
                  {data?.ahead}
                </span>
              )}
              {(data?.behind ?? 0) > 0 && (
                <span className="inline-flex items-center gap-0.5 text-[#38bdf8] font-semibold tabular-nums">
                  <ArrowDown className="w-3 h-3" />
                  {data?.behind}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              const next = !editingPath
              setEditingPath(next)
              if (next) void loadRepos()
            }}
            title="Switch repository"
            className={cn(
              'w-9 h-9 rounded-xl flex items-center justify-center transition-colors border',
              editingPath
                ? 'bg-[#f97316]/20 border-[#f97316]/40 text-[#fb923c]'
                : 'bg-white/[0.05] border-white/[0.08] text-white/70 hover:text-white hover:bg-white/[0.09]',
            )}
          >
            <FolderGit2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={load}
            title="Refresh git status"
            className="w-9 h-9 rounded-xl bg-white/[0.05] border border-white/[0.08] flex items-center justify-center text-white/70 hover:text-white hover:bg-white/[0.09] transition-colors"
          >
            <RefreshCw className={cn('w-4 h-4', loading && 'animate-spin')} />
          </button>
        </div>
      </div>

      {/* Repo Switcher Drawer */}
      {(editingPath || data?.ok === false) && (
        <div className="flex flex-col gap-2.5 shrink-0 mb-2.5 p-3 rounded-xl bg-white/[0.04] border border-white/[0.08]">
          {repos.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {repos.map((r) => {
                const active = (data?.repoPath || '').toLowerCase() === r.path.toLowerCase()
                return (
                  <button
                    key={r.path}
                    type="button"
                    onClick={() => {
                      setDraftPath(r.path)
                      device.set({ gitRepoPath: r.path })
                      setEditingPath(false)
                    }}
                    title={r.path}
                    className={cn(
                      'px-2.5 py-1.5 rounded-lg text-[12px] font-medium border transition-colors',
                      active
                        ? 'bg-[#f97316]/20 border-[#f97316]/45 text-[#fb923c]'
                        : 'bg-white/[0.04] border-white/[0.07] text-white/75 hover:bg-white/[0.09] hover:text-white',
                    )}
                  >
                    {r.name}
                  </button>
                )
              })}
            </div>
          )}
          <form onSubmit={commitPath} className="flex items-center gap-2">
            <input
              value={draftPath}
              onChange={(e) => setDraftPath(e.target.value)}
              placeholder="Any local repo path (blank = auto-detect)"
              className="flex-1 min-w-0 h-9 px-3 rounded-lg bg-white/[0.06] border border-white/[0.1] text-[12px] text-white placeholder:text-white/40 focus:outline-none focus:border-[#f97316]/60"
            />
            <button
              type="submit"
              className="h-9 px-3.5 rounded-lg bg-[#f97316] text-black text-[12px] font-semibold hover:brightness-110 transition"
            >
              Use
            </button>
          </form>
        </div>
      )}

      {/* Action Bar: Status Summary + Clear Fetch & Pull Buttons */}
      <div className="flex flex-wrap items-center justify-between gap-2 shrink-0 mb-3 px-3 py-2.5 rounded-xl bg-white/[0.04] border border-white/[0.07]">
        <div className="flex items-center gap-2 min-w-0 text-[12px] font-medium">
          {banner ? (
            <span
              className={cn(
                'px-2.5 py-1 rounded-lg truncate max-w-[200px]',
                banner.ok ? 'bg-[#f97316]/15 text-[#fb923c]' : 'bg-[#f0504f]/15 text-[#f0504f]',
              )}
            >
              {banner.text}
            </span>
          ) : data?.ok === false ? (
            <span className="text-[#f0504f] truncate">{data.error || 'Select a repository'}</span>
          ) : dirtyCount === 0 ? (
            <span className="inline-flex items-center gap-1.5 text-[#3fd07a]">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>Clean tree</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-[#f59e0b]">
              <FileDiff className="w-4 h-4 shrink-0" />
              <span className="tabular-nums">
                {dirtyCount} {dirtyCount === 1 ? 'change' : 'changes'}
              </span>
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void runAction('fetch')}
            disabled={busyAction !== null || data?.ok === false}
            className="h-9 inline-flex items-center gap-1.5 px-3.5 rounded-xl bg-[#f97316]/18 hover:bg-[#f97316]/28 border border-[#f97316]/40 text-[12px] font-semibold text-[#fb923c] transition-colors disabled:opacity-40"
          >
            <CloudDownload className={cn('w-4 h-4', busyAction === 'fetch' && 'animate-bounce')} />
            <span>{busyAction === 'fetch' ? 'Fetching…' : 'Fetch'}</span>
          </button>
          <button
            type="button"
            onClick={() => void runAction('pull')}
            disabled={busyAction !== null || data?.ok === false || dirtyCount > 0}
            title={dirtyCount > 0 ? 'Commit or stash changes before pulling' : 'git pull --ff-only'}
            className="h-9 inline-flex items-center gap-1.5 px-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-[12px] font-semibold text-white/85 transition-colors disabled:opacity-40"
          >
            <ArrowDown className="w-4 h-4 text-[#38bdf8]" />
            <span>{busyAction === 'pull' ? 'Pulling…' : 'Pull'}</span>
          </button>
          <button
            type="button"
            onClick={() => void runAction('push')}
            disabled={busyAction !== null || data?.ok === false}
            title="git push"
            className={cn(
              'h-9 inline-flex items-center gap-1.5 px-3 rounded-xl border text-[12px] font-semibold transition-colors disabled:opacity-40',
              (data?.ahead ?? 0) > 0
                ? 'bg-[#3fd07a]/18 hover:bg-[#3fd07a]/28 border-[#3fd07a]/45 text-[#3fd07a]'
                : 'bg-white/[0.06] hover:bg-white/[0.12] border-white/[0.1] text-white/85',
            )}
          >
            <ArrowUp className={cn('w-4 h-4 text-[#3fd07a]', busyAction === 'push' && 'animate-bounce')} />
            <span>{busyAction === 'push' ? 'Pushing…' : 'Push'}</span>
          </button>
        </div>
      </div>

      {/* Mobile Segmented Tabs (hidden on md+ where both panels show side-by-side) */}
      <div className="grid grid-cols-2 gap-1.5 p-1 mb-2.5 rounded-xl bg-white/[0.04] border border-white/[0.06] shrink-0 md:hidden">
        <button
          type="button"
          onClick={() => setMobileTab('commits')}
          className={cn(
            'h-8 rounded-lg text-[12px] font-semibold transition-colors flex items-center justify-center gap-1.5',
            mobileTab === 'commits' ? 'bg-white/[0.12] text-white' : 'text-white/55 hover:text-white/80',
          )}
        >
          <GitCommitHorizontal className="w-3.5 h-3.5 text-[#f97316]" />
          <span>Commits</span>
          <span className="text-[11px] text-white/50 tabular-nums">({commitCount})</span>
        </button>
        <button
          type="button"
          onClick={() => setMobileTab('changes')}
          className={cn(
            'h-8 rounded-lg text-[12px] font-semibold transition-colors flex items-center justify-center gap-1.5',
            mobileTab === 'changes' ? 'bg-white/[0.12] text-white' : 'text-white/55 hover:text-white/80',
          )}
        >
          <FileDiff className="w-3.5 h-3.5 text-[#f59e0b]" />
          <span>Changes</span>
          <span className="text-[11px] text-white/50 tabular-nums">({dirtyCount})</span>
        </button>
      </div>

      {/* Content Panels: Full-height single tab on mobile, spacious 2-col on md+ */}
      <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-2 gap-3 overflow-hidden">
        {/* Recent Commits */}
        <div
          className={cn(
            'flex-col min-h-0 rounded-xl bg-white/[0.03] border border-white/[0.06] p-3',
            mobileTab === 'commits' ? 'flex' : 'hidden md:flex',
          )}
        >
          <div className="flex items-center justify-between mb-2 shrink-0">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-white/50">
              Recent Commits
            </span>
            <span className="text-[11px] text-white/45 tabular-nums">{commitCount} latest</span>
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto space-y-2 pr-0.5">
            {commitCount === 0 ? (
              <div className="h-full flex items-center justify-center text-[13px] text-white/40 py-6">
                No commits found
              </div>
            ) : (
              data?.commits?.map((c) => (
                <div
                  key={c.hash}
                  className="p-2.5 rounded-xl bg-white/[0.035] hover:bg-white/[0.07] border border-white/[0.04] transition-colors"
                >
                  <div className="text-[13px] font-medium text-white/90 leading-snug line-clamp-2">
                    {c.subject}
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[11px] text-white/50 mt-1.5">
                    <span className="inline-flex items-center gap-1.5 min-w-0">
                      <span className="font-mono text-[#fb923c] bg-[#f97316]/12 px-1.5 py-0.5 rounded">
                        {c.hash}
                      </span>
                      <span className="truncate">{c.author}</span>
                    </span>
                    <span className="shrink-0">{c.relativeTime}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Working Tree */}
        <div
          className={cn(
            'flex-col min-h-0 rounded-xl bg-white/[0.03] border border-white/[0.06] p-3',
            mobileTab === 'changes' ? 'flex' : 'hidden md:flex',
          )}
        >
          <div className="flex items-center justify-between mb-2 shrink-0">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-white/50">
              Working Tree
            </span>
            <span className="text-[11px] text-white/45 tabular-nums">
              {dirtyCount} {dirtyCount === 1 ? 'file' : 'files'}
            </span>
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto space-y-1.5 pr-0.5">
            {(data?.changedFiles?.length ?? 0) === 0 ? (
              <div className="h-full flex items-center justify-center text-[13px] text-white/40 py-6">
                Everything committed
              </div>
            ) : (
              data?.changedFiles?.map((item, idx) => (
                <div
                  key={`${item.file}-${idx}`}
                  className="flex items-center gap-2.5 px-2.5 py-2 rounded-xl bg-white/[0.035] hover:bg-white/[0.07] transition-colors"
                >
                  <span
                    className={cn(
                      'w-6 h-6 shrink-0 rounded-md flex items-center justify-center text-[11px] font-bold border',
                      statusTone(item.status, item.staged),
                    )}
                  >
                    {item.status}
                  </span>
                  <span className="text-[12.5px] text-white/85 font-mono truncate">{item.file}</span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </Widget>
  )
}
