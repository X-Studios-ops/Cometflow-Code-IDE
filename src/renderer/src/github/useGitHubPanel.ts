import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type {
  GitChange,
  GitCloneProgress,
  GitCommit,
  GitDiffPreview,
  GitHubAuthStatus,
  GitOperationResult,
  GitSnapshot
} from '@shared/contracts'
import { userMessageFromError } from '@shared/errors'
import { normalizeCloneUrl, validateBranchName } from '@shared/git'
import { normalizeGithubClientId } from '@shared/settings'

export type GitSelection =
  | { type: 'change'; path: string; staged: boolean }
  | { type: 'commit'; hash: string }
  | null

export interface GitNotice {
  kind: 'ok' | 'error' | 'conflict'
  title: string
  message: string
  /** Conflicting files to show and open. */
  files: string[]
}

export interface DeviceFlowState {
  flowId: string
  userCode: string
  verificationUri: string
  intervalSeconds: number
}

export type GitBusy =
  | null
  | 'auth'
  | 'stage'
  | 'commit'
  | 'commit-push'
  | 'push'
  | 'pull'
  | 'sync'
  | 'fetch'
  | 'branch'
  | 'init'
  | 'remote'
  | 'abort'
  | 'clone'
  | 'history'
  | 'refresh'

export interface PendingClone {
  url: string
  parent: string
  folderName: string
}

export interface GitHubPanelController {
  auth: GitHubAuthStatus | null
  snapshot: GitSnapshot | null
  snapshotLoading: boolean
  busy: GitBusy
  notice: GitNotice | null
  commitMessage: string
  setCommitMessage: (value: string) => void
  selection: GitSelection
  selectedCommit: GitCommit | null
  diff: GitDiffPreview | null
  diffLoading: boolean
  diffError: string | null
  history: GitCommit[]
  historyExpanded: boolean
  deviceFlow: DeviceFlowState | null
  signInError: string | null
  cloneProgress: GitCloneProgress | null
  pendingClone: PendingClone | null
  clearNotice: () => void
  refresh: () => Promise<void>
  startSignIn: (clientIdInput?: string) => Promise<void>
  cancelSignIn: () => void
  signOut: () => Promise<void>
  toggleStage: (change: GitChange) => Promise<void>
  stageAll: () => Promise<void>
  unstageAll: () => Promise<void>
  commit: () => Promise<void>
  commitAndPush: () => Promise<void>
  push: () => Promise<void>
  pull: () => Promise<void>
  sync: () => Promise<void>
  fetch: () => Promise<void>
  abortMerge: () => Promise<void>
  createBranch: (name: string) => Promise<boolean>
  switchBranch: (name: string) => Promise<void>
  initRepo: () => Promise<void>
  saveRemote: (url: string) => Promise<boolean>
  chooseCloneTarget: (url: string) => Promise<boolean>
  confirmClone: () => Promise<void>
  cancelClone: () => void
  selectChange: (change: GitChange) => void
  selectCommit: (commit: GitCommit) => void
  loadMoreHistory: () => Promise<void>
}

interface UseGitHubPanelOptions {
  folderPath: string | null
  onOpenFolder: (path: string) => Promise<void>
  onSaveClientId: (clientId: string | null) => Promise<void>
}

const HISTORY_MORE_LIMIT = 50
const CLONE_URL_MESSAGE = 'Enter a GitHub repository URL, like https://github.com/owner/repo.'

/**
 * Holds the state of the GitHub Source Control & Sync panel: the GitHub
 * account, the repository snapshot, the selected diff or commit, and every
 * action the user can start. Nothing changes on disk or on GitHub until an
 * action is called.
 */
