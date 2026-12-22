import type {
  GitBranch,
  GitChange,
  GitChangeKind,
  GitCloneProgress,
  GitCommit,
  GitCommitFile,
  GitFailure,
  GitFailureKind,
  GitHubRepoRef
} from './contracts'

/** Links shown to the user when git or GitHub sign-in is not set up. */
export const GIT_DOWNLOAD_URL = 'https://git-scm.com/downloads'
export const GITHUB_DEVICE_LOGIN_URL = 'https://github.com/login/device'
export const GITHUB_DEVELOPER_SETTINGS_URL = 'https://github.com/settings/developers'
export const MAX_COMMIT_MESSAGE_LENGTH = 8_000
export const MAX_BRANCH_NAME_LENGTH = 200
export const MAX_DIFF_CHARS = 240_000
export const CLONE_URL_EXAMPLE = 'https://github.com/owner/repo'

/* -------------------------------------------------------------------------- */
/* Status                                                                      */
/* -------------------------------------------------------------------------- */

/** Porcelain v1 XY codes that mean "this file is in a merge conflict". */
const CONFLICT_CODES = new Set(['DD', 'AU', 'UD', 'UA', 'DU', 'AA', 'UU'])

function kindFromStatusChar(code: string): GitChangeKind {
  switch (code) {
    case 'M':
      return 'modified'
    case 'A':
      return 'added'
    case 'D':
      return 'deleted'
    case 'R':
      return 'renamed'
    case 'C':
      return 'copied'
    case 'T':
      return 'typechanged'
    case 'U':
      return 'conflicted'
    case '?':
      return 'untracked'
    default:
      return 'other'
  }
}

/**
 * Parses `git status --porcelain=v1 -z --untracked-files=all`.
 * A file with both staged and unstaged edits becomes two entries: one for the
 * index (staged) and one for the worktree. Rename and copy entries read the
 * next NUL token as the original path.
 */
export function parsePorcelainStatus(output: string): GitChange[] {
  const tokens = output.split('\0')
  const changes: GitChange[] = []
  let index = 0

  while (index < tokens.length) {
    const token = tokens[index] ?? ''
    index += 1
    if (token.length < 4) continue

    const x = token[0] ?? ' '
    const y = token[1] ?? ' '
    const path = token.slice(3)
    if (path.length === 0) continue

    let originalPath: string | null = null
    if (x === 'R' || x === 'C' || y === 'R' || y === 'C') {
      const original = tokens[index] ?? ''
      index += 1
      originalPath = original.length > 0 ? original : null
    }

    if (x === '?' && y === '?') {
      changes.push({ path, originalPath: null, kind: 'untracked', staged: false, code: '??' })
      continue
    }
    if (x === '!' && y === '!') continue

    if (CONFLICT_CODES.has(`${x}${y}`)) {
      changes.push({ path, originalPath, kind: 'conflicted', staged: false, code: `${x}${y}` })
      continue
    }

    if (x !== ' ') {
      changes.push({ path, originalPath, kind: kindFromStatusChar(x), staged: true, code: x })
    }
    if (y !== ' ') {
      changes.push({ path, originalPath: null, kind: kindFromStatusChar(y), staged: false, code: y })
    }
  }

  return changes
}

/* -------------------------------------------------------------------------- */
/* Ahead / behind                                                              */
/* -------------------------------------------------------------------------- */

/**
 * Parses `git rev-list --left-right --count HEAD...@{upstream}`: the first
 * number is how many commits HEAD is ahead, the second how many it is behind.
 */
export function parseAheadBehind(output: string): { ahead: number; behind: number } | null {
  const match = /^(\d+)\s+(\d+)\s*$/m.exec(output.trim())
  if (!match) return null
  return { ahead: Number(match[1]), behind: Number(match[2]) }
}

/* -------------------------------------------------------------------------- */
/* Remotes and GitHub URLs                                                     */
/* -------------------------------------------------------------------------- */

export interface RemoteEntry {
  name: string
  url: string
}

/** Parses `git remote -v` and returns the fetch URL of each remote, in order. */
export function parseRemotes(output: string): RemoteEntry[] {
  const seen = new Map<string, string>()
  for (const rawLine of output.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (line.length === 0) continue
    const match = /^(\S+)\t(.+)\s+\((fetch|push)\)$/.exec(line)
    if (!match) continue
    const [, name, url, kind] = match
    if (!name || !url || kind !== 'fetch') continue
    if (!seen.has(name)) seen.set(name, url)
  }
  return Array.from(seen, ([name, url]) => ({ name, url }))
}

