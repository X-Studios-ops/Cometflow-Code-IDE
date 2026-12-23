import { constants, type Stats } from 'node:fs'
import { access, readFile, realpath, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import type {
  GitBranch,
  GitChange,
  GitCloneProgress,
  GitCloneResult,
  GitCommit,
  GitDiffPreview,
  GitFailure,
  GitFailureKind,
  GitOperationResult,
  GitRepositoryInfo,
  GitSnapshot
} from '@shared/contracts'
import type { AppSettings } from '@shared/contracts'
import {
  CLONE_URL_EXAMPLE,
  GIT_DOWNLOAD_URL,
  MAX_COMMIT_MESSAGE_LENGTH,
  MAX_DIFF_CHARS,
  classifyGitFailure,
  conflictingFilesFromOutput,
  normalizeCloneUrl,
  normalizeCommitHash,
  normalizeStashIndex,
  parseAheadBehind,
  parseBranchList,
  parseCloneProgress,
  parseCommitLog,
  parseGitHubRemote,
  parsePorcelainStatus,
  parseRemotes,
  validateBranchName,
  validateCompareRef
} from '@shared/git'
import { AskpassHelper } from './askpass'
import { GitMissingError, GitRunner, GitTimeoutError, type GitRunResult } from './git-runner'
import { isContainedPath, normalizeRealPath } from '../security/path-containment'

export const GIT_MISSING_MESSAGE = `Git is not installed or not found on PATH. Install Git from ${GIT_DOWNLOAD_URL}, then try again.`

const SNAPSHOT_HISTORY_LIMIT = 15
const MAX_HISTORY_LIMIT = 100
const MAX_PATHS_PER_CALL = 500
const MAX_PREVIEW_FILE_BYTES = 1_500_000
const LOCAL_TIMEOUT_MS = 60_000
const COMMIT_TIMEOUT_MS = 120_000
const NETWORK_TIMEOUT_MS = 180_000
const CLONE_TIMEOUT_MS = 900_000
const GIT_VERSION_TIMEOUT_MS = 10_000

export interface GitServiceOptions {
  gitPath?: string
  getSettings?: () => Promise<AppSettings>
  /** Returns the stored GitHub token, or null when signed out. */
  getToken?: () => Promise<string | null>
  /** Folder where the git askpass script is written. */
  askpassDir: string
  /** Test seam: lets tests clone from a local repository instead of GitHub. */
  normalizeCloneUrl?: (raw: string) => string | null
}

interface InternalResult {
  ok: boolean
  message: string
  conflicts: string[]
  failure: GitFailureKind | null
}

/** Validates a path that is relative to the repository root. */
function checkRepoPath(raw: unknown): string {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > 4096 || raw.includes('\0')) {
    throw new Error('The file path is not valid.')
  }
  const normalized = raw.replace(/\\/g, '/')
  if (isAbsolute(normalized) || /^[a-zA-Z]:/.test(normalized)) {
    throw new Error('The file path is not valid.')
  }
  if (normalized.split('/').includes('..')) throw new Error('The file path is not valid.')
  return normalized
}

function combineOutput(result: GitRunResult): string {
  return `${result.stdout}\n${result.stderr}`
}

/**
 * All git work for the Source Control panel happens here, through the system
 * `git` on the open folder's repository. Read paths never leave the folder
 * the user opened, and no command is ever written, committed, or pushed
 * unless the renderer calls the matching action.
 */
export class GitService {
  private readonly runner: GitRunner
  private readonly askpass: AskpassHelper
  private readonly normalizeClone: (raw: string) => string | null
  private queue: Promise<unknown> = Promise.resolve()
  private cloning = false

  constructor(private readonly options: GitServiceOptions) {
    this.runner = new GitRunner(options.gitPath ?? 'git')
    this.askpass = new AskpassHelper(options.askpassDir)
    this.normalizeClone = options.normalizeCloneUrl ?? normalizeCloneUrl
  }

  /* ------------------------------------------------------------------------ */
  /* Process helpers                                                          */
  /* ------------------------------------------------------------------------ */

  /** Runs mutating git work one at a time so two actions never fight over the index. */
  private exclusive<T>(task: () => Promise<T>): Promise<T> {
    const run = this.queue.then(task, task)
    this.queue = run.then(
      () => undefined,
      () => undefined
    )
    return run
  }

  private async guard<T>(task: () => Promise<T>): Promise<T> {
    try {
      return await task()
    } catch (error) {
      if (error instanceof GitMissingError) throw new Error(GIT_MISSING_MESSAGE, { cause: error })
      if (error instanceof GitTimeoutError) throw new Error(error.message, { cause: error })
      throw error
    }
  }

  private local(
    root: string,
    args: string[],
    timeoutMs = LOCAL_TIMEOUT_MS,
    envOverride?: NodeJS.ProcessEnv
  ): Promise<GitRunResult> {
    return this.runner.run(
      root,
      ['-c', 'core.quotepath=false', '-c', 'color.ui=false', ...args],
      {
        timeoutMs,
        env: envOverride ?? { ...process.env, LC_ALL: 'C', LANG: 'C', GIT_TERMINAL_PROMPT: '0' }
      }
    )
  }

  private async network(
    cwd: string,
    args: string[],
    timeoutMs = NETWORK_TIMEOUT_MS,
    onStderr?: (chunk: string) => void
  ): Promise<GitRunResult> {
    const token = (await this.options.getToken?.()) ?? null
    const env = await this.askpass.env(token)
    return this.runner.run(
      cwd,
      ['-c', 'core.quotepath=false', '-c', 'color.ui=false', '-c', 'credential.helper=', ...args],
      { timeoutMs, env, onStderr }
    )
  }

