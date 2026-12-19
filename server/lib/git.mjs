import { execFile } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

function runGit(cwd, args, timeout = 8000) {
  return new Promise((resolve) => {
    execFile(
      'git',
      args,
      {
        cwd,
        timeout,
        windowsHide: true,
        maxBuffer: 1024 * 1024,
        env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' },
      },
      (err, stdout, stderr) => {
        resolve({
          ok: !err,
          stdout: String(stdout || '').trimEnd(),
          stderr: String(stderr || '').trim(),
        })
      },
    )
  })
}

export function discoverGitRepos(limit = 20) {
  const found = []
  const seen = new Set()
  const addRepo = (dir) => {
    const resolved = path.resolve(dir)
    const key = process.platform === 'win32' ? resolved.toLowerCase() : resolved
    if (seen.has(key)) return
    seen.add(key)
    found.push({ name: path.basename(resolved) || resolved, path: resolved })
  }

  const hasGit = (dir) => {
    try {
      return fs.existsSync(path.join(dir, '.git'))
    } catch {
      return false
    }
  }

  if (hasGit(process.cwd())) addRepo(process.cwd())

  const home = os.homedir()
  const roots = [
    path.join(home, 'Projects'),
    path.join(home, 'projects'),
    path.join(home, 'Code'),
    path.join(home, 'code'),
    path.join(home, 'Dev'),
    path.join(home, 'dev'),
    path.join(home, 'GitHub'),
    path.join(home, 'Documents', 'GitHub'),
    path.join(home, 'repos'),
    path.join(home, 'src'),
    path.join(home, 'workspace'),
    path.join(home, 'Desktop'),
    path.join(home, 'Downloads'),
  ]

  for (const root of roots) {
    if (found.length >= limit) break
    try {
      if (!fs.existsSync(root)) continue
      if (hasGit(root)) addRepo(root)
      const entries = fs.readdirSync(root, { withFileTypes: true })
      for (const entry of entries) {
        if (found.length >= limit) break
        if (!entry.isDirectory()) continue
        if (entry.name.startsWith('.') || entry.name === 'node_modules') continue
        const sub = path.join(root, entry.name)
        if (hasGit(sub)) addRepo(sub)
      }
    } catch {}
  }

  return found
}

function resolveRepoDir(inputPath) {
  const candidate = String(inputPath || '').trim()
  if (candidate) {
    const resolved = path.resolve(candidate)
    if (fs.existsSync(resolved)) return resolved
  }
  if (fs.existsSync(path.join(process.cwd(), '.git'))) return process.cwd()
  const discovered = discoverGitRepos(1)
  if (discovered.length > 0) return discovered[0].path
  return process.cwd()
}

export async function getGitPulseState(inputPath = '') {
  const cwd = resolveRepoDir(inputPath)
  const rootRes = await runGit(cwd, ['rev-parse', '--show-toplevel'])
  if (!rootRes.ok || !rootRes.stdout) {
    return {
      ok: false,
      repoPath: cwd,
      repoName: path.basename(cwd) || 'Repository',
      error: rootRes.stderr || 'Not a git repository',
      checkedAt: Date.now(),
    }
  }

  const repoPath = rootRes.stdout
  const repoName = path.basename(repoPath)

  const [statusRes, logRes, remoteRes, tagRes] = await Promise.all([
    runGit(repoPath, ['status', '--porcelain=v2', '--branch']),
    runGit(repoPath, ['log', '-n', '10', '--pretty=format:%h%x09%s%x09%an%x09%cr']),
    runGit(repoPath, ['remote', 'get-url', 'origin']),
    runGit(repoPath, ['describe', '--tags', '--abbrev=0']),
  ])

  let branch = 'HEAD'
  let upstream = null
  let ahead = 0
  let behind = 0
  const changedFiles = []
  let stagedCount = 0
  let unstagedCount = 0
  let untrackedCount = 0

  for (const line of statusRes.stdout.split(/\r?\n/)) {
    if (!line) continue
    if (line.startsWith('# branch.head ')) {
      branch = line.slice('# branch.head '.length).trim()
    } else if (line.startsWith('# branch.upstream ')) {
      upstream = line.slice('# branch.upstream '.length).trim()
    } else if (line.startsWith('# branch.ab ')) {
      const m = line.match(/\+(\d+)\s+-(\d+)/)
      if (m) {
        ahead = Number(m[1] || 0)
        behind = Number(m[2] || 0)
      }
    } else if (line.startsWith('? ')) {
      untrackedCount++
      if (changedFiles.length < 25) {
        changedFiles.push({ status: '?', file: line.slice(2).trim(), staged: false })
      }
    } else if (line.startsWith('1 ') || line.startsWith('2 ')) {
      const parts = line.split(' ')
      const xy = parts[1] || '..'
      const x = xy[0]
      const y = xy[1]
      if (x && x !== '.') stagedCount++
      if (y && y !== '.') unstagedCount++
      const file = line.startsWith('2 ')
        ? parts.slice(9).join(' ').split('\t')[0]
        : parts.slice(8).join(' ')
      if (changedFiles.length < 25) {
        const status = x !== '.' ? x : y
        changedFiles.push({ status, file, staged: x !== '.' })
      }
    }
  }

  const commits = logRes.ok && logRes.stdout
    ? logRes.stdout
        .split(/\r?\n/)
        .filter(Boolean)
        .map((line) => {
          const [hash = '', subject = '', author = '', relativeTime = ''] = line.split('\t')
          return { hash, subject, author, relativeTime }
        })
    : []

  return {
    ok: true,
    repoPath,
    repoName,
    branch,
    upstream,
    ahead,
    behind,
    remoteUrl: remoteRes.ok ? remoteRes.stdout : null,
    latestTag: tagRes.ok ? tagRes.stdout : null,
    dirtyCount: stagedCount + unstagedCount + untrackedCount,
    stagedCount,
    unstagedCount,
    untrackedCount,
    changedFiles,
    commits,
    checkedAt: Date.now(),
  }
}