/**
 * Reads a GitHub repository reference from an HTTPS or SSH git URL.
 * Returns null for any other host or for malformed input.
 */
export function parseGitHubRemote(raw: string): GitHubRepoRef | null {
  const url = raw.trim()
  if (url.length === 0 || url.length > 2048) return null

  let host: string
  let path: string
  const scpLike = /^(?:[^@/\s]+@)?([^:/\s]+):(.+)$/.exec(url)

  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(url)) {
    try {
      const parsed = new URL(url)
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:' && parsed.protocol !== 'ssh:') {
        return null
      }
      host = parsed.hostname
      path = parsed.pathname.replace(/^\/+/, '')
    } catch {
      return null
    }
  } else if (scpLike) {
    host = scpLike[1] ?? ''
    path = scpLike[2] ?? ''
  } else {
    return null
  }

  if (host.toLowerCase() !== 'github.com') return null

  const parts = path
    .replace(/\/+$/, '')
    .split('/')
    .filter((part) => part.length > 0)
  if (parts.length !== 2) return null

  const owner = parts[0] ?? ''
  const repo = (parts[1] ?? '').replace(/\.git$/i, '')
  if (!/^[A-Za-z0-9._-]+$/.test(owner) || !/^[A-Za-z0-9._-]+$/.test(repo)) return null

  return { owner, repo, webUrl: `https://github.com/${owner}/${repo}` }
}

/**
 * Accepts a GitHub repository URL in HTTPS or SSH form and returns the HTTPS
 * clone URL, so git uses the stored GitHub token for private repositories.
 */
export function normalizeCloneUrl(raw: string): string | null {
  const ref = parseGitHubRemote(raw)
  if (!ref) return null
  return `https://github.com/${ref.owner}/${ref.repo}.git`
}

/* -------------------------------------------------------------------------- */
/* Branches                                                                    */
/* -------------------------------------------------------------------------- */

/** Checks a branch name against the rules git itself enforces. */
export function validateBranchName(raw: unknown): string | null {
  if (typeof raw !== 'string') return 'Enter a branch name.'
  const name = raw.trim()
  if (name.length === 0) return 'Enter a branch name.'
  if (name.length > MAX_BRANCH_NAME_LENGTH) return 'The branch name is too long.'
  if (name.startsWith('-')) return 'The branch name cannot start with a dash.'
  if (/\s/.test(name)) return 'The branch name cannot contain spaces.'
  if (name === '@' || name === 'HEAD') return 'Choose another branch name.'
  if (/[~^:?*[\\\]]/.test(name) || name.includes('@{') || name.includes('//') || name.includes('..')) {
    return 'The branch name contains characters that git does not allow.'
  }
  for (const part of name.split('/')) {
    if (part.length === 0) return 'The branch name cannot have an empty part.'
    if (part.startsWith('.') || part.endsWith('.') || part.endsWith('.lock')) {
      return 'The branch name cannot have a part that starts with a dot or ends with .lock.'
    }
  }
  return null
}

/** Checks a branch or remote branch name used as a compare ref. */
export function validateCompareRef(raw: unknown): string | null {
  if (typeof raw !== 'string') return 'Choose a branch to compare.'
  const name = raw.trim()
  if (name.length === 0) return 'Choose a branch to compare.'
  if (name.startsWith('-')) return 'The branch name cannot start with a dash.'
  return validateBranchName(name)
}

/** Accepts an abbreviated or full commit hash: 4 to 40 hex characters. */
export function normalizeCommitHash(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const hash = raw.trim()
  if (!/^[0-9a-f]{4,40}$/i.test(hash)) return null
  return hash.toLowerCase()
}

/** Accepts a stash entry index: a whole number from 0 to 999. Missing input means the top stash. */
export function normalizeStashIndex(raw: unknown): number | null {
  if (raw === undefined || raw === null) return 0
  if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < 0 || raw > 999) return null
  return raw
}

/** Parses the `%(upstream:track)` text, for example `[ahead 2, behind 1]` or `[gone]`. */
export function parseBranchTrack(track: string): { ahead: number; behind: number; gone: boolean } {
  const text = track.trim()
  const ahead = /ahead (\d+)/.exec(text)
  const behind = /behind (\d+)/.exec(text)
  return {
    ahead: ahead ? Number(ahead[1]) : 0,
    behind: behind ? Number(behind[1]) : 0,
    gone: /gone/.test(text)
  }
}

/**
 * Parses `git for-each-ref --format=%(refname)%09%(objectname:short)%09%(upstream:short)%09%(upstream:track)%09%(HEAD)%09%(subject) refs/heads refs/remotes`.
 * Local branches come first, then remote branches; the `origin/HEAD` alias is skipped.
 */