export function useGitHubPanel({
  folderPath,
  onOpenFolder,
  onSaveClientId
}: UseGitHubPanelOptions): GitHubPanelController {
  const [auth, setAuth] = useState<GitHubAuthStatus | null>(null)
  const [snapshot, setSnapshot] = useState<GitSnapshot | null>(null)
  const [snapshotLoading, setSnapshotLoading] = useState(true)
  const [busy, setBusy] = useState<GitBusy>(null)
  const [notice, setNotice] = useState<GitNotice | null>(null)
  const [commitMessage, setCommitMessage] = useState('')
  const [selection, setSelection] = useState<GitSelection>(null)
  const [diff, setDiff] = useState<GitDiffPreview | null>(null)
  const [diffLoading, setDiffLoading] = useState(false)
  const [diffError, setDiffError] = useState<string | null>(null)
  const [history, setHistory] = useState<GitCommit[]>([])
  const [historyExpanded, setHistoryExpanded] = useState(false)
  const [deviceFlow, setDeviceFlow] = useState<DeviceFlowState | null>(null)
  const [signInError, setSignInError] = useState<string | null>(null)
  const [cloneProgress, setCloneProgress] = useState<GitCloneProgress | null>(null)
  const [pendingClone, setPendingClone] = useState<PendingClone | null>(null)

  const busyRef = useRef<GitBusy>(null)
  const pollingRef = useRef(false)

  const runBusy = useCallback(async <T>(kind: GitBusy, task: () => Promise<T>): Promise<T | null> => {
    if (busyRef.current !== null) return null
    busyRef.current = kind
    setBusy(kind)
    try {
      return await task()
    } finally {
      busyRef.current = null
      setBusy(null)
    }
  }, [])

  const applySnapshot = useCallback((next: GitSnapshot) => {
    setSnapshot(next)
    setHistory(next.history)
    setHistoryExpanded(false)
    setSelection((current) => {
      if (!current) return current
      if (current.type === 'commit') {
        return next.history.some((commit) => commit.hash === current.hash) ? current : null
      }
      const stillThere = next.changes.some(
        (change) => change.path === current.path && change.staged === current.staged
      )
      return stillThere ? current : null
    })
  }, [])

  const refresh = useCallback(async (): Promise<void> => {
    try {
      const [status, next] = await Promise.all([
        window.cometflow.github.status(),
        window.cometflow.git.snapshot()
      ])
      setAuth(status)
      applySnapshot(next)
    } catch (caught) {
      setNotice({
        kind: 'error',
        title: 'Could not read the repository',
        message: userMessageFromError(caught),
        files: []
      })
    }
  }, [applySnapshot])

  const manualRefresh = useCallback(async () => {
    await runBusy('refresh', refresh)
  }, [runBusy, refresh])

  // Load on mount and whenever the open folder changes.
  useEffect(() => {
    let cancelled = false
    setSelection(null)
    setNotice(null)
    setSnapshotLoading(true)
    void refresh().finally(() => {
      if (!cancelled) setSnapshotLoading(false)
    })
    return () => {
      cancelled = true
    }
  }, [folderPath, refresh])

  // Load the diff for the selected file whenever the selection changes.
  useEffect(() => {
    if (!selection || selection.type !== 'change') {
      setDiff(null)
      setDiffError(null)
      setDiffLoading(false)
      return
    }
    let cancelled = false
    setDiffLoading(true)
    setDiffError(null)
    window.cometflow.git
      .diff(selection.path, selection.staged)
      .then((preview) => {
        if (cancelled) return
        setDiff(preview)
        setDiffLoading(false)
      })
      .catch((caught: unknown) => {
        if (cancelled) return
        setDiff(null)
        setDiffError(userMessageFromError(caught))
        setDiffLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [selection])

  // Clone progress arrives from the main process while git clone runs.
  useEffect(() => window.cometflow.git.onCloneProgress(setCloneProgress), [])

  /* ------------------------------------------------------------------------ */
  /* Result helpers                                                           */
  /* ------------------------------------------------------------------------ */

  const showResult = useCallback((result: GitOperationResult, okTitle: string, failTitle: string) => {
    if (result.ok) {
      setNotice({ kind: 'ok', title: okTitle, message: result.message, files: [] })
      return
    }
    setNotice({
      kind: result.failure === 'conflict' ? 'conflict' : 'error',
      title: failTitle,
      message: result.message,
      files: result.conflicts
    })
  }, [])

  const runOperation = useCallback(
    async (
      kind: GitBusy,
      action: () => Promise<GitOperationResult>,
      okTitle: string,
      failTitle: string
    ): Promise<GitOperationResult | null> => {
      const result = await runBusy(kind, async () => {
        try {
          const value = await action()
          await refresh()
          return value
        } catch (caught) {
          setNotice({ kind: 'error', title: failTitle, message: userMessageFromError(caught), files: [] })
          return null
        }
      })
      if (result) showResult(result, okTitle, failTitle)
      return result
    },
    [runBusy, refresh, showResult]
  )

  /* ------------------------------------------------------------------------ */
  /* GitHub sign-in                                                           */
  /* ------------------------------------------------------------------------ */

  const startSignIn = useCallback(
    async (clientIdInput?: string): Promise<void> => {
      setSignInError(null)
      if (clientIdInput !== undefined) {
        const trimmed = clientIdInput.trim()
        const valid = trimmed.length === 0 ? null : normalizeGithubClientId(trimmed)
        if (trimmed.length > 0 && !valid) {
          setSignInError(
            'That client ID does not look right. Copy the Client ID from your GitHub OAuth app settings.'
          )
          return
        }
        try {
          await onSaveClientId(valid)
        } catch (caught) {
          setSignInError(userMessageFromError(caught))
          return
        }
      }

      const flow = await runBusy('auth', async () => {
        try {
          return await window.cometflow.github.startDevice()
        } catch (caught) {
          setSignInError(userMessageFromError(caught))
          return null
        }
      })
      if (!flow) return

      setDeviceFlow({
        flowId: flow.flowId,
        userCode: flow.userCode,
        verificationUri: flow.verificationUri,
        intervalSeconds: Math.max(5, flow.intervalSeconds)
      })
    },
    [runBusy, onSaveClientId]
  )

  // Poll GitHub at the interval it asks for until the user approves or the code expires.
  useEffect(() => {
    if (!deviceFlow) return
    let cancelled = false
    const flowId = deviceFlow.flowId

    const timer = window.setInterval(() => {
      if (pollingRef.current) return
      pollingRef.current = true
      window.cometflow.github
        .pollDevice(flowId)
        .then((poll) => {
          if (cancelled) return
          if (poll.state === 'pending') return
          if (poll.state === 'slow_down') {
            setDeviceFlow((current) =>
              current && current.flowId === flowId
                ? { ...current, intervalSeconds: poll.intervalSeconds ?? current.intervalSeconds + 5 }
                : current
            )
            return
          }
          setDeviceFlow(null)
          if (poll.state === 'complete') {
            setSignInError(null)
            setNotice({
              kind: 'ok',
              title: 'Signed in to GitHub',
              message: poll.message ?? `Signed in as ${poll.user?.login ?? 'your GitHub account'}.`,
              files: []
            })
            void refresh()
          } else {
            setSignInError(poll.message ?? 'GitHub sign-in did not finish. Try again.')
          }
        })
        .catch((caught: unknown) => {
          if (cancelled) return
          setDeviceFlow(null)
          setSignInError(userMessageFromError(caught))
        })
        .finally(() => {
          pollingRef.current = false
        })
    }, deviceFlow.intervalSeconds * 1000)

    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [deviceFlow, refresh])

  const cancelSignIn = useCallback(() => {
    if (deviceFlow) {
      void window.cometflow.github.cancelDevice(deviceFlow.flowId).catch(() => undefined)
    }
    setDeviceFlow(null)
    setSignInError(null)
  }, [deviceFlow])

  const signOut = useCallback(async () => {
    await runBusy('auth', async () => {
      try {
        const status = await window.cometflow.github.signOut()
        setAuth(status)
        setNotice({
          kind: 'ok',
          title: 'Signed out of GitHub',
          message: 'The saved GitHub sign-in was removed from this computer.',
          files: []
        })
      } catch (caught) {
        setNotice({ kind: 'error', title: 'Sign out failed', message: userMessageFromError(caught), files: [] })
      }
    })
  }, [runBusy])

  /* ------------------------------------------------------------------------ */
  /* Changes and commits                                                      */
  /* ------------------------------------------------------------------------ */

  const toggleStage = useCallback(
    async (change: GitChange): Promise<void> => {
      await runBusy('stage', async () => {
        try {
          const next = change.staged
            ? await window.cometflow.git.unstage([change.path])
            : await window.cometflow.git.stage([change.path])
          applySnapshot(next)
        } catch (caught) {
          setNotice({
            kind: 'error',
            title: change.staged ? 'Could not unstage the file' : 'Could not stage the file',
            message: userMessageFromError(caught),
            files: []
          })
        }
      })
    },
    [runBusy, applySnapshot]
  )

  const stageAll = useCallback(async () => {
    await runBusy('stage', async () => {
      try {
        applySnapshot(await window.cometflow.git.stageAll())
      } catch (caught) {
        setNotice({ kind: 'error', title: 'Could not stage the changes', message: userMessageFromError(caught), files: [] })
      }
    })
  }, [runBusy, applySnapshot])

  const unstageAll = useCallback(async () => {
    await runBusy('stage', async () => {
      try {
        applySnapshot(await window.cometflow.git.unstageAll())
      } catch (caught) {
        setNotice({ kind: 'error', title: 'Could not unstage the changes', message: userMessageFromError(caught), files: [] })
      }
    })
  }, [runBusy, applySnapshot])

  const commit = useCallback(async () => {
    const message = commitMessage
    const result = await runBusy('commit', async () => {
      try {
        const value = await window.cometflow.git.commit(message)
        if (value.ok) setCommitMessage('')
        await refresh()
        return value
      } catch (caught) {
        setNotice({ kind: 'error', title: 'Commit failed', message: userMessageFromError(caught), files: [] })
        return null
      }
    })
    if (result) showResult(result, 'Commit created', 'Commit failed')
  }, [commitMessage, runBusy, refresh, showResult])

  const commitAndPush = useCallback(async () => {
    const message = commitMessage
    const result = await runBusy('commit-push', async () => {
      try {
        const value = await window.cometflow.git.commitAndPush(message)
        if (value.ok) setCommitMessage('')
        await refresh()
        return value
      } catch (caught) {
        setNotice({ kind: 'error', title: 'Commit and push failed', message: userMessageFromError(caught), files: [] })
        return null
      }
    })
    if (!result) return
    if (result.ok) {
      setNotice({ kind: 'ok', title: 'Committed and pushed', message: result.message, files: [] })
    } else {
      setNotice({
        kind: 'error',
        title: result.message.includes('The push failed')
          ? 'Committed locally, push failed'
          : 'Commit and push failed',
        message: result.message,
        files: []
      })
    }
  }, [commitMessage, runBusy, refresh])

  /* ------------------------------------------------------------------------ */
  /* Remote actions                                                           */
  /* ------------------------------------------------------------------------ */

  const push = useCallback(async () => {
    await runOperation('push', () => window.cometflow.git.push(), 'Push finished', 'Push failed')
  }, [runOperation])

  const pull = useCallback(async () => {
    await runOperation('pull', () => window.cometflow.git.pull(), 'Pull finished', 'Pull stopped')
  }, [runOperation])

  const sync = useCallback(async () => {
    await runOperation('sync', () => window.cometflow.git.sync(), 'Sync finished', 'Sync stopped')
  }, [runOperation])

  const fetchRemote = useCallback(async () => {
    await runOperation('fetch', () => window.cometflow.git.fetch(), 'Fetch finished', 'Fetch failed')
  }, [runOperation])

  const abortMerge = useCallback(async () => {
    await runOperation('abort', () => window.cometflow.git.abortMerge(), 'Merge aborted', 'Could not abort the merge')
  }, [runOperation])

  const createBranch = useCallback(
    async (name: string): Promise<boolean> => {
      const nameError = validateBranchName(name)
      if (nameError) {
        setNotice({ kind: 'error', title: 'Branch not created', message: nameError, files: [] })
        return false
      }
      const result = await runOperation(
        'branch',
        () => window.cometflow.git.createBranch(name.trim()),
        'Branch created',
        'Branch not created'
      )
      return result?.ok === true
    },
    [runOperation]
  )

  const switchBranch = useCallback(
    async (name: string) => {
      await runOperation('branch', () => window.cometflow.git.switchBranch(name), 'Branch switched', 'Could not switch branches')
    },
    [runOperation]
  )

  const initRepo = useCallback(async () => {
    await runOperation('init', () => window.cometflow.git.init(), 'Repository created', 'Could not create a repository')
  }, [runOperation])

  const saveRemote = useCallback(
    async (url: string): Promise<boolean> => {
      if (!normalizeCloneUrl(url)) {
        setNotice({ kind: 'error', title: 'Remote not saved', message: CLONE_URL_MESSAGE, files: [] })
        return false
      }
      const result = await runOperation('remote', () => window.cometflow.git.setRemote(url), 'Remote saved', 'Remote not saved')
      return result?.ok === true
    },
    [runOperation]
  )

  /* ------------------------------------------------------------------------ */
  /* Clone                                                                    */
  /* ------------------------------------------------------------------------ */

  const chooseCloneTarget = useCallback(async (url: string): Promise<boolean> => {
    const normalized = normalizeCloneUrl(url)
    if (!normalized) {
      setNotice({ kind: 'error', title: 'Clone not started', message: CLONE_URL_MESSAGE, files: [] })
      return false
    }
    try {
      const parent = await window.cometflow.git.chooseCloneTarget()
      if (!parent) return false
      const folderName = normalized.split('/').pop()?.replace(/\.git$/, '') ?? 'repository'
      setPendingClone({ url: url.trim(), parent, folderName })
      return true
    } catch (caught) {
      setNotice({ kind: 'error', title: 'Clone not started', message: userMessageFromError(caught), files: [] })
      return false
    }
  }, [])

  const cancelClone = useCallback(() => setPendingClone(null), [])

  const confirmClone = useCallback(async () => {
    const pending = pendingClone
    if (!pending) return
    setPendingClone(null)
    setCloneProgress(null)

    const result = await runBusy('clone', async () => {
      try {
        return await window.cometflow.git.clone(pending.url, pending.parent)
      } catch (caught) {
        setNotice({ kind: 'error', title: 'Clone failed', message: userMessageFromError(caught), files: [] })
        return null
      }
    })
    setCloneProgress(null)
    if (!result) return
    if (!result.ok || !result.path) {
      setNotice({ kind: 'error', title: 'Clone failed', message: result.message, files: [] })
      return
    }
    setNotice({ kind: 'ok', title: 'Clone finished', message: result.message, files: [] })
    await onOpenFolder(result.path)
    await refresh()
  }, [pendingClone, runBusy, onOpenFolder, refresh])

  /* ------------------------------------------------------------------------ */
  /* Selection and history                                                    */
  /* ------------------------------------------------------------------------ */

  const selectChange = useCallback((change: GitChange) => {
    setSelection({ type: 'change', path: change.path, staged: change.staged })
  }, [])

  const selectCommit = useCallback((commit: GitCommit) => {
    setSelection({ type: 'commit', hash: commit.hash })
  }, [])

  const loadMoreHistory = useCallback(async () => {
    await runBusy('history', async () => {
      try {
        const commits = await window.cometflow.git.history(HISTORY_MORE_LIMIT)
        setHistory(commits)
        setHistoryExpanded(true)
      } catch (caught) {
        setNotice({ kind: 'error', title: 'Could not load more history', message: userMessageFromError(caught), files: [] })
      }
    })
  }, [runBusy])

  const selectedCommit = useMemo(
    () => (selection?.type === 'commit' ? history.find((commit) => commit.hash === selection.hash) ?? null : null),
    [selection, history]
  )

  return {
    auth,
    snapshot,
    snapshotLoading,
    busy,
    notice,
    commitMessage,
    setCommitMessage,
    selection,
    selectedCommit,
    diff,
    diffLoading,
    diffError,
    history,
    historyExpanded,
    deviceFlow,
    signInError,
    cloneProgress,
    pendingClone,
    clearNotice: () => setNotice(null),
    refresh: manualRefresh,
    startSignIn,
    cancelSignIn,
    signOut,
    toggleStage,
    stageAll,
    unstageAll,
    commit,
    commitAndPush,
    push,
    pull,
    sync,
    fetch: fetchRemote,
    abortMerge,
    createBranch,
    switchBranch,
    initRepo,
    saveRemote,
    chooseCloneTarget,
    confirmClone,
    cancelClone,
    selectChange,
    selectCommit,
    loadMoreHistory
  }
}
