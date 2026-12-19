'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ChevronDown,
  CloudDownload,
  FileDiff,
  FolderGit2,
  GitBranch,
  GitCommitHorizontal,
  RefreshCw,
  Send,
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

function splitFilePath(full: string): { dir: string; name: string } {
  const idx = full.lastIndexOf('/')
  if (idx === -1) return { dir: '', name: full }
  return { dir: full.slice(0, idx + 1), name: full.slice(idx + 1) }
}

function commitBadgeColor(subject: string): string {
  const m = subject.match(/^(feat|fix|perf|ui|chore|refactor|docs|style|test)(\(|:)/i)
  if (!m) return '#f97316'
  const k = m[1].toLowerCase()
  if (k === 'feat') return '#46d4bb'
  if (k === 'fix') return '#f0504f'
  if (k === 'perf') return '#38bdf8'
  if (k === 'ui' || k === 'style') return '#a78bfa'
  return '#f59e0b'
}

export function GitPulseWidget() {
  const device = useDevice()
  const repoPath = device.gitRepoPath || ''
  const [data, setData] = useState<GitPulsePayload | null>(null)
  const [repos, setRepos] = useState<DiscoveredRepo[]>([])
  const [loading, setLoading] = useState(true)
  const [busyAction, setBusyAction] = useState<'fetch' | 'pull' | 'push' | 'commit' | 'commit_push' | null>(null)
  const [banner, setBanner] = useState<{ text: string; ok: boolean } | null>(null)
  const [editingPath, setEditingPath] = useState(false)
  const [draftPath, setDraftPath] = useState(repoPath)
  const [commitMsg, setCommitMsg] = useState('')
  const [mobileTab, setMobileTab] = useState<'commits' | 'changes'>('commits')
  const bannerTimerRef = useRef<number | null>(null)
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

  const showBanner = (text: string, ok: boolean) => {
    if (bannerTimerRef.current !== null) window.clearTimeout(bannerTimerRef.current)
    setBanner({ text, ok })
    bannerTimerRef.current = window.setTimeout(() => {
      bannerTimerRef.current = null
      setBanner(null)
    }, 5000)
  }

  const runAction = async (action: 'fetch' | 'pull' | 'push' | 'commit' | 'commit_push') => {
    setBusyAction(action)
    setBanner(null)
    const bases = apiBaseRef.current !== null ? [apiBaseRef.current] : getApiCandidates()
    let handled = false
    for (const base of bases) {
      try {
        const res = await fetch(`${base}/api/git/action`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action,
            path: repoPath,
            ...(action === 'commit' || action === 'commit_push' ? { message: commitMsg } : {}),
          }),
        })
        if (!res.ok) {
          showBanner(`Request failed (${res.status})`, false)
          handled = true
          continue
        }
        const json = (await res.json()) as GitPulsePayload
        apiBaseRef.current = base
        setData(json)
        handled = true
        if (json.actionMessage) {
          showBanner(json.actionMessage, json.actionOk !== false)
        } else if (json.error) {
          showBanner(json.error, false)
        }
        if ((action === 'commit' || action === 'commit_push') && json.ok !== false && json.actionOk !== false) {
          setCommitMsg('')
        }
        break
      } catch (err) {
        if (!handled) {
          showBanner(err instanceof Error ? err.message : 'Action failed', false)
        }
      }
    }
    if (!handled) {
      showBanner('Server unreachable', false)
    }
    setBusyAction(null)
  }

  const commitPath = (e: React.FormEvent) => {
    e.preventDefault()
    device.set({ gitRepoPath: draftPath.trim() })
    setEditingPath(false)
  }

  const statusMeta = (status: string, staged: boolean) => {
    if (status === '?') return { label: 'NEW', cls: 'text-[#38bdf8] bg-[#38bdf8]/15 border-[#38bdf8]/30' }
    if (status === 'D') return { label: 'DEL', cls: 'text-[#f0504f] bg-[#f0504f]/15 border-[#f0504f]/30' }
    if (status === 'A') return { label: 'ADD', cls: 'text-[#3fd07a] bg-[#3fd07a]/15 border-[#3fd07a]/30' }
    if (staged) return { label: 'STG', cls: 'text-[#3fd07a] bg-[#3fd07a]/15 border-[#3fd07a]/30' }
    return { label: 'MOD', cls: 'text-[#f59e0b] bg-[#f59e0b]/15 border-[#f59e0b]/30' }
  }

  const dirtyCount = data?.dirtyCount ?? 0
  const commitCount = data?.commits?.length ?? 0
  const ahead = data?.ahead ?? 0
  const behind = data?.behind ?? 0

  const glowRgba =
    data?.ok === false
      ? 'rgba(240,80,79,0.14)'
      : dirtyCount > 0
        ? 'rgba(245,158,11,0.14)'
        : ahead > 0
          ? 'rgba(63,208,122,0.14)'
          : behind > 0
            ? 'rgba(56,189,248,0.14)'
            : 'rgba(249,115,22,0.12)'

  return (
    <Widget
      className="flex flex-col overflow-hidden bg-[#101219] p-4 sm:p-5"
      style={{
        backgroundImage: `radial-gradient(circle at 88% 8%, ${glowRgba}, transparent 52%), radial-gradient(circle at 12% 95%, rgba(249,115,22,0.06), transparent 45%)`,
      }}
    >
      <div className="@container flex-1 flex flex-col min-h-0">
        {/* Top Identity & Sync Header */}
        <div className="flex items-start justify-between gap-3 pb-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="relative w-11 h-11 rounded-2xl bg-gradient-to-br from-[#f97316]/25 to-[#f97316]/5 border border-[#f97316]/35 flex items-center justify-center shrink-0 shadow-[0_0_24px_rgba(249,115,22,0.15)]">
              <GitBranch className="w-5 h-5 text-[#fb923c]" />
              {dirtyCount === 0 && data?.ok !== false && (
                <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-[#3fd07a] ring-2 ring-[#101219]" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                <button
                  type="button"
                  onClick={() => {
                    const next = !editingPath
                    setEditingPath(next)
                    if (next) void loadRepos()
                  }}
                  title="Switch local repository"
                  className="inline-flex items-center gap-1.5 text-[17px] font-bold tracking-tight text-white hover:text-[#fb923c] transition-colors min-w-0"
                >
                  <span className="truncate">{data?.repoName || 'Git Pulse'}</span>
                  <ChevronDown className={cn('w-4 h-4 text-white/45 shrink-0 transition-transform', editingPath && 'rotate-180')} />
                </button>
                {data?.latestTag && (
                  <span className="hidden @[420px]:inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/[0.07] border border-white/[0.08] text-[11px] font-mono text-white/80 shrink-0">
                    <Tag className="w-3 h-3 text-[#f97316]" />
                    {data.latestTag}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 mt-1">
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-[#f97316]/12 border border-[#f97316]/25 font-mono text-[12px] font-medium text-[#fb923c] truncate max-w-[180px]">
                  {data?.branch || '…'}
                </span>
                {ahead > 0 && (
                  <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-md bg-[#3fd07a]/15 border border-[#3fd07a]/30 text-[#3fd07a] text-[11px] font-bold tabular-nums">
                    <ArrowUp className="w-3 h-3" />
                    {ahead} ahead
                  </span>
                )}
                {behind > 0 && (
                  <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-md bg-[#38bdf8]/15 border border-[#38bdf8]/30 text-[#38bdf8] text-[11px] font-bold tabular-nums">
                    <ArrowDown className="w-3 h-3" />
                    {behind} behind
                  </span>
                )}
                {ahead === 0 && behind === 0 && data?.ok !== false && (
                  <span className="text-[11px] text-white/45 font-medium">in sync</span>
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
                  ? 'bg-[#f97316]/20 border-[#f97316]/45 text-[#fb923c]'
                  : 'bg-white/[0.05] border-white/[0.08] text-white/65 hover:text-white hover:bg-white/[0.1]',
              )}
            >
              <FolderGit2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={load}
              title="Refresh git status"
              className="w-9 h-9 rounded-xl bg-white/[0.05] border border-white/[0.08] flex items-center justify-center text-white/65 hover:text-white hover:bg-white/[0.1] transition-colors"
            >
              <RefreshCw className={cn('w-4 h-4', loading && 'animate-spin')} />
            </button>
          </div>
        </div>

        {/* Repo Switcher Drawer */}
        {(editingPath || data?.ok === false) && (
          <div className="flex flex-col gap-2.5 shrink-0 mb-3 p-3 rounded-2xl bg-black/30 border border-white/[0.08]">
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
                        'px-3 py-1.5 rounded-xl text-[12px] font-semibold border transition-colors',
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
                aria-label="Local repository path"
                value={draftPath}
                onChange={(e) => setDraftPath(e.target.value)}
                placeholder="Any local repo path (blank = auto-detect)…"
                className="flex-1 min-w-0 h-9 px-3 rounded-xl bg-white/[0.06] border border-white/[0.1] text-[13px] text-white placeholder:text-white/40"
              />
              <button
                type="submit"
                className="h-9 px-4 rounded-xl bg-[#f97316] text-black text-[12px] font-bold hover:brightness-110 transition"
              >
                Use
              </button>
            </form>
          </div>
        )}

        {/* Unified Sync Control Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 shrink-0 mb-3 px-3 py-2.5 rounded-2xl bg-white/[0.035] border border-white/[0.07]">
          <div className="flex items-center gap-2 min-w-0 text-[13px] font-medium">
            {banner ? (
              <span
                className={cn(
                  'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[12px] font-semibold break-words',
                  banner.ok ? 'bg-[#3fd07a]/15 text-[#3fd07a] border border-[#3fd07a]/25' : 'bg-[#f0504f]/15 text-[#f0504f] border border-[#f0504f]/25',
                )}
              >
                {banner.text}
              </span>
            ) : data?.ok === false ? (
              <span className="text-[#f0504f] truncate">{data.error || 'Select a repository'}</span>
            ) : dirtyCount === 0 ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-[#3fd07a]/10 border border-[#3fd07a]/20 text-[#3fd07a] text-[12px] font-semibold">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>Clean working tree</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-[#f59e0b]/12 border border-[#f59e0b]/25 text-[#f59e0b] text-[12px] font-semibold">
                <FileDiff className="w-3.5 h-3.5 shrink-0" />
                <span className="tabular-nums">
                  {dirtyCount} {dirtyCount === 1 ? 'uncommitted file' : 'uncommitted files'}
                </span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0 rounded-xl bg-black/25 p-1 border border-white/[0.05]">
            <button
              type="button"
              onClick={() => void runAction('fetch')}
              disabled={busyAction !== null || data?.ok === false}
              title="git fetch --all --prune (check remote updates without modifying local files)"
              className="h-9 inline-flex items-center gap-1.5 px-3 rounded-lg bg-[#f97316]/16 hover:bg-[#f97316]/28 text-[12.5px] font-semibold text-[#fb923c] transition-colors disabled:opacity-40"
            >
              <CloudDownload className={cn('w-3.5 h-3.5', busyAction === 'fetch' && 'animate-bounce')} />
              <span>{busyAction === 'fetch' ? 'Fetching…' : 'Fetch'}</span>
            </button>
            <button
              type="button"
              onClick={() => void runAction('pull')}
              disabled={busyAction !== null || data?.ok === false}
              title="git pull --ff-only (download and merge remote commits)"
              className={cn(
                'h-9 inline-flex items-center gap-1.5 px-3 rounded-lg text-[12.5px] font-semibold transition-colors disabled:opacity-40',
                behind > 0
                  ? 'bg-[#38bdf8]/22 hover:bg-[#38bdf8]/32 text-[#38bdf8]'
                  : 'bg-white/[0.05] hover:bg-white/[0.11] text-white/85',
              )}
            >
              <ArrowDown className={cn('w-3.5 h-3.5 text-[#38bdf8]', busyAction === 'pull' && 'animate-bounce')} />
              <span>{busyAction === 'pull' ? 'Pulling…' : 'Pull'}</span>
            </button>
            <button
              type="button"
              onClick={() => void runAction('push')}
              disabled={busyAction !== null || data?.ok === false}
              title="git push (upload committed changes to remote)"
              className={cn(
                'h-9 inline-flex items-center gap-1.5 px-3 rounded-lg text-[12.5px] font-semibold transition-colors disabled:opacity-40',
                ahead > 0
                  ? 'bg-[#3fd07a]/22 hover:bg-[#3fd07a]/32 text-[#3fd07a]'
                  : 'bg-white/[0.05] hover:bg-white/[0.11] text-white/85',
              )}
            >
              <ArrowUp className={cn('w-3.5 h-3.5 text-[#3fd07a]', busyAction === 'push' && 'animate-bounce')} />
              <span>{busyAction === 'push' ? 'Pushing…' : 'Push'}</span>
            </button>
          </div>
        </div>

        {/* Sleek Inline Commit & Push Bar (when working tree has edits) */}
        {dirtyCount > 0 && (
          <div className="flex flex-wrap items-center gap-2 shrink-0 mb-3 p-2.5 rounded-2xl bg-[#161923] border border-[#f59e0b]/25">
            <input
              aria-label="Git commit message"
              value={commitMsg}
              onChange={(e) => setCommitMsg(e.target.value)}
              placeholder="Commit message (e.g. feat: update widget)…"
              className="flex-1 min-w-[160px] h-9 px-3 rounded-xl bg-black/40 border border-white/[0.08] text-[13px] text-white placeholder:text-white/35"
            />
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => void runAction('commit')}
                disabled={busyAction !== null}
                className="h-9 px-3 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] text-[12px] font-semibold text-white transition-colors disabled:opacity-40"
              >
                {busyAction === 'commit' ? 'Committing…' : 'Commit'}
              </button>
              <button
                type="button"
                onClick={() => void runAction('commit_push')}
                disabled={busyAction !== null}
                className="h-9 inline-flex items-center gap-1.5 px-3.5 rounded-xl bg-gradient-to-r from-[#3fd07a] to-[#2fc4a8] text-[#051812] text-[12px] font-bold hover:brightness-110 transition disabled:opacity-40"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{busyAction === 'commit_push' ? 'Pushing…' : 'Commit & Push'}</span>
              </button>
            </div>
          </div>
        )}

        {/* Container-Responsive Segmented Tabs (hidden when container >= 560px) */}
        <div className="grid grid-cols-2 gap-1.5 p-1 mb-3 rounded-xl bg-white/[0.04] border border-white/[0.06] shrink-0 @[560px]:hidden">
          <button
            type="button"
            onClick={() => setMobileTab('commits')}
            className={cn(
              'h-9 rounded-lg text-[13px] font-semibold transition-colors flex items-center justify-center gap-1.5',
              mobileTab === 'commits' ? 'bg-white/[0.12] text-white' : 'text-white/55 hover:text-white/85',
            )}
          >
            <GitCommitHorizontal className="w-4 h-4 text-[#f97316]" />
            <span>Commits</span>
            <span className="text-[12px] text-white/50 tabular-nums">({commitCount})</span>
          </button>
          <button
            type="button"
            onClick={() => setMobileTab('changes')}
            className={cn(
              'h-9 rounded-lg text-[13px] font-semibold transition-colors flex items-center justify-center gap-1.5',
              mobileTab === 'changes' ? 'bg-white/[0.12] text-white' : 'text-white/55 hover:text-white/85',
            )}
          >
            <FileDiff className="w-4 h-4 text-[#f59e0b]" />
            <span>Changes</span>
            <span className="text-[12px] text-white/50 tabular-nums">({dirtyCount})</span>
          </button>
        </div>

        {/* Content Panels: Commit Timeline + Working Tree */}
        <div className="flex-1 min-h-0 grid grid-cols-1 @[560px]:grid-cols-2 gap-3 overflow-hidden">
          {/* Recent Commits Timeline */}
          <div
            className={cn(
              'flex-col min-h-0 rounded-2xl bg-white/[0.025] border border-white/[0.06] p-3.5',
              mobileTab === 'commits' ? 'flex' : 'hidden @[560px]:flex',
            )}
          >
            <div className="flex items-center justify-between mb-3 shrink-0">
              <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-white/45">
                Commit History
              </span>
              <span className="text-[11px] font-mono text-white/40 tabular-nums">{commitCount} recent</span>
            </div>
            <div className="tc-noscroll flex-1 min-h-0 overflow-y-auto pr-0.5">
              {commitCount === 0 ? (
                <div className="h-full flex items-center justify-center text-[13px] text-white/40 py-6">
                  No commits found
                </div>
              ) : (
                <div className="relative pl-4 space-y-2.5 before:content-[''] before:absolute before:left-[5px] before:top-2 before:bottom-2 before:w-[1.5px] before:bg-white/[0.08]">
                  {data?.commits?.map((c, idx) => {
                    const dotColor = commitBadgeColor(c.subject)
                    const isHead = idx === 0
                    return (
                      <div
                        key={c.hash}
                        className={cn(
                          'relative p-2.5 rounded-xl border transition-colors',
                          isHead
                            ? 'bg-white/[0.055] border-white/[0.1]'
                            : 'bg-white/[0.025] hover:bg-white/[0.055] border-white/[0.04]',
                        )}
                      >
                        <span
                          className="absolute -left-[14.5px] top-3.5 w-2.5 h-2.5 rounded-full ring-2 ring-[#101219]"
                          style={{
                            backgroundColor: dotColor,
                            boxShadow: isHead ? `0 0 10px ${dotColor}` : undefined,
                          }}
                        />
                        <div className="text-[13.5px] font-medium text-white/95 leading-snug line-clamp-2">
                          {c.subject}
                        </div>
                        <div className="flex items-center justify-between gap-2 text-[11.5px] text-white/50 mt-1.5">
                          <span className="inline-flex items-center gap-2 min-w-0">
                            <span
                              className="font-mono text-[11px] font-semibold px-1.5 py-0.5 rounded-md"
                              style={{ color: dotColor, backgroundColor: `${dotColor}18` }}
                            >
                              {c.hash}
                            </span>
                            <span className="truncate">{c.author}</span>
                          </span>
                          <span className="shrink-0 text-white/40">{c.relativeTime}</span>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Working Tree */}
          <div
            className={cn(
              'flex-col min-h-0 rounded-2xl bg-white/[0.025] border border-white/[0.06] p-3.5',
              mobileTab === 'changes' ? 'flex' : 'hidden @[560px]:flex',
            )}
          >
            <div className="flex items-center justify-between mb-3 shrink-0">
              <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-white/45">
                Working Tree
              </span>
              <span className="text-[11px] font-mono text-white/40 tabular-nums">
                {dirtyCount} {dirtyCount === 1 ? 'file' : 'files'}
              </span>
            </div>
            <div className="tc-noscroll flex-1 min-h-0 overflow-y-auto space-y-2 pr-0.5">
              {(data?.changedFiles?.length ?? 0) === 0 ? (
                <div className="h-full flex flex-col items-center justify-center gap-2 text-center py-6">
                  <div className="w-10 h-10 rounded-full bg-[#3fd07a]/10 border border-[#3fd07a]/20 flex items-center justify-center">
                    <CheckCircle2 className="w-5 h-5 text-[#3fd07a]" />
                  </div>
                  <div className="text-[13px] font-semibold text-white/75">Everything committed</div>
                  <div className="text-[11.5px] text-white/40">No local modifications pending</div>
                </div>
              ) : (
                data?.changedFiles?.map((item, idx) => {
                  const meta = statusMeta(item.status, item.staged)
                  const { dir, name } = splitFilePath(item.file)
                  return (
                    <div
                      key={`${item.file}-${idx}`}
                      className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl bg-white/[0.035] hover:bg-white/[0.07] border border-white/[0.04] transition-colors"
                    >
                      <span
                        className={cn(
                          'px-1.5 py-0.5 shrink-0 rounded-md flex items-center justify-center text-[10px] font-bold tracking-wider border',
                          meta.cls,
                        )}
                      >
                        {meta.label}
                      </span>
                      <div className="min-w-0 font-mono text-[12.5px] truncate">
                        {dir && <span className="text-white/40">{dir}</span>}
                        <span className="text-white/95 font-medium">{name}</span>
                      </div>
                    </div>
                  )
                })
              )}
            </div>
          </div>
        </div>
      </div>
    </Widget>
  )
}