  private async checkGit(): Promise<{ available: boolean; version: string | null }> {
    try {
      const result = await this.runner.run(tmpdir(), ['--version'], {
        timeoutMs: GIT_VERSION_TIMEOUT_MS,
        env: { ...process.env, LC_ALL: 'C', LANG: 'C' }
      })
      if (result.code !== 0) return { available: false, version: null }
      const match = /git version (\S+)/.exec(result.stdout)
      return { available: true, version: match?.[1] ?? result.stdout.trim() }
    } catch {
      return { available: false, version: null }
    }
  }

  private async repoRoot(folderPath: string | null): Promise<string | null> {
    if (!folderPath) return null
    try {
      const info = await stat(folderPath)
      if (!info.isDirectory()) return null
    } catch {
      return null
    }
    try {
      const result = await this.local(folderPath, ['rev-parse', '--show-toplevel'])
      if (result.code !== 0) return null
      const top = result.stdout.trim()
      return top.length > 0 ? resolve(top) : null
    } catch (error) {
      // A timeout or a missing git program must reach the caller, not look like "no repo".
      if (error instanceof GitMissingError || error instanceof GitTimeoutError) throw error
      return null
    }
  }

  /**
   * Resolves a repo-relative path and refuses symlinks/junctions that leave the
   * repository. A missing leaf is checked against its nearest existing parent.
   * Returns the real path when the leaf exists, or the resolved target otherwise.
   */
  private async safeRepoPath(root: string, relativePath: string): Promise<string> {
    const target = resolve(root, relativePath)
    const rel = relative(root, target)
    if (rel === '' || rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) {
      throw new Error('The file path is not valid.')
    }
    let realRoot: string
    try {
      realRoot = normalizeRealPath(await realpath(root))
    } catch {
      throw new Error('The repository folder no longer exists.')
    }
    let current = target
    let real: string | null = null
    while (true) {
      try {
        real = normalizeRealPath(await realpath(current))
        break
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
          const parent = dirname(current)
          if (parent === current) break
          current = parent
          continue
        }
        throw new Error('The file path is outside the open folder.', { cause: error })
      }
    }
    if (real === null || !isContainedPath(realRoot, real)) {
      throw new Error('The file path is outside the open folder.')
    }
    return current === target ? real : target
  }

  private async readWorkingFile(root: string, relativePath: string): Promise<string> {
    try {
      const target = await this.safeRepoPath(root, relativePath)
      return await readFile(target, 'utf8')
    } catch {
      return ''
    }
  }

  private async writeWorkingFile(root: string, relativePath: string, content: string): Promise<void> {
    const target = await this.safeRepoPath(root, relativePath)
    await writeFile(target, content, 'utf8')
  }

  private async requireRepo(folderPath: string | null): Promise<string> {
    const root = await this.repoRoot(folderPath)
    if (!root) throw new Error('Open a folder with a git repository first.')
    return root
  }

  private async hasHead(root: string): Promise<boolean> {
    const result = await this.local(root, ['rev-parse', '--verify', '--quiet', 'HEAD'])
    return result.code === 0 && result.stdout.trim().length > 0
  }

  /* ------------------------------------------------------------------------ */
  /* Reading the repository                                                   */
  /* ------------------------------------------------------------------------ */

  private async readRepoInfo(root: string): Promise<GitRepositoryInfo> {
    const [sym, head, upstreamResult, remoteResult] = await Promise.all([
      this.local(root, ['symbolic-ref', '--quiet', '--short', 'HEAD']),
      this.local(root, ['rev-parse', '--verify', '--quiet', 'HEAD']),
      this.local(root, ['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{upstream}']),
      this.local(root, ['remote', '-v'])
    ])

    const unborn = head.code !== 0 || head.stdout.trim().length === 0
    const detached = sym.code !== 0
    const branch = detached ? null : sym.stdout.trim() || null
    const upstream = upstreamResult.code === 0 ? upstreamResult.stdout.trim() || null : null

    let ahead = 0
    let behind = 0
    if (upstream && !unborn) {
      const counts = await this.local(root, ['rev-list', '--left-right', '--count', 'HEAD...@{upstream}'])
      if (counts.code === 0) {
        const parsed = parseAheadBehind(counts.stdout)
        if (parsed) {
          ahead = parsed.ahead
          behind = parsed.behind
        }
      }
    }

    const remotes = parseRemotes(remoteResult.stdout)
    const preferred = remotes.find((remote) => remote.name === 'origin') ?? remotes[0] ?? null

    return {
      root,
      name: basename(root) || root,
      branch,
      detached,
      unborn,
      headShort: unborn ? null : head.stdout.trim().slice(0, 7),
      upstream,
      ahead,
      behind,
      remoteName: preferred?.name ?? null,
      remoteUrl: preferred?.url ?? null,
      github: preferred ? parseGitHubRemote(preferred.url) : null
    }
  }

  private async readChanges(root: string): Promise<GitChange[]> {
    const result = await this.local(root, [
      'status',
      '--porcelain=v1',
      '-z',
      '--untracked-files=all'
    ])
    if (result.code !== 0) {
      const failure = classifyGitFailure(combineOutput(result), 'Git could not read the status of this repository.')
      throw new Error(failure.message)
    }
    return parsePorcelainStatus(result.stdout)
  }

  private async readBranches(root: string): Promise<GitBranch[]> {
    const result = await this.local(root, [
      'for-each-ref',
      '--format=%(refname)%09%(objectname:short)%09%(upstream:short)%09%(upstream:track)%09%(HEAD)%09%(subject)',
      'refs/heads',
      'refs/remotes'
    ])
    if (result.code !== 0) return []
    return parseBranchList(result.stdout)
  }

  private async readHistory(root: string, limit: number): Promise<GitCommit[]> {
    const result = await this.local(root, [
      'log',
      `--max-count=${limit}`,
      '--date=iso-strict',
      '--format=%x1e%H%x1f%h%x1f%an%x1f%ae%x1f%aI%x1f%P%x1f%s%x1f',
      '--name-status',
      '--diff-merges=first-parent',
      '--no-color'
    ])
    // An unborn branch has no log yet; that is an empty history, not an error.
    if (result.code !== 0) return []
    return parseCommitLog(result.stdout)
  }

  /** One call for everything the panel shows. Never changes the repository. */
  async snapshot(folderPath: string | null): Promise<GitSnapshot> {
    const { available, version } = await this.checkGit()
    const empty: GitSnapshot = {
      gitAvailable: available,
      gitVersion: available ? version : null,
      gitDownloadUrl: GIT_DOWNLOAD_URL,
      repo: null,
      changes: [],
      branches: [],
      history: [],
      conflicted: false
    }
    if (!available) return empty

    const root = await this.guard(() => this.repoRoot(folderPath))
    if (!root) return empty

    return this.exclusive(() =>
      this.guard(async () => {
        const [repo, changes, branches, history] = await Promise.all([
          this.readRepoInfo(root),
          this.readChanges(root),
          this.readBranches(root),
          this.readHistory(root, SNAPSHOT_HISTORY_LIMIT)
        ])
        return {
          ...empty,
          repo,
          changes,
          branches,
          history,
          conflicted: changes.some((change) => change.kind === 'conflicted')
        }
      })
    )
  }

  /** More of the commit history for the current branch, with files changed. */
  async history(folderPath: string | null, rawLimit: unknown): Promise<GitCommit[]> {
    const limit =
      typeof rawLimit === 'number' && Number.isFinite(rawLimit)
        ? Math.min(MAX_HISTORY_LIMIT, Math.max(1, Math.trunc(rawLimit)))
        : SNAPSHOT_HISTORY_LIMIT
    return this.exclusive(() =>
      this.guard(async () => {
        const root = await this.repoRoot(folderPath)
        return root ? this.readHistory(root, limit) : []
      })
    )
  }

  /** Text diff for one file, staged or unstaged. Untracked files show their whole text as added. */
  async diff(folderPath: string | null, rawPath: unknown, rawStaged: unknown): Promise<GitDiffPreview> {
    const path = checkRepoPath(rawPath)
    const staged = rawStaged === true
    const root = await this.requireRepo(folderPath)

    return this.exclusive(() =>
      this.guard(async () => {
        if (!staged) {
          const status = await this.local(root, [
            'status',
            '--porcelain=v1',
            '-z',
            '--untracked-files=all',
            '--',
            path
          ])
          const entries = status.code === 0 ? parsePorcelainStatus(status.stdout) : []
          const untracked = entries.some((entry) => entry.path === path && entry.kind === 'untracked')
          if (untracked) return this.previewUntracked(root, path)
        }

        const result = await this.local(root, [
          'diff',
          '--no-color',
          '--no-ext-diff',
          ...(staged ? ['--cached'] : []),
          '--',
          path
        ])
        if (result.code !== 0) {
          const failure = classifyGitFailure(combineOutput(result), 'Git could not read the diff for this file.')
          throw new Error(failure.message)
        }

        const raw = result.stdout
        const binary = /^Binary files .* differ$|^GIT binary patch$/m.test(raw)
        let text = raw
        let truncated = false
        if (text.length > MAX_DIFF_CHARS) {
          text = `${text.slice(0, MAX_DIFF_CHARS)}\n… The diff is longer than the preview can show.`
          truncated = true
        }
        return { path, staged, diff: text, truncated, binary }
      })
    )
  }

  private async previewUntracked(root: string, path: string): Promise<GitDiffPreview> {
    const absolute = await this.safeRepoPath(root, path)

    const info = await stat(absolute)
    if (!info.isFile()) throw new Error('That is not a file.')

    if (info.size > MAX_PREVIEW_FILE_BYTES) {
      return { path, staged: false, diff: '', truncated: true, binary: false }
    }

    const buffer = await readFile(absolute)
    if (buffer.subarray(0, 8000).includes(0)) {
      return { path, staged: false, diff: '', truncated: false, binary: true }
    }

    let content = buffer.toString('utf8')
    let truncated = false
    if (content.length > MAX_DIFF_CHARS) {
      content = content.slice(0, MAX_DIFF_CHARS)
      truncated = true
    }

    const lines = content.split(/\r?\n/)
    if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop()
    const body = lines.map((line) => `+${line}`).join('\n')
    const diff = [
      `diff --git a/${path} b/${path}`,
      'new file',
      '--- /dev/null',
      `+++ b/${path}`,
      `@@ -0,0 +1,${lines.length} @@`,
      body
    ].join('\n')

    return { path, staged: false, diff, truncated, binary: false }
  }

  /* ------------------------------------------------------------------------ */
  /* Staging                                                                  */
  /* ------------------------------------------------------------------------ */

  private async assertPaths(rawPaths: unknown): Promise<string[]> {
    if (!Array.isArray(rawPaths) || rawPaths.length === 0 || rawPaths.length > MAX_PATHS_PER_CALL) {
      throw new Error('Choose at least one file.')
    }
    return rawPaths.map((entry) => checkRepoPath(entry))
  }

  private async runUnstage(root: string, paths: string[]): Promise<GitRunResult> {
    if (await this.hasHead(root)) {
      const result = await this.local(root, ['restore', '--staged', '--', ...paths])
      if (result.code === 0) return result
      if (/is not a git command|unknown command/i.test(result.stderr)) {
        return this.local(root, ['reset', '-q', 'HEAD', '--', ...paths])
      }
      return result
    }
    // No commits yet: removing the entry from the index unstages it.
    return this.local(root, ['rm', '--cached', '-r', '-q', '--', ...paths])
  }

  async stage(folderPath: string | null, rawPaths: unknown): Promise<GitSnapshot> {
    const paths = await this.assertPaths(rawPaths)
    await this.exclusive(() =>
      this.guard(async () => {
        const root = await this.requireRepo(folderPath)
        const result = await this.local(root, ['add', '-A', '--', ...paths])
        if (result.code !== 0) {
          const failure = classifyGitFailure(combineOutput(result), 'Git could not stage these files.')
          throw new Error(failure.message)
        }
      })
    )
    return this.snapshot(folderPath)
  }

  async unstage(folderPath: string | null, rawPaths: unknown): Promise<GitSnapshot> {
    const paths = await this.assertPaths(rawPaths)
    await this.exclusive(() =>
      this.guard(async () => {
        const root = await this.requireRepo(folderPath)
        const result = await this.runUnstage(root, paths)
        if (result.code !== 0) {
          const failure = classifyGitFailure(combineOutput(result), 'Git could not unstage these files.')
          throw new Error(failure.message)
        }
      })
    )
    return this.snapshot(folderPath)
  }

  async stageAll(folderPath: string | null): Promise<GitSnapshot> {
    await this.exclusive(() =>
      this.guard(async () => {
        const root = await this.requireRepo(folderPath)
        const result = await this.local(root, ['add', '-A', '--', '.'])
        if (result.code !== 0) {
          const failure = classifyGitFailure(combineOutput(result), 'Git could not stage the changes.')
          throw new Error(failure.message)
        }
      })
    )
    return this.snapshot(folderPath)
  }

  async unstageAll(folderPath: string | null): Promise<GitSnapshot> {
    await this.exclusive(() =>
      this.guard(async () => {
        const root = await this.requireRepo(folderPath)
        const result = await this.runUnstage(root, ['.'])
        // On an unborn branch with nothing staged, git says the pathspec matched nothing.
        if (result.code !== 0 && !/did not match any files/i.test(result.stderr)) {
          const failure = classifyGitFailure(combineOutput(result), 'Git could not unstage the changes.')
          throw new Error(failure.message)
        }
      })
    )
    return this.snapshot(folderPath)
  }

  /* ------------------------------------------------------------------------ */
  /* Commit, push, pull, sync                                                 */
  /* ------------------------------------------------------------------------ */

  private success(message: string): InternalResult {
    return { ok: true, message, conflicts: [], failure: null }
  }

  private failure(kind: GitFailureKind, message: string, conflicts: string[] = []): InternalResult {
    return { ok: false, message, conflicts, failure: kind }
  }

  private toOperationResult(result: InternalResult): GitOperationResult {
    return {
      ok: result.ok,
      message: result.message,
      conflicts: result.conflicts,
      failure: result.failure
    }
  }

  private async runCommit(root: string, rawMessage: unknown): Promise<InternalResult> {
    const message = typeof rawMessage === 'string' ? rawMessage.trim() : ''
    if (message.length === 0) return this.failure('other', 'Write a commit message first.')
    if (message.length > MAX_COMMIT_MESSAGE_LENGTH) {
      return this.failure(
        'other',
        `The commit message is too long. Keep it under ${MAX_COMMIT_MESSAGE_LENGTH} characters.`
      )
    }

    const changes = await this.readChanges(root)
    if (!changes.some((change) => change.staged)) {
      return this.failure('nothing-to-commit', 'Nothing is staged. Stage at least one file before you commit.')
    }

    const settings = (await this.options.getSettings?.()) ?? null
    const env: NodeJS.ProcessEnv = { ...process.env, LC_ALL: 'C', LANG: 'C', GIT_TERMINAL_PROMPT: '0' }
    if (settings?.gitAuthorName) env.GIT_AUTHOR_NAME = settings.gitAuthorName
    if (settings?.gitAuthorEmail) env.GIT_AUTHOR_EMAIL = settings.gitAuthorEmail
    if (settings?.gitAuthorName) env.GIT_COMMITTER_NAME = settings.gitAuthorName
    if (settings?.gitAuthorEmail) env.GIT_COMMITTER_EMAIL = settings.gitAuthorEmail

    const result = await this.local(root, ['commit', '-m', message], COMMIT_TIMEOUT_MS, env)
    const text = combineOutput(result)
    if (result.code !== 0) {
      const failure = classifyGitFailure(text, 'Git could not create the commit.')
      return this.failure(failure.kind, failure.message)
    }

    const head = await this.local(root, ['rev-parse', '--short', 'HEAD'])
    const short = head.stdout.trim()
    const subject = (message.split(/\r?\n/)[0] ?? '').slice(0, 72)
    return this.success(short.length > 0 ? `Committed ${short}: ${subject}` : 'Commit created.')
  }

  private async runPush(root: string): Promise<InternalResult> {
    const info = await this.readRepoInfo(root)
    if (info.detached || !info.branch) {
      return this.failure('other', 'You are not on a branch. Switch to a branch before you push.')
    }
    if (!info.remoteName) {
      return this.failure('no-remote', 'No remote is set. Add a GitHub remote URL in the Repository section first.')
    }

    const args = info.upstream
      ? ['push']
      : ['push', '--set-upstream', info.remoteName, info.branch]
    const result = await this.network(root, args)
    const text = combineOutput(result)

    if (result.code !== 0) {
      const failure = classifyGitFailure(text, 'Git could not push to the remote.')
      return this.failure(failure.kind, failure.message)
    }
    if (/Everything up-to-date/i.test(text)) {
      return this.success(
        `Already up to date with ${info.upstream ?? `${info.remoteName}/${info.branch}`}. Nothing to push.`
      )
    }
    return this.success(
      info.upstream
        ? `Pushed to ${info.upstream}.`
        : `Pushed ${info.branch} and set the upstream to ${info.remoteName}/${info.branch}.`
    )
  }

  private async runPull(root: string): Promise<InternalResult> {
    const info = await this.readRepoInfo(root)
    if (info.detached || !info.branch) {
      return this.failure('other', 'You are not on a branch. Switch to a branch before you pull.')
    }
    if (!info.upstream) {
      return this.failure('no-upstream', 'This branch has no upstream branch on GitHub yet. Push it first to set one.')
    }

    const before = await this.readChanges(root)
    const alreadyConflicted = before.filter((change) => change.kind === 'conflicted').map((change) => change.path)
    if (alreadyConflicted.length > 0) {
      return this.failure(
        'conflict',
        'A merge is already in progress with conflicts. Resolve the files and commit, or abort the merge.',
        alreadyConflicted
      )
    }

    const result = await this.network(root, ['pull', '--no-rebase', '--no-edit'])
    const text = combineOutput(result)

    if (result.code !== 0) {
      const failure: GitFailure = classifyGitFailure(text, 'Git could not pull from the remote.')
      if (failure.kind === 'conflict') {
        const after = await this.readChanges(root)
        const conflicts = Array.from(
          new Set([
            ...after.filter((change) => change.kind === 'conflicted').map((change) => change.path),
            ...conflictingFilesFromOutput(text)
          ])
        )
        return this.failure(
          'conflict',
          'Pull stopped with a merge conflict. Open the files listed below, fix the conflict markers, then stage them and commit.',
          conflicts
        )
      }
      return this.failure(failure.kind, failure.message)
    }

    if (/Already up[- ]to[- ]date/i.test(text)) return this.success(`Already up to date with ${info.upstream}.`)
    return this.success(`Pulled the latest commits from ${info.upstream}.`)
  }

  async commit(folderPath: string | null, message: unknown): Promise<GitOperationResult> {
    return this.exclusive(() =>
      this.guard(async () => this.toOperationResult(await this.runCommit(await this.requireRepo(folderPath), message)))
    )
  }

  async commitAndPush(folderPath: string | null, message: unknown): Promise<GitOperationResult> {
    return this.exclusive(() =>
      this.guard(async () => {
        const root = await this.requireRepo(folderPath)
        const commit = await this.runCommit(root, message)
        if (!commit.ok) return this.toOperationResult(commit)

        const push = await this.runPush(root)
        if (!push.ok) {
          return this.toOperationResult(
            this.failure(
              push.failure ?? 'other',
              `${commit.message} The push failed. ${push.message}`
            )
          )
        }
        return this.toOperationResult(this.success(`${commit.message} ${push.message}`))
      })
    )
  }

  async push(folderPath: string | null): Promise<GitOperationResult> {
    return this.exclusive(() =>
      this.guard(async () => this.toOperationResult(await this.runPush(await this.requireRepo(folderPath))))
    )
  }

  async pull(folderPath: string | null): Promise<GitOperationResult> {
    return this.exclusive(() =>
      this.guard(async () => this.toOperationResult(await this.runPull(await this.requireRepo(folderPath))))
    )
  }

  /** Sync = pull first, then push. A conflict stops the sync before anything is pushed. */
  async sync(folderPath: string | null): Promise<GitOperationResult> {
    return this.exclusive(() =>
      this.guard(async () => {
        const root = await this.requireRepo(folderPath)
        const pull = await this.runPull(root)
        if (!pull.ok) {
          return this.toOperationResult(
            this.failure(
              pull.failure ?? 'other',
              `Sync stopped. Pull: ${pull.message}`,
              pull.conflicts
            )
          )
        }
        const push = await this.runPush(root)
        if (!push.ok) {
          return this.toOperationResult(
            this.failure(
              push.failure ?? 'other',
              `Sync stopped after the pull. Push: ${push.message}`
            )
          )
        }
        return this.toOperationResult(this.success(`${pull.message} ${push.message}`))
      })
    )
  }

  /** Updates remote-tracking branches and ahead/behind counts without merging anything. */
  async fetch(folderPath: string | null): Promise<GitOperationResult> {
    return this.exclusive(() =>
      this.guard(async () => {
        const root = await this.requireRepo(folderPath)
        const info = await this.readRepoInfo(root)
        if (!info.remoteName) {
          return this.toOperationResult(
            this.failure('no-remote', 'No remote is set. Add a GitHub remote URL in the Repository section first.')
          )
        }
        const result = await this.network(root, ['fetch', '--prune', '--all'])
        if (result.code !== 0) {
          const failure = classifyGitFailure(combineOutput(result), 'Git could not fetch from the remote.')
          return this.toOperationResult(this.failure(failure.kind, failure.message))
        }
        return this.toOperationResult(
          this.success(`Fetched the latest branches and commits from ${info.remoteName}.`)
        )
      })
    )
  }

  /** Aborts an in-progress merge. Only offered when git reports a conflict. */
  async abortMerge(folderPath: string | null): Promise<GitOperationResult> {
    return this.exclusive(() =>
      this.guard(async () => {
        const root = await this.requireRepo(folderPath)
        const result = await this.local(root, ['merge', '--abort'])
        const text = combineOutput(result)
        if (result.code !== 0) {
          if (/no merge to abort|There is no merge to abort/i.test(text)) {
            return this.toOperationResult(this.failure('other', 'There is no merge in progress.'))
          }
          const failure = classifyGitFailure(text, 'Git could not abort the merge.')
          return this.toOperationResult(this.failure(failure.kind, failure.message))
        }
        return this.toOperationResult(this.success('Merge aborted. The branch is back at its last commit.'))
      })
    )
  }

  async stashPush(folderPath: string | null, rawMessage: unknown): Promise<GitOperationResult> {
    const message = typeof rawMessage === 'string' ? rawMessage.trim() : ''
    return this.exclusive(() =>
      this.guard(async () => {
        const root = await this.requireRepo(folderPath)
        const args = message ? ['stash', 'push', '-m', message] : ['stash', 'push']
        const result = await this.local(root, args)
        const text = combineOutput(result)
        if (result.code !== 0) {
          const failure = classifyGitFailure(text, 'Git could not stash the changes.')
          return this.toOperationResult(this.failure(failure.kind, failure.message))
        }
        return this.toOperationResult(this.success('Stashed the current changes.'))
      })
    )
  }

  async stashList(folderPath: string | null): Promise<string[]> {
    const root = await this.requireRepo(folderPath).catch(() => null)
    if (!root) return []
    const result = await this.local(root, ['stash', 'list'])
    return result.stdout.split(/\r?\n/).filter(Boolean)
  }

  async stashPop(folderPath: string | null, rawIndex: unknown): Promise<GitOperationResult> {
    const index = normalizeStashIndex(rawIndex)
    if (index === null) return this.toOperationResult(this.failure('other', 'The stash entry is not valid.'))
    return this.exclusive(() =>
      this.guard(async () => {
        const root = await this.requireRepo(folderPath)
        const result = await this.local(root, ['stash', 'pop', `stash@{${index}}`])
        const text = combineOutput(result)
        if (result.code !== 0) {
          const failure = classifyGitFailure(text, 'Git could not pop the stash.')
          return this.toOperationResult(this.failure(failure.kind, failure.message))
        }
        return this.toOperationResult(this.success('Popped the stash.'))
      })
    )
  }

  async stashDrop(folderPath: string | null, rawIndex: unknown): Promise<GitOperationResult> {
    const index = normalizeStashIndex(rawIndex)
    if (index === null) return this.toOperationResult(this.failure('other', 'The stash entry is not valid.'))
    return this.exclusive(() =>
      this.guard(async () => {
        const root = await this.requireRepo(folderPath)
        const result = await this.local(root, ['stash', 'drop', `stash@{${index}}`])
        const text = combineOutput(result)
        if (result.code !== 0) {
          const failure = classifyGitFailure(text, 'Git could not drop the stash.')
          return this.toOperationResult(this.failure(failure.kind, failure.message))
        }
        return this.toOperationResult(this.success('Dropped the stash.'))
      })
    )
  }

  async cherryPick(folderPath: string | null, rawHash: unknown): Promise<GitOperationResult> {
    const hash = normalizeCommitHash(rawHash)
    if (!hash) return this.toOperationResult(this.failure('other', 'Choose a commit to cherry-pick.'))
    return this.exclusive(() =>
      this.guard(async () => {
        const root = await this.requireRepo(folderPath)
        const result = await this.local(root, ['cherry-pick', hash])
        const text = combineOutput(result)
        if (result.code !== 0) {
          const failure = classifyGitFailure(text, 'Cherry-pick failed.')
          const conflicts = conflictingFilesFromOutput(text)
          return this.toOperationResult(this.failure(failure.kind, failure.message, conflicts))
        }
        return this.toOperationResult(this.success(`Cherry-picked ${hash.slice(0, 7)}.`))
      })
    )
  }

  async branchCompare(folderPath: string | null, rawBase: unknown, rawTarget: unknown): Promise<{ ahead: number; behind: number; aheadCommits: GitCommit[]; behindCommits: GitCommit[] }> {
    const baseBranch = typeof rawBase === 'string' ? rawBase.trim() : ''
    const targetBranch = typeof rawTarget === 'string' ? rawTarget.trim() : ''
    const empty = { ahead: 0, behind: 0, aheadCommits: [], behindCommits: [] }
    if (!baseBranch || !targetBranch) return empty
    const baseError = validateCompareRef(baseBranch)
    if (baseError) throw new Error(baseError)
    const targetError = validateCompareRef(targetBranch)
    if (targetError) throw new Error(targetError)
    const root = await this.requireRepo(folderPath).catch(() => null)
    if (!root) return empty
    const counts = await this.local(root, ['rev-list', '--left-right', '--count', `${baseBranch}...${targetBranch}`])
    let ahead = 0
    let behind = 0
    if (counts.code === 0) {
      const parsed = parseAheadBehind(counts.stdout.trim())
      ahead = parsed?.ahead ?? 0
      behind = parsed?.behind ?? 0
    }
    const aheadResult = await this.local(root, ['log', '--format=%H%x1f%an%x1f%ae%x1f%aI%x1f%s', `${baseBranch}..${targetBranch}`])
    const behindResult = await this.local(root, ['log', '--format=%H%x1f%an%x1f%ae%x1f%aI%x1f%s', `${targetBranch}..${baseBranch}`])
    return {
      ahead,
      behind,
      aheadCommits: parseCommitLog(aheadResult.stdout),
      behindCommits: parseCommitLog(behindResult.stdout)
    }
  }

  async conflictVersions(folderPath: string | null, rawPath: unknown): Promise<{ base: string; ours: string; theirs: string; result: string }> {
    const relativePath = checkRepoPath(rawPath)
    const root = await this.requireRepo(folderPath)
    const readStage = async (stage: number): Promise<string> => {
      const result = await this.local(root, ['show', `:${stage}:${relativePath}`])
      return result.code === 0 ? result.stdout : ''
    }
    const resultFile = await this.readWorkingFile(root, relativePath)
    return {
      base: await readStage(1),
      ours: await readStage(2),
      theirs: await readStage(3),
      result: resultFile
    }
  }

  async resolveConflict(folderPath: string | null, rawPath: unknown, rawContent: unknown): Promise<GitOperationResult> {
    const relativePath = checkRepoPath(rawPath)
    const content = typeof rawContent === 'string' ? rawContent : ''
    return this.exclusive(() =>
      this.guard(async () => {
        const root = await this.requireRepo(folderPath)
        await this.writeWorkingFile(root, relativePath, content)
        const add = await this.local(root, ['add', '--', relativePath])
        const text = combineOutput(add)
        if (add.code !== 0) {
          const failure = classifyGitFailure(text, 'Git could not stage the resolved file.')
          return this.toOperationResult(this.failure(failure.kind, failure.message))
        }
        return this.toOperationResult(this.success('Saved the resolved file and staged it.'))
      })
    )
  }

  async continueMerge(folderPath: string | null): Promise<GitOperationResult> {
    return this.exclusive(() =>
      this.guard(async () => {
        const root = await this.requireRepo(folderPath)
        const result = await this.local(root, ['commit', '--no-edit'])
        const text = combineOutput(result)
        if (result.code !== 0) {
          const failure = classifyGitFailure(text, 'Git could not finish the merge.')
          return this.toOperationResult(this.failure(failure.kind, failure.message))
        }
        return this.toOperationResult(this.success('Merge completed.'))
      })
    )
  }

  /* ------------------------------------------------------------------------ */
  /* Branches, init, remote                                                   */
  /* ------------------------------------------------------------------------ */

  async createBranch(folderPath: string | null, rawName: unknown): Promise<GitOperationResult> {
    const nameError = validateBranchName(rawName)
    if (nameError) return this.toOperationResult(this.failure('other', nameError))
    const name = (rawName as string).trim()

    return this.exclusive(() =>
      this.guard(async () => {
        const root = await this.requireRepo(folderPath)
        const result = await this.local(root, ['checkout', '-b', name])
        const text = combineOutput(result)
        if (result.code !== 0) {
          if (/already exists/i.test(text)) {
            return this.toOperationResult(this.failure('other', `A branch named "${name}" already exists.`))
          }
          const failure = classifyGitFailure(text, 'Git could not create the branch.')
          return this.toOperationResult(this.failure(failure.kind, failure.message))
        }
        return this.toOperationResult(this.success(`Created and switched to branch ${name}.`))
      })
    )
  }

  async switchBranch(folderPath: string | null, rawName: unknown): Promise<GitOperationResult> {
    const nameError = validateBranchName(rawName)
    if (nameError) return this.toOperationResult(this.failure('other', nameError))
    const name = (rawName as string).trim()

    return this.exclusive(() =>
      this.guard(async () => {
        const root = await this.requireRepo(folderPath)
        const branches = await this.readBranches(root)
        const localBranch = branches.find((branch) => !branch.remote && branch.name === name)
        const remoteBranch = branches.find((branch) => branch.remote && branch.name === name)
        if (!localBranch && !remoteBranch) {
          return this.toOperationResult(this.failure('other', `Branch "${name}" was not found.`))
        }

        // A local branch with the same short name wins. A remote-only branch
        // becomes a local branch that tracks it.
        const args = localBranch ? ['checkout', localBranch.name] : ['checkout', '--track', name]
        const result = await this.local(root, args)
        const text = combineOutput(result)
        if (result.code !== 0) {
          const failure = classifyGitFailure(text, 'Git could not switch branches.')
          return this.toOperationResult(this.failure(failure.kind, failure.message))
        }
        const target = localBranch ? localBranch.name : name.slice(name.indexOf('/') + 1)
        return this.toOperationResult(this.success(`Switched to branch ${target}.`))
      })
    )
  }

  async init(folderPath: string | null): Promise<GitOperationResult> {
    if (!folderPath) return this.toOperationResult(this.failure('other', 'Open a folder first.'))
    try {
      const info = await stat(folderPath)
      if (!info.isDirectory()) return this.toOperationResult(this.failure('other', 'Open a folder first.'))
    } catch {
      return this.toOperationResult(this.failure('other', 'The open folder no longer exists.'))
    }

    return this.exclusive(() =>
      this.guard(async () => {
        if (await this.repoRoot(folderPath)) {
          return this.toOperationResult(this.failure('other', 'This folder is already a git repository.'))
        }

        let result = await this.local(folderPath, ['init', '-b', 'main'])
        if (result.code !== 0 && /unknown switch|usage: git init/i.test(result.stderr)) {
          result = await this.local(folderPath, ['init'])
        }
        if (result.code !== 0) {
          const failure = classifyGitFailure(combineOutput(result), 'Git could not create a repository here.')
          return this.toOperationResult(this.failure(failure.kind, failure.message))
        }
        return this.toOperationResult(this.success('Created a new git repository on branch main.'))
      })
    )
  }

  async setRemote(folderPath: string | null, rawUrl: unknown): Promise<GitOperationResult> {
    const url = this.normalizeClone(typeof rawUrl === 'string' ? rawUrl : '')
    if (!url) {
      return this.toOperationResult(this.failure('other', `Enter a GitHub repository URL, like ${CLONE_URL_EXAMPLE}.`))
    }

    return this.exclusive(() =>
      this.guard(async () => {
        const root = await this.requireRepo(folderPath)
        const remotes = parseRemotes((await this.local(root, ['remote', '-v'])).stdout)
        const exists = remotes.some((remote) => remote.name === 'origin')
        const result = await this.local(root, [
          'remote',
          exists ? 'set-url' : 'add',
          'origin',
          url
        ])
        if (result.code !== 0) {
          const failure = classifyGitFailure(combineOutput(result), 'Git could not save the remote URL.')
          return this.toOperationResult(this.failure(failure.kind, failure.message))
        }
        return this.toOperationResult(this.success(`Remote origin is set to ${url}.`))
      })
    )
  }

  /* ------------------------------------------------------------------------ */
  /* Clone                                                                    */
  /* ------------------------------------------------------------------------ */

  private folderNameFromUrl(url: string): string | null {
    // Accept both URL slashes and Windows backslashes (local paths and drive letters).
    const match = /[\\/]([^\\/]+?)(?:\.git)?[\\/]?$/.exec(url)
    const name = (match?.[1] ?? '').replace(/\.git$/i, '')
    if (name.length === 0 || name.length > 200) return null
    return /^[A-Za-z0-9._-]+$/.test(name) && name !== '.' && name !== '..' ? name : null
  }

  /**
   * Clones a GitHub repository into a new folder under the chosen parent
   * folder. Refuses to touch an existing folder. Progress goes to onProgress.
   */
  async clone(
    rawUrl: unknown,
    rawParent: unknown,
    onProgress?: (progress: GitCloneProgress) => void
  ): Promise<GitCloneResult> {
    if (this.cloning) return { ok: false, path: null, message: 'A clone is already running. Wait for it to finish.' }
    if (typeof rawParent !== 'string' || rawParent.length === 0 || rawParent.length > 4096) {
      return { ok: false, path: null, message: 'Choose a folder for the clone first.' }
    }

    const normalized = this.normalizeClone(typeof rawUrl === 'string' ? rawUrl : '')
    if (!normalized) {
      return { ok: false, path: null, message: `Enter a GitHub repository URL, like ${CLONE_URL_EXAMPLE}.` }
    }

    let parentInfo: Stats
    try {
      parentInfo = await stat(rawParent)
    } catch {
      return { ok: false, path: null, message: 'The chosen folder no longer exists.' }
    }
    if (!parentInfo.isDirectory()) {
      return { ok: false, path: null, message: 'The chosen location is not a folder.' }
    }

    const folderName = this.folderNameFromUrl(normalized)
    if (!folderName) {
      return { ok: false, path: null, message: `Enter a GitHub repository URL, like ${CLONE_URL_EXAMPLE}.` }
    }
    const target = join(rawParent, folderName)

    try {
      await access(target, constants.F_OK)
      return {
        ok: false,
        path: null,
        message: `A file or folder named "${folderName}" already exists in that location. Choose another folder or rename it first.`
      }
    } catch {
      // The target does not exist yet, which is what clone needs.
    }

    this.cloning = true
    try {
      let buffer = ''
      let lastPhase = ''
      let lastPercent: number | null = null

      const result = await this.network(
        rawParent,
        ['clone', '--progress', '--', normalized, target],
        CLONE_TIMEOUT_MS,
        (chunk) => {
          buffer = `${buffer}${chunk}`.slice(-4000)
          const progress = parseCloneProgress(buffer)
          if (!progress) return
          if (progress.phase === lastPhase && progress.percent === lastPercent) return
          lastPhase = progress.phase
          lastPercent = progress.percent
          onProgress?.(progress)
        }
      )

      if (result.code !== 0) {
        const failure = classifyGitFailure(combineOutput(result), 'Git could not clone the repository.')
        return { ok: false, path: null, message: failure.message }
      }

      onProgress?.({ percent: 100, phase: 'Done' })
      return { ok: true, path: target, message: `Cloned ${folderName} into ${rawParent}.` }
    } catch (error) {
      if (error instanceof GitMissingError) return { ok: false, path: null, message: GIT_MISSING_MESSAGE }
      if (error instanceof GitTimeoutError) return { ok: false, path: null, message: error.message }
      throw error
    } finally {
      this.cloning = false
    }
  }
}