export async function runGitPulseAction({ action, path: inputPath = '', message = '' } = {}) {
  const cwd = resolveRepoDir(inputPath)
  const rootRes = await runGit(cwd, ['rev-parse', '--show-toplevel'])
  if (!rootRes.ok || !rootRes.stdout) {
    return { ok: false, error: rootRes.stderr || 'Not a git repository' }
  }
  const repoPath = rootRes.stdout

  if (action === 'fetch') {
    const res = await runGit(repoPath, ['fetch', '--all', '--prune'], 15000)
    const state = await getGitPulseState(repoPath)
    return { ...state, ok: res.ok, actionOk: res.ok, actionMessage: res.ok ? 'Fetched remotes' : res.stderr || 'Fetch failed' }
  }

  if (action === 'pull') {
    const res = await runGit(repoPath, ['pull', '--ff-only'], 15000)
    const state = await getGitPulseState(repoPath)
    const errLine = res.stderr.split(/\r?\n/).find((l) => /fatal:|error:|aborting/i.test(l)) || res.stderr
    return { ...state, ok: res.ok, actionOk: res.ok, actionMessage: res.ok ? (res.stdout || 'Up to date') : errLine || 'Pull failed' }
  }

  if (action === 'commit' || action === 'commit_push') {
    const msg = String(message || '').trim() || 'chore: update via TACTILE'
    const addRes = await runGit(repoPath, ['add', '-A'], 10000)
    if (!addRes.ok) {
      const state = await getGitPulseState(repoPath)
      return { ...state, ok: false, actionOk: false, actionMessage: addRes.stderr || 'git add failed' }
    }
    const commitRes = await runGit(repoPath, ['commit', '-m', msg], 15000)
    if (!commitRes.ok) {
      const state = await getGitPulseState(repoPath)
      const nothing = /nothing to commit/i.test(commitRes.stdout + commitRes.stderr)
      return {
        ...state,
        ok: false,
        actionOk: false,
        actionMessage: nothing ? 'Nothing to commit' : commitRes.stderr || commitRes.stdout || 'Commit failed',
      }
    }
    if (action === 'commit') {
      const state = await getGitPulseState(repoPath)
      return { ...state, actionOk: true, actionMessage: `Committed: ${msg}` }
    }
    let pushRes = await runGit(repoPath, ['push'], 20000)
    if (!pushRes.ok && /has no upstream branch/i.test(pushRes.stderr)) {
      pushRes = await runGit(repoPath, ['push', '-u', 'origin', 'HEAD'], 20000)
    }
    const state = await getGitPulseState(repoPath)
    const errLine = pushRes.stderr.split(/\r?\n/).find((l) => /fatal:|error:|rejected/i.test(l)) || pushRes.stderr
    return {
      ...state,
      ok: pushRes.ok,
      actionOk: pushRes.ok,
      actionMessage: pushRes.ok ? 'Committed & pushed' : errLine || 'Committed locally, push failed',
    }
  }

  if (action === 'push') {
    const pre = await getGitPulseState(repoPath)
    if (pre.dirtyCount > 0 && pre.ahead === 0) {
      return {
        ...pre,
        ok: false,
        actionOk: false,
        actionMessage: 'Uncommitted changes — commit first',
      }
    }
    let res = await runGit(repoPath, ['push'], 20000)
    if (!res.ok && /has no upstream branch/i.test(res.stderr)) {
      res = await runGit(repoPath, ['push', '-u', 'origin', 'HEAD'], 20000)
    }
    const state = await getGitPulseState(repoPath)
    const upToDate = res.stderr.includes('Everything up-to-date') || res.stdout.includes('Everything up-to-date')
    const errLine = res.stderr.split(/\r?\n/).find((l) => /fatal:|error:|rejected/i.test(l)) || res.stderr
    return {
      ...state,
      ok: res.ok,
      actionOk: res.ok,
      actionMessage: res.ok ? (upToDate ? 'Up to date' : 'Pushed to remote') : errLine || 'Push failed',
    }
  }

  if (action && action !== 'refresh') {
    return { ok: false, actionOk: false, error: `Unknown git action: ${String(action)}` }
  }
  const state = await getGitPulseState(repoPath)
  return { ...state, actionOk: true, actionMessage: 'Refreshed' }
}