export function parseBranchList(output: string): GitBranch[] {
  const branches: GitBranch[] = []

  for (const line of output.split(/\r?\n/)) {
    if (line.trim().length === 0) continue
    const [fullName = '', commit = '', upstream = '', track = '', head = '', ...rest] = line.split('\t')
    if (!fullName.startsWith('refs/')) continue

    let remote: boolean
    let name: string
    if (fullName.startsWith('refs/heads/')) {
      remote = false
      name = fullName.slice('refs/heads/'.length)
    } else if (fullName.startsWith('refs/remotes/')) {
      remote = true
      name = fullName.slice('refs/remotes/'.length)
      if (name.endsWith('/HEAD')) continue
    } else {
      continue
    }
    if (name.length === 0) continue

    const parsedTrack = parseBranchTrack(track)
    branches.push({
      name,
      fullName,
      remote,
      current: !remote && head.trim() === '*',
      upstream: upstream.length > 0 ? upstream : null,
      ahead: parsedTrack.ahead,
      behind: parsedTrack.behind,
      gone: parsedTrack.gone,
      commit,
      subject: rest.join('\t')
    })
  }

  // Local branches first, keeping git's alphabetical order inside each group.
  return [...branches.filter((branch) => !branch.remote), ...branches.filter((branch) => branch.remote)]
}

/* -------------------------------------------------------------------------- */
/* History                                                                     */
/* -------------------------------------------------------------------------- */

const COMMIT_RECORD_SEPARATOR = '\x1e'
const COMMIT_FIELD_SEPARATOR = '\x1f'

/**
 * Parses `git log --format=%x1e%H%x1f%h%x1f%an%x1f%ae%x1f%aI%x1f%P%x1f%s%x1f --name-status`.
 * Field separators are control characters so commit subjects and file paths
 * cannot break the parse.
 */
export function parseCommitLog(output: string): GitCommit[] {
  const commits: GitCommit[] = []

  for (const rawChunk of output.split(COMMIT_RECORD_SEPARATOR)) {
    const chunk = rawChunk.replace(/^\r?\n/, '')
    if (chunk.trim().length === 0) continue

    const lines = chunk.split(/\r?\n/)
    const headerLine = lines[0] ?? ''
    const fields = headerLine.split(COMMIT_FIELD_SEPARATOR)
    if (fields.length < 7) continue

    const [hash = '', shortHash = '', author = '', email = '', date = '', parents = '', subject = ''] =
      fields
    if (!/^[0-9a-f]{6,64}$/i.test(hash)) continue

    const files: GitCommitFile[] = []
    for (const rawLine of lines.slice(1)) {
      const line = rawLine.trimEnd()
      if (line.trim().length === 0) continue
      const parts = line.split('\t')
      if (parts.length < 2) continue
      const status = (parts[0] ?? '').trim()
      if (status.length === 0) continue

      if (parts.length >= 3 && (status.startsWith('R') || status.startsWith('C'))) {
        files.push({
          path: (parts[2] ?? '').trim(),
          originalPath: (parts[1] ?? '').trim(),
          status: status[0] ?? status
        })
      } else {
        files.push({ path: parts.slice(1).join('\t').trim(), originalPath: null, status: status[0] ?? status })
      }
    }

    commits.push({
      hash,
      shortHash,
      author,
      email,
      date,
      parents: parents.split(' ').filter((parent) => parent.length > 0),
      subject,
      files
    })
  }

  return commits
}

/* -------------------------------------------------------------------------- */
/* Failures and conflicts                                                      */
/* -------------------------------------------------------------------------- */

/** True when git output says a merge stopped with conflicts. */
export function isConflictOutput(text: string): boolean {
  return /CONFLICT \(|Automatic merge failed|fix conflicts and then commit|Merge conflict in|needs merge|Unmerged paths/i.test(
    text
  )
}

/** Pulls the file names out of git's conflict messages. */
export function conflictingFilesFromOutput(text: string): string[] {
  const files = new Set<string>()
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim()
    const mergeConflict = /^CONFLICT \([^)]*\): Merge conflict in (.+)$/.exec(line)
    if (mergeConflict?.[1]) {
      files.add(mergeConflict[1].trim().replace(/^"|"$/g, ''))
      continue
    }
    // Example: CONFLICT (modify/delete): docs/old.md deleted in HEAD and modified in origin/main.
    const editConflict = /^CONFLICT \([^)]*\): (.+?) (?:deleted|modified|renamed) in /.exec(line)
    if (editConflict?.[1]) {
      files.add(editConflict[1].trim().replace(/^"|"$/g, ''))
      continue
    }
    const needsMerge = /^(.+?): needs merge$/.exec(line)
    if (needsMerge?.[1]) files.add(needsMerge[1].trim())
  }
  return Array.from(files)
}

const FAILURE_RULES: { kind: GitFailureKind; pattern: RegExp; message: string }[] = [
  {
    kind: 'conflict',
    pattern:
      /CONFLICT \(|Automatic merge failed|fix conflicts and then commit|Merge conflict in|needs merge|Unmerged paths|You have not concluded your merge|there are unresolved conflicts/i,
    message:
      'There is a merge conflict. Open each file listed below, remove the conflict markers, then stage the files and commit.'
  },
  {
    kind: 'identity',
    pattern:
      /Please tell me who you are|unable to auto-detect email address|Author identity unknown|empty ident name|unable to auto-detect email/i,
    message:
      'Git does not know your name and email yet. Set them once in a terminal: git config --global user.name "Your Name" and git config --global user.email "you@example.com".'
  },
  {
    kind: 'no-upstream',
    pattern: /no upstream branch|has no upstream branch|set-upstream|There is no tracking information/i,
    message: 'This branch has no upstream branch on GitHub yet. Push it first to set one.'
  },
  {
    kind: 'no-remote',
    pattern:
      /does not appear to be a git repository|No such remote|No configured push destination|'origin' does not appear|fatal: '.*' does not appear/i,
    message: 'This repository has no usable remote. Add a GitHub remote URL in the Repository section first.'
  },
  {
    kind: 'rejected',
    pattern:
      /\[rejected\]|non-fast-forward|failed to push some refs|Updates were rejected|fetch first|tip of your current branch is behind|\[remote rejected\]/i,
    message:
      'Push was rejected: the remote has newer commits that you do not have yet. Pull from GitHub first, then push again.'
  },
  {
    kind: 'dirty-worktree',
    pattern:
      /Your local changes to the following files would be overwritten|commit your changes or stash them|Please commit your changes before you merge|You have unstaged changes|index contains uncommitted changes|would be overwritten by checkout|commit your changes or stash them before you switch/i,
    message: 'You have local changes that would be lost. Commit them first, then try again.'
  },
  {
    kind: 'auth',
    pattern:
      /Authentication failed|could not read Username|could not read Password|terminal prompts disabled|Invalid username or token|Support for password authentication was removed|Permission to .* denied|403|Bad credentials|not authorized|access denied|Resource not accessible|Repository not found|Repository .* not found/i,
    message:
      'GitHub refused the request. Connect GitHub and sign in again, or check that your account can use this repository.'
  },
  {
    kind: 'network',
    pattern:
      /Could not resolve host|unable to access|Failed to connect|Couldn't connect to server|Connection refused|Connection reset|timed out|Network is unreachable|The remote end hung up unexpectedly|SSL|TLS|Could not read from remote repository|early EOF|RPC failed/i,
    message: 'Could not reach GitHub. Check your internet connection and try again.'
  },
  {
    kind: 'nothing-to-commit',
    pattern: /nothing to commit|no changes added to commit/i,
    message: 'Nothing is staged. Stage at least one file before you commit.'
  },
  {
    kind: 'not-a-repo',
    pattern: /not a git repository/i,
    message: 'This folder is not a git repository yet.'
  }
]

/**
 * Turns raw git output into a plain-language failure with a known kind.
 * Order matters: a pull that stops with a conflict is reported as a conflict
 * even when other error text is present.
 */
export function classifyGitFailure(output: string, fallback: string): GitFailure {
  for (const rule of FAILURE_RULES) {
    if (rule.pattern.test(output)) return { kind: rule.kind, message: rule.message }
  }
  return { kind: 'other', message: fallback }
}

/* -------------------------------------------------------------------------- */
/* Clone progress                                                              */
/* -------------------------------------------------------------------------- */

/**
 * Reads the last percentage line from `git clone --progress` output, for
 * example `Receiving objects:  45% (123/273)` or `Resolving deltas: 100%`.
 */
export function parseCloneProgress(text: string): GitCloneProgress | null {
  const pattern =
    /(Counting objects|Compressing objects|Receiving objects|Resolving deltas|Updating files|Checking out files)[^\r\n%]*?(\d{1,3})%/g
  let phase: string | null = null
  let percent: number | null = null
  for (const match of text.matchAll(pattern)) {
    phase = match[1] ?? null
    percent = Math.min(100, Math.max(0, Number(match[2])))
  }
  if (phase === null || percent === null) return null
  return { phase, percent }
}
