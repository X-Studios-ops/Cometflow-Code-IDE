import { useState, type FormEvent, type ReactElement } from 'react'
import {
  ArrowDown,
  ArrowUp,
  Check,
  CircleCheck,
  CircleExclamationPoint,
  CloudDownload,
  CloudUpload,
  Copy,
  ExternalLink,
  FileDiff,
  FolderGit2,
  GitBranch,
  GitBranchPlus,
  GitCommitHorizontal,
  LogOut,
  RefreshCw,
  X
} from 'lucide-react'
import type { AppSettings, GitBranch as GitBranchInfo, GitChange, GitCommit } from '@shared/contracts'
import {
  CLONE_URL_EXAMPLE,
  GITHUB_DEVELOPER_SETTINGS_URL,
  GITHUB_DEVICE_LOGIN_URL
} from '@shared/git'
import { ConfirmDialog } from '@renderer/editor/dialogs'
import { FileTypeIcon } from '@renderer/editor/fileIcons'
import { DiffView } from './DiffView'
import {
  useGitHubPanel,
  type DeviceFlowState,
  type GitBusy,
  type GitNotice,
  type PendingClone
} from './useGitHubPanel'
import './github.css'

interface GitHubPanelProps {
  folderPath: string | null
  settings: AppSettings
  onOpenFolder: (path: string) => Promise<void>
  onOpenFile: (path: string) => void
  onSaveClientId: (clientId: string | null) => Promise<void>
}

const BUSY_LABELS: Record<Exclude<GitBusy, null>, string> = {
  auth: 'Talking to GitHub…',
  stage: 'Updating the staging area…',
  commit: 'Creating the commit…',
  'commit-push': 'Committing and pushing…',
  push: 'Pushing to the remote…',
  pull: 'Pulling from the remote…',
  sync: 'Pulling, then pushing…',
  fetch: 'Fetching from the remote…',
  branch: 'Updating branches…',
  init: 'Creating the repository…',
  remote: 'Saving the remote…',
  abort: 'Aborting the merge…',
  clone: 'Cloning the repository…',
  history: 'Loading more history…',
  refresh: 'Refreshing repository status…'
}

const KIND_WORDS: Record<GitChange['kind'], string> = {
  modified: 'Modified',
  added: 'Added',
  deleted: 'Deleted',
  renamed: 'Renamed',
  copied: 'Copied',
  untracked: 'Untracked',
  conflicted: 'Conflict',
  typechanged: 'Type changed',
  other: 'Changed'
}

const LOAD_MORE_THRESHOLD = 15

function splitPath(path: string): { name: string; dir: string } {
  const slash = path.lastIndexOf('/')
  return slash >= 0 ? { name: path.slice(slash + 1), dir: path.slice(0, slash) } : { name: path, dir: '' }
}

function changeLetter(change: GitChange): string {
  if (change.kind === 'conflicted') return '!'
  if (change.kind === 'untracked') return 'U'
  const cleaned = change.code.replace(/[?]/g, '').trim()
  return (cleaned.length > 0 ? cleaned : 'M').slice(0, 1).toUpperCase()
}

function formatWhen(iso: string): string {
  const then = new Date(iso).getTime()
  if (Number.isNaN(then)) return iso
  const seconds = Math.max(0, Math.round((Date.now() - then) / 1000))
  if (seconds < 60) return 'just now'
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} h ago`
  const days = Math.round(hours / 24)
  if (days < 30) return `${days} d ago`
  return new Date(then).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
}

function samePath(a: string, b: string): boolean {
  const clean = (value: string): string => value.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase()
  return clean(a) === clean(b)
}

function remoteShortName(branch: GitBranchInfo): string {
  const slash = branch.name.indexOf('/')
  return slash >= 0 ? branch.name.slice(slash + 1) : branch.name
}

/**
 * The GitHub Source Control & Sync panel: account sign-in, repository
 * detection, clone/init, changes with diffs, commits, push/pull/sync,
 * branches, and history. Every action runs only when the user clicks it.
 */
export function GitHubPanel({ folderPath, settings, onOpenFolder, onOpenFile, onSaveClientId }: GitHubPanelProps) {
  const git = useGitHubPanel({ folderPath, onOpenFolder, onSaveClientId })
  const [clientIdInput, setClientIdInput] = useState('')
  const [clientFormOpen, setClientFormOpen] = useState(false)
  const [cloneFormOpen, setCloneFormOpen] = useState(false)
  const [cloneUrl, setCloneUrl] = useState('')
  const [remoteFormOpen, setRemoteFormOpen] = useState(false)
  const [remoteInput, setRemoteInput] = useState('')
  const [branchFormOpen, setBranchFormOpen] = useState(false)
  const [branchName, setBranchName] = useState('')
  const [confirm, setConfirm] = useState<'signout' | 'abort' | null>(null)
  const [copiedCode, setCopiedCode] = useState(false)

  const dark = settings.editorTheme === 'dark'
  const snapshot = git.snapshot
  const repo = snapshot?.repo ?? null
  const auth = git.auth
  const busy = git.busy
  const locked = busy !== null
  const canOpenFiles = repo !== null && folderPath !== null && samePath(repo.root, folderPath)

  const changes = snapshot?.changes ?? []
  const conflictChanges = changes.filter((change) => change.kind === 'conflicted')
  const stagedChanges = changes.filter((change) => change.staged && change.kind !== 'conflicted')
  const unstagedChanges = changes.filter((change) => !change.staged && change.kind !== 'conflicted')
  const branches = snapshot?.branches ?? []
  const localBranches = branches.filter((branch) => !branch.remote)
  const remoteBranches = branches.filter((branch) => branch.remote)
  const hasRemote = Boolean(repo?.remoteName && repo?.remoteUrl)
  const localNames = new Set(localBranches.map((branch) => branch.name))

  const openExternal = (url: string): void => {
    void window.cometflow.app.openExternal(url).catch(() => undefined)
  }

  const submitClientId = (event: FormEvent): void => {
    event.preventDefault()
    void git.startSignIn(clientIdInput)
  }

  const submitClone = (event: FormEvent): void => {
    event.preventDefault()
    void git.chooseCloneTarget(cloneUrl)
  }

  const submitRemote = async (event: FormEvent): Promise<void> => {
    event.preventDefault()
    const saved = await git.saveRemote(remoteInput)
    if (saved) setRemoteFormOpen(false)
  }

  const submitBranch = async (event: FormEvent): Promise<void> => {
    event.preventDefault()
    const created = await git.createBranch(branchName)
    if (created) {
      setBranchName('')
      setBranchFormOpen(false)
    }
  }

  const copyDeviceCode = (flow: DeviceFlowState): void => {
    void window.cometflow.clipboard
      .writeText(flow.userCode)
      .then(() => {
        setCopiedCode(true)
        window.setTimeout(() => setCopiedCode(false), 1800)
      })
      .catch(() => undefined)
  }

  /* ---------------------------------------------------------------------- */
  /* Sidebar sections                                                       */
  /* ---------------------------------------------------------------------- */

  const renderAccount = (): ReactElement => {
    if (auth === null) {
      return (
        <section className="git-section" aria-label="GitHub account">
          <div className="git-section__head">
            <h3 className="git-section__title">GitHub account</h3>
          </div>
          <p className="git-copy git-copy--last">Checking GitHub sign-in…</p>
        </section>
      )
    }

    if (auth.signedIn && auth.user) {
      return (
        <section className="git-section" aria-label="GitHub account">
          <div className="git-section__head">
            <h3 className="git-section__title">
              <CircleCheck size={14} aria-hidden="true" />
              GitHub account
            </h3>
          </div>
          <div className="git-account">
            {auth.user.avatarDataUrl ? (
              <img className="git-account__avatar" src={auth.user.avatarDataUrl} alt="" />
            ) : (
              <span className="git-account__avatar git-account__avatar--placeholder" aria-hidden="true">
                <GitBranch size={16} />
              </span>
            )}
            <span className="git-account__who">
              <span className="git-account__login">{auth.user.login}</span>
              {auth.user.name && <span className="git-account__name">{auth.user.name}</span>}
            </span>
            <button
              type="button"
              className="btn btn--ghost btn--small"
              disabled={locked}
              onClick={() => setConfirm('signout')}
            >
              <LogOut size={14} aria-hidden="true" />
              Sign out
            </button>
          </div>
          <p className="git-hint" style={{ marginTop: 8 }}>
            Push and pull use this sign-in over HTTPS. The token stays encrypted on this computer and is never shown.
          </p>
        </section>
      )
    }

    if (git.deviceFlow) {
      const flow = git.deviceFlow
      const loginUrl = auth.deviceFlowUrl || GITHUB_DEVICE_LOGIN_URL
      return (
        <section className="git-section" aria-label="GitHub account">
          <div className="git-section__head">
            <h3 className="git-section__title">
              <GitBranch size={14} aria-hidden="true" />
              Connect GitHub
            </h3>
          </div>
          <div className="git-device">
            <p className="git-copy" style={{ marginBottom: 0 }}>
              Enter this code on GitHub, then approve the sign-in. This panel finishes by itself.
            </p>
            <code className="git-device__code" aria-label="GitHub device code">
              {flow.userCode}
            </code>
            <div className="git-actions">
              <button
                type="button"
                className="btn btn--primary btn--small"
                onClick={() => openExternal(flow.verificationUri || loginUrl)}
              >
                <ExternalLink size={14} aria-hidden="true" />
                Open github.com/login/device
              </button>
              <button type="button" className="btn btn--ghost btn--small" onClick={() => copyDeviceCode(flow)}>
                {copiedCode ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
                {copiedCode ? 'Copied' : 'Copy code'}
              </button>
            </div>
            <p className="git-hint">Waiting for your approval on GitHub…</p>
            <button type="button" className="git-link" onClick={git.cancelSignIn}>
              Cancel sign-in
            </button>
          </div>
        </section>
      )
    }

    const connectButton = (
      <button
        type="button"
        className="btn btn--primary btn--small"
        disabled={locked || !auth.encryptionAvailable}
        onClick={() => void git.startSignIn()}
      >
        <GitBranch size={14} aria-hidden="true" />
        Connect GitHub
      </button>
    )

    return (
      <section className="git-section" aria-label="GitHub account">
        <div className="git-section__head">
          <h3 className="git-section__title">
            <GitBranch size={14} aria-hidden="true" />
            Connect GitHub
          </h3>
        </div>

        {!auth.encryptionAvailable && (
          <p className="git-copy" role="alert">
            Secure storage is not available on this computer, so Cometflow cannot store a GitHub sign-in safely. Check
            that your system keyring is unlocked, then try again.
          </p>
        )}

        {git.signInError && (
          <p className="git-copy" role="alert" style={{ color: '#8e2a21' }}>
            {git.signInError}
          </p>
        )}

        {auth.configured && (
          <>
            <p className="git-copy">
              Sign in with GitHub&apos;s device code. You never type a token into Cometflow.
            </p>
            <div className="git-actions">
              {connectButton}
              <button
                type="button"
                className="git-link"
                style={{ alignSelf: 'center' }}
                onClick={() => setClientFormOpen((open) => !open)}
              >
                {clientFormOpen ? 'Hide client ID' : 'Change client ID'}
              </button>
            </div>
            <p className="git-hint" style={{ marginTop: 8 }}>
              Client ID from {auth.configSource === 'environment' ? 'the COMETFLOW_GITHUB_CLIENT_ID environment variable' : 'Cometflow settings'}.
            </p>
          </>
        )}

        {(!auth.configured || clientFormOpen) && (
          <>
            {!auth.configured && (
              <>
                <p className="git-copy">
                  GitHub sign-in needs a GitHub OAuth app client ID first. This is a one-time setup by the owner:
                </p>
                <ol className="git-steps">
                  <li>
                    Open{' '}
                    <button
                      type="button"
                      className="git-link"
                      onClick={() => openExternal(auth.developerSettingsUrl || GITHUB_DEVELOPER_SETTINGS_URL)}
                    >
                      GitHub developer settings
                    </button>{' '}
                    and choose <strong>New OAuth App</strong>.
                  </li>
                  <li>
                    Give it any name and homepage URL, set the callback URL to <code>http://localhost</code>, then tick{' '}
                    <strong>Enable Device Flow</strong> and create it.
                  </li>
                  <li>
                    Copy the app&apos;s <strong>Client ID</strong> and paste it here.
                  </li>
                </ol>
              </>
            )}
            <form className="git-form" onSubmit={submitClientId}>
              <label className="git-hint" htmlFor="git-client-id">
                GitHub OAuth client ID
              </label>
              <div className="git-form__row">
                <input
                  id="git-client-id"
                  className="git-input"
                  type="text"
                  value={clientIdInput}
                  placeholder="Iv1.0123456789abcdef"
                  autoComplete="off"
                  spellCheck={false}
                  disabled={locked}
                  onChange={(event) => setClientIdInput(event.target.value)}
                />
                <button
                  type="submit"
                  className="btn btn--primary btn--small"
                  disabled={locked || !auth.encryptionAvailable || clientIdInput.trim().length === 0}
                >
                  Save &amp; connect
                </button>
              </div>
              <p className="git-hint">
                The client ID is public and is saved in your Cometflow settings. You can also set{' '}
                <code>COMETFLOW_GITHUB_CLIENT_ID</code> before starting the app.
              </p>
            </form>
          </>
        )}
      </section>
    )
  }

  const renderCloneForm = (): ReactElement => (
    <form className="git-form" onSubmit={submitClone}>
      <label className="git-hint" htmlFor="git-clone-url">
        Repository URL
      </label>
      <div className="git-form__row">
        <input
          id="git-clone-url"
          className="git-input"
          type="text"
          value={cloneUrl}
          placeholder={CLONE_URL_EXAMPLE}
          autoComplete="off"
          spellCheck={false}
          disabled={locked}
          onChange={(event) => setCloneUrl(event.target.value)}
        />
      </div>
      <div className="git-actions">
        <button
          type="submit"
          className="btn btn--primary btn--small"
          disabled={locked || cloneUrl.trim().length === 0}
        >
          <FolderGit2 size={14} aria-hidden="true" />
          Clone Repository
        </button>
      </div>
      <p className="git-hint">
        Next you choose a target folder. Git clones into a new folder named after the repository inside it.
      </p>
    </form>
  )

  const renderNoRepo = (): ReactElement => (
    <section className="git-section" aria-label="Repository">
      <div className="git-section__head">
        <h3 className="git-section__title">
          <FolderGit2 size={14} aria-hidden="true" />
          Repository
        </h3>
      </div>
      <p className="git-copy">
        This folder is not a git repository yet. Clone a repository or initialize one to start tracking changes.
      </p>
      <div className="git-actions">
        <button
          type="button"
          className="btn btn--primary btn--small"
          disabled={locked}
          onClick={() => setCloneFormOpen((open) => !open)}
          aria-expanded={cloneFormOpen}
        >
          <FolderGit2 size={14} aria-hidden="true" />
          Clone Repository
        </button>
        <button type="button" className="btn btn--small" disabled={locked} onClick={() => void git.initRepo()}>
          <GitBranchPlus size={14} aria-hidden="true" />
          Initialize repository
        </button>
      </div>
      {cloneFormOpen && renderCloneForm()}
    </section>
  )

  const renderRepoSummary = (): ReactElement => {
    if (!repo) return <></>
    return (
      <section className="git-section" aria-label="Repository">
        <div className="git-section__head">
          <h3 className="git-section__title">
            <FolderGit2 size={14} aria-hidden="true" />
            Repository
          </h3>
          <div className="git-section__tools">
            <button
              type="button"
              className="icon-button icon-button--small"
              title="Refresh repository status"
              aria-label="Refresh repository status"
              disabled={locked}
              onClick={() => void git.refresh()}
            >
              <RefreshCw size={14} aria-hidden="true" />
            </button>
          </div>
        </div>

        <p className="git-repo__name" title={repo.root}>
          <FolderGit2 size={15} aria-hidden="true" />
          <span>{repo.name}</span>
        </p>
        <p className="git-repo__root" title={repo.root}>
          {repo.root}
        </p>

        <div className="git-facts">
          <span className="git-chip git-chip--branch" title="Current branch">
            <GitBranch size={12} aria-hidden="true" />
            <span>
              {repo.branch ?? (repo.detached ? 'Detached HEAD' : 'No branch')}
              {repo.unborn ? ' (no commits yet)' : ''}
            </span>
          </span>
          {repo.upstream && (
            <>
              <span className="git-chip git-chip--ahead" title={`${repo.ahead} commit(s) ahead of ${repo.upstream}`}>
                <ArrowUp size={12} aria-hidden="true" />
                <span>{repo.ahead} ahead</span>
              </span>
              <span className="git-chip git-chip--behind" title={`${repo.behind} commit(s) behind ${repo.upstream}`}>
                <ArrowDown size={12} aria-hidden="true" />
                <span>{repo.behind} behind</span>
              </span>
            </>
          )}
          {repo.headShort && (
            <span className="git-chip" title="Latest commit on this branch">
              <GitCommitHorizontal size={12} aria-hidden="true" />
              <span>{repo.headShort}</span>
            </span>
          )}
          {snapshot?.conflicted && (
            <span className="git-chip git-chip--warn" role="status">
              <CircleExclamationPoint size={12} aria-hidden="true" />
              <span>Merge conflict</span>
            </span>
          )}
        </div>

        <div className="git-remote">
          {repo.remoteUrl ? (
            <>
              <strong>Remote ({repo.remoteName ?? 'origin'}):</strong>
              <span className="git-remote__url" title={repo.remoteUrl}>
                {repo.remoteUrl}
              </span>
            </>
          ) : (
            <span>No remote is set yet. Add a GitHub repository URL to push and pull.</span>
          )}
        </div>

        {!repo.upstream && repo.remoteUrl && (
          <p className="git-hint" style={{ marginBottom: 9 }}>
            This branch is not tracking a remote branch yet. Push sets the upstream for you.
          </p>
        )}

        {remoteFormOpen ? (
          <form className="git-form" onSubmit={(event) => void submitRemote(event)}>
            <label className="git-hint" htmlFor="git-remote-url">
              GitHub repository URL
            </label>
            <div className="git-form__row">
              <input
                id="git-remote-url"
                className="git-input"
                type="text"
                value={remoteInput}
                placeholder={CLONE_URL_EXAMPLE}
                autoComplete="off"
                spellCheck={false}
                disabled={locked}
                onChange={(event) => setRemoteInput(event.target.value)}
              />
            </div>
            <div className="git-actions">
              <button
                type="submit"
                className="btn btn--primary btn--small"
                disabled={locked || remoteInput.trim().length === 0}
              >
                Save remote
              </button>
              <button
                type="button"
                className="btn btn--ghost btn--small"
                disabled={locked}
                onClick={() => setRemoteFormOpen(false)}
              >
                Cancel
              </button>
            </div>
          </form>
        ) : (
          <div className="git-actions" style={{ marginBottom: 9 }}>
            <button
              type="button"
              className="btn btn--ghost btn--small"
              disabled={locked}
              onClick={() => {
                setRemoteInput(repo.remoteUrl ?? '')
                setRemoteFormOpen(true)
              }}
            >
              {repo.remoteUrl ? 'Edit remote' : 'Add remote'}
            </button>
            {repo.github && (
              <button
                type="button"
                className="btn btn--ghost btn--small"
                onClick={() => openExternal(repo.github ? repo.github.webUrl : repo.remoteUrl ?? '')}
              >
                <ExternalLink size={14} aria-hidden="true" />
                Open on GitHub
              </button>
            )}
          </div>
        )}

        <div className="git-actions">
          <button
            type="button"
            className="btn btn--primary btn--small"
            disabled={locked || !hasRemote}
            title={hasRemote ? 'Push local commits to the remote' : 'Add a remote URL first'}
            onClick={() => void git.push()}
          >
            <CloudUpload size={14} aria-hidden="true" />
            Push
          </button>
          <button
            type="button"
            className="btn btn--small"
            disabled={locked || !hasRemote}
            title={hasRemote ? 'Pull the latest commits into this branch' : 'Add a remote URL first'}
            onClick={() => void git.pull()}
          >
            <CloudDownload size={14} aria-hidden="true" />
            Pull
          </button>
          <button
            type="button"
            className="btn btn--small"
            disabled={locked || !hasRemote}
            title={hasRemote ? 'Sync: pull, then push' : 'Add a remote URL first'}
            onClick={() => void git.sync()}
          >
            <RefreshCw size={14} aria-hidden="true" />
            Sync
          </button>
          <button
            type="button"
            className="btn btn--ghost btn--small"
            disabled={locked || !hasRemote}
            title={hasRemote ? 'Fetch the latest branches and ahead/behind counts' : 'Add a remote URL first'}
            onClick={() => void git.fetch()}
          >
            <CloudDownload size={14} aria-hidden="true" />
            Fetch
          </button>
        </div>
      </section>
    )
  }

  const renderConflicts = (): ReactElement | null => {
    if (!snapshot?.conflicted && conflictChanges.length === 0) return null
    const files = conflictChanges.map((change) => change.path)
    return (
      <section className="git-section" aria-label="Merge conflict" role="alert">
        <div className="git-section__head">
          <h3 className="git-section__title" style={{ color: '#8e2a21' }}>
            <CircleExclamationPoint size={14} aria-hidden="true" />
            Merge conflict
          </h3>
        </div>
        <p className="git-copy">
          Git stopped because the same lines changed in two places. Nothing was lost. Resolve the files in the editor,
          stage them, then commit; or abort the merge to go back to how things were before.
        </p>
        <ul className="git-changes" style={{ marginBottom: 9 }}>
          {files.map((path) => {
            const parts = splitPath(path)
            return (
              <li key={path} className="git-change">
                <button
                  type="button"
                  className="git-change__open"
                  onClick={() => (canOpenFiles ? onOpenFile(path) : undefined)}
                  title={canOpenFiles ? `Open ${path} in the editor` : path}
                >
                  <FileTypeIcon name={parts.name} size={14} />
                  <span className="git-change__text">
                    <span className="git-change__name">{parts.name}</span>
                    {parts.dir && <span className="git-change__dir">{parts.dir}</span>}
                  </span>
                </button>
                <span className="git-change__badge git-change__badge--conflicted" title="Unresolved conflict">
                  !
                </span>
              </li>
            )
          })}
        </ul>
        <div className="git-actions">
          <button
            type="button"
            className="btn btn--danger btn--small"
            disabled={locked}
            onClick={() => setConfirm('abort')}
          >
            Abort merge…
          </button>
        </div>
      </section>
    )
  }

  const renderChangeRow = (change: GitChange): ReactElement => {
    const parts = splitPath(change.path)
    const selected =
      git.selection?.type === 'change' &&
      git.selection.path === change.path &&
      git.selection.staged === change.staged
    return (
      <li key={`${change.staged ? 's' : 'w'}:${change.path}`} className={`git-change${selected ? ' git-change--selected' : ''}`}>
        <input
          type="checkbox"
          className="git-change__check"
          checked={change.staged}
          disabled={locked}
          aria-label={change.staged ? `Unstage ${change.path}` : `Stage ${change.path}`}
          title={change.staged ? 'Unstage this file' : 'Stage this file for the next commit'}
          onChange={() => void git.toggleStage(change)}
        />
        <button
          type="button"
          className="git-change__open"
          onClick={() => git.selectChange(change)}
          title={`Show the diff for ${change.path}`}
        >
          <FileTypeIcon name={parts.name} size={14} />
          <span className="git-change__text">
            <span className="git-change__name">{parts.name}</span>
            {parts.dir && <span className="git-change__dir">{parts.dir}</span>}
          </span>
        </button>
        <span
          className={`git-change__badge git-change__badge--${change.kind}`}
          title={`${KIND_WORDS[change.kind]}${change.staged ? ' (staged)' : ''}`}
        >
          {changeLetter(change)}
        </span>
      </li>
    )
  }

  const renderChanges = (): ReactElement => {
    return (
      <section className="git-section" aria-label="Changes">
        <div className="git-section__head">
          <h3 className="git-section__title">
            <FileDiff size={14} aria-hidden="true" />
            Changes
            {changes.length > 0 && <span className="git-section__count">{changes.length}</span>}
          </h3>
          <div className="git-section__tools">
            <button
              type="button"
              className="btn btn--ghost btn--small"
              disabled={locked || unstagedChanges.length === 0}
              title="Stage every change"
              onClick={() => void git.stageAll()}
            >
              Stage all
            </button>
            <button
              type="button"
              className="btn btn--ghost btn--small"
              disabled={locked || stagedChanges.length === 0}
              title="Unstage every staged change"
              onClick={() => void git.unstageAll()}
            >
              Unstage all
            </button>
          </div>
        </div>

        {changes.length === 0 ? (
          <p className="git-copy git-copy--last">No changes. The working tree is clean.</p>
        ) : (
          <>
            {stagedChanges.length > 0 && (
              <div className="git-changes__group">
                <p className="git-changes__label">Staged · {stagedChanges.length}</p>
                <ul className="git-changes">{stagedChanges.map(renderChangeRow)}</ul>
              </div>
            )}
            {unstagedChanges.length > 0 && (
              <div className="git-changes__group">
                <p className="git-changes__label">Changes · {unstagedChanges.length}</p>
                <ul className="git-changes">{unstagedChanges.map(renderChangeRow)}</ul>
              </div>
            )}
          </>
        )}
        <p className="git-hint" style={{ marginTop: 8 }}>
          Tick a file to stage it. Click a file to see its diff.
        </p>
      </section>
    )
  }

  const renderCommitBox = (): ReactElement => {
    const hasStaged = stagedChanges.length > 0
    const messageReady = git.commitMessage.trim().length > 0
    return (
      <section className="git-section" aria-label="Commit">
        <div className="git-section__head">
          <h3 className="git-section__title">
            <GitCommitHorizontal size={14} aria-hidden="true" />
            Commit
          </h3>
          {repo?.unborn && <span className="git-branch__tag">First commit</span>}
        </div>
        <textarea
          className="git-input"
          value={git.commitMessage}
          placeholder="Describe your changes (required)"
          rows={3}
          maxLength={72 * 60}
          disabled={locked}
          aria-label="Commit message"
          onChange={(event) => git.setCommitMessage(event.target.value)}
          onKeyDown={(event) => {
            if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
              event.preventDefault()
              if (!locked && messageReady && hasStaged) void git.commit()
            }
          }}
        />
        <div className="git-actions" style={{ marginTop: 7 }}>
          <button
            type="button"
            className="btn btn--primary btn--small"
            disabled={locked || !messageReady || !hasStaged}
            title={
              !messageReady
                ? 'Write a commit message first'
                : !hasStaged
                  ? 'Stage at least one file first'
                  : 'Commit the staged files'
            }
            onClick={() => void git.commit()}
          >
            <GitCommitHorizontal size={14} aria-hidden="true" />
            Commit
          </button>
          <button
            type="button"
            className="btn btn--small"
            disabled={locked || !messageReady || !hasStaged}
            title={
              !messageReady
                ? 'Write a commit message first'
                : !hasStaged
                  ? 'Stage at least one file first'
                  : 'Commit the staged files, then push'
            }
            onClick={() => void git.commitAndPush()}
          >
            <CloudUpload size={14} aria-hidden="true" />
            Commit &amp; push
          </button>
        </div>
        <p className="git-commit__hint">
          {hasStaged
            ? `${stagedChanges.length} staged file${stagedChanges.length === 1 ? '' : 's'} ready to commit. Ctrl+Enter commits.`
            : 'Stage at least one file to commit.'}
        </p>
      </section>
    )
  }

  const renderBranches = (): ReactElement => {
    const aheadBehind = (branch: GitBranchInfo): string | null => {
      if (branch.ahead === 0 && branch.behind === 0) return null
      return `↑${branch.ahead} ↓${branch.behind}`
    }
    return (
      <section className="git-section" aria-label="Branches">
        <div className="git-section__head">
          <h3 className="git-section__title">
            <GitBranch size={14} aria-hidden="true" />
            Branches
          </h3>
          <div className="git-section__tools">
            <button
              type="button"
              className="btn btn--ghost btn--small"
              disabled={locked || !hasRemote || !repo?.branch}
              title="Pull the latest commits into the current branch"
              onClick={() => void git.pull()}
            >
              Pull latest
            </button>
            <button
              type="button"
              className="btn btn--ghost btn--small"
              disabled={locked}
              onClick={() => setBranchFormOpen((open) => !open)}
              aria-expanded={branchFormOpen}
            >
              <GitBranchPlus size={14} aria-hidden="true" />
              New
            </button>
          </div>
        </div>

        {branchFormOpen && (
          <form className="git-form" style={{ marginTop: 0, marginBottom: 9 }} onSubmit={(event) => void submitBranch(event)}>
            <div className="git-form__row">
              <input
                className="git-input"
                type="text"
                value={branchName}
                placeholder="new-branch-name"
                autoComplete="off"
                spellCheck={false}
                disabled={locked}
                aria-label="New branch name"
                onChange={(event) => setBranchName(event.target.value)}
              />
              <button
                type="submit"
                className="btn btn--primary btn--small"
                disabled={locked || branchName.trim().length === 0}
              >
                Create
              </button>
            </div>
            <p className="git-hint">The new branch starts from the current branch and switches to it.</p>
          </form>
        )}

        {localBranches.length === 0 && remoteBranches.length === 0 && (
          <p className="git-copy git-copy--last">No branches yet. Commit once to create the first branch.</p>
        )}

        {localBranches.length > 0 && (
          <div className="git-changes__group">
            <p className="git-changes__label">Local · {localBranches.length}</p>
            <ul className="git-branch-list">
              {localBranches.map((branch) => {
                const meta = aheadBehind(branch)
                return (
                  <li key={branch.fullName} className={`git-branch${branch.current ? ' git-branch--current' : ''}`}>
                    <button
                      type="button"
                      className="git-branch__main"
                      disabled={locked || branch.current}
                      title={branch.current ? 'Current branch' : `Switch to ${branch.name}`}
                      onClick={() => {
                        if (!branch.current) void git.switchBranch(branch.name)
                      }}
                    >
                      {branch.current ? (
                        <Check size={14} aria-hidden="true" />
                      ) : (
                        <GitBranch size={14} aria-hidden="true" />
                      )}
                      <span className="git-branch__name">{branch.name}</span>
                    </button>
                    {meta && <span className="git-branch__meta">{meta}</span>}
                    {branch.gone && <span className="git-branch__tag">upstream gone</span>}
                    {branch.current && <span className="git-branch__tag git-branch__tag--current">current</span>}
                  </li>
                )
              })}
            </ul>
          </div>
        )}

        {remoteBranches.length > 0 && (
          <div className="git-changes__group">
            <p className="git-changes__label">Remote · {remoteBranches.length}</p>
            <ul className="git-branch-list">
              {remoteBranches.map((branch) => {
                const shortName = remoteShortName(branch)
                const meta = aheadBehind(branch)
                return (
                  <li key={branch.fullName} className="git-branch">
                    <span className="git-branch__main" style={{ cursor: 'default' }}>
                      <CloudDownload size={14} aria-hidden="true" />
                      <span className="git-branch__name" title={branch.name}>
                        {branch.name}
                      </span>
                    </span>
                    {meta && <span className="git-branch__meta">{meta}</span>}
                    <button
                      type="button"
                      className="git-branch__switch"
                      disabled={locked}
                      title={
                        localNames.has(shortName)
                          ? `Switch to the local branch ${shortName}`
                          : `Create the local branch ${shortName} and switch to it`
                      }
                      onClick={() => void git.switchBranch(shortName)}
                    >
                      {localNames.has(shortName) ? 'Switch' : 'Checkout'}
                    </button>
                  </li>
                )
              })}
            </ul>
          </div>
        )}
      </section>
    )
  }

  const renderHistory = (): ReactElement | null => {
    const history = git.history
    if (history.length === 0) return null
    return (
      <section className="git-section" aria-label="Commit history">
        <div className="git-section__head">
          <h3 className="git-section__title">
            <GitCommitHorizontal size={14} aria-hidden="true" />
            History
          </h3>
        </div>
        <ul className="git-history">
          {history.map((commit) => {
            const selected = git.selection?.type === 'commit' && git.selection.hash === commit.hash
            return (
              <li key={commit.hash}>
                <button
                  type="button"
                  className={`git-commit-row${selected ? ' git-commit-row--selected' : ''}`}
                  onClick={() => git.selectCommit(commit)}
                  title={`${commit.shortHash} · ${commit.subject}`}
                >
                  <span className="git-commit-row__subject">{commit.subject}</span>
                  <span className="git-commit-row__meta">
                    <span>{commit.author}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatWhen(commit.date)}</span>
                    <span aria-hidden="true">·</span>
                    <span className="git-commit-row__hash">{commit.shortHash}</span>
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
        {!git.historyExpanded && history.length >= LOAD_MORE_THRESHOLD && (
          <div className="git-actions" style={{ marginTop: 6 }}>
            <button
              type="button"
              className="btn btn--ghost btn--small"
              disabled={locked}
              onClick={() => void git.loadMoreHistory()}
            >
              Load more
            </button>
          </div>
        )}
      </section>
    )
  }

  /* ---------------------------------------------------------------------- */
  /* Right-hand detail pane                                                 */
  /* ---------------------------------------------------------------------- */

  const renderDetail = (): ReactElement => {
    const selectedCommit: GitCommit | null = git.selectedCommit
    if (selectedCommit) {
      return (
        <>
          <header className="git-detail__head">
            <div className="git-detail__heading">
              <p className="git-detail__eyebrow">
                <GitCommitHorizontal size={13} aria-hidden="true" />
                Commit
              </p>
              <h2 className="git-detail__title" title={selectedCommit.subject}>
                {selectedCommit.subject}
              </h2>
              <p className="git-detail__sub">
                {selectedCommit.shortHash} · {selectedCommit.author} · {formatWhen(selectedCommit.date)}
              </p>
            </div>
          </header>
          <div className="git-detail__body">
            <ul className="git-commit-detail__meta">
              <li>
                <strong>Author:</strong> {selectedCommit.author} &lt;{selectedCommit.email}&gt;
              </li>
              <li>
                <strong>Date:</strong> {new Date(selectedCommit.date).toLocaleString()}
              </li>
              <li>
                <strong>Commit:</strong> {selectedCommit.hash}
              </li>
              {selectedCommit.parents.length > 1 && (
                <li>
                  <strong>Merge commit:</strong> {selectedCommit.parents.length} parents
                </li>
              )}
            </ul>
            <p className="git-commit-detail__message">{selectedCommit.subject}</p>
            <p className="git-commit-detail__label">
              Files changed · {selectedCommit.files.length}
            </p>
            {selectedCommit.files.length === 0 ? (
              <p className="git-detail__state">Git reported no file changes for this commit.</p>
            ) : (
              <ul className="git-files">
                {selectedCommit.files.map((file) => (
                  <li key={`${file.status}:${file.path}`} className="git-files__row">
                    <span
                      className={`git-files__status git-files__status--${file.status}`}
                      title={file.status}
                    >
                      {file.status}
                    </span>
                    <span className="git-files__path">
                      {file.originalPath && (
                        <>
                          <span className="git-files__old">{file.originalPath}</span>
                          {' → '}
                        </>
                      )}
                      {file.path}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )
    }

    const changeSelection = git.selection?.type === 'change' ? git.selection : null
    if (changeSelection) {
      const parts = splitPath(changeSelection.path)
      const change = changes.find(
        (item) => item.path === changeSelection.path && item.staged === changeSelection.staged
      )
      return (
        <>
          <header className="git-detail__head">
            <div className="git-detail__heading">
              <p className="git-detail__eyebrow">
                <FileDiff size={13} aria-hidden="true" />
                {changeSelection.staged ? 'Staged change' : 'Working tree change'}
              </p>
              <h2 className="git-detail__title" title={changeSelection.path}>
                {parts.name}
              </h2>
              <p className="git-detail__sub">{changeSelection.path}</p>
            </div>
            <div className="git-actions" style={{ flexWrap: 'nowrap' }}>
              {change && (
                <span className={`git-detail__chip${change.staged ? ' git-detail__chip--staged' : ''}`}>
                  {KIND_WORDS[change.kind]}
                </span>
              )}
              {canOpenFiles && (
                <button
                  type="button"
                  className="btn btn--ghost btn--small"
                  onClick={() => onOpenFile(changeSelection.path)}
                >
                  Open in editor
                </button>
              )}
            </div>
          </header>
          <div className="git-detail__body">
            <DiffView preview={git.diff} loading={git.diffLoading} error={git.diffError} />
          </div>
        </>
      )
    }

    return (
      <>
        <header className="git-detail__head">
          <div className="git-detail__heading">
            <p className="git-detail__eyebrow">
              <GitBranch size={13} aria-hidden="true" />
              Source control
            </p>
            <h2 className="git-detail__title">Diff and commit details</h2>
          </div>
        </header>
        <div className="git-detail__body">
          <div className="git-detail__empty">
            <FileDiff size={26} aria-hidden="true" />
            <h3 className="git-detail__empty-title">Pick a change or a commit</h3>
            <p>
              Click a changed file on the left to preview its real git diff here. Click a commit in the history to see
              the author, time, message, and files it changed.
            </p>
          </div>
        </div>
      </>
    )
  }

  /* ---------------------------------------------------------------------- */
  /* Layout                                                                 */
  /* ---------------------------------------------------------------------- */

  const notice: GitNotice | null = git.notice

  return (
    <>
      <aside className="sidebar sidebar--git" aria-label="GitHub Source Control & Sync">
        <div className="git-head">
          <h2 className="git-head__title">GitHub Source Control &amp; Sync</h2>
          <button
            type="button"
            className="icon-button icon-button--small"
            title="Refresh GitHub and repository status"
            aria-label="Refresh GitHub and repository status"
            disabled={locked}
            onClick={() => void git.refresh()}
          >
            <RefreshCw size={14} aria-hidden="true" className={busy === 'refresh' || git.snapshotLoading ? 'git-spin' : ''} />
          </button>
        </div>

        {busy && (
          <p className="git-busy" role="status">
            {BUSY_LABELS[busy]}
          </p>
        )}

        {busy === 'clone' && (
          <div className="git-section" role="status" aria-label="Clone progress">
            <div className="git-section__head">
              <h3 className="git-section__title">Cloning</h3>
              <span className="git-section__count">{git.cloneProgress?.percent ?? 0}%</span>
            </div>
            <p className="git-copy git-copy--last">
              {git.cloneProgress?.phase ?? 'Starting git clone…'}
            </p>
          </div>
        )}

        {notice && (
          <div className={`git-notice git-notice--${notice.kind}`} role={notice.kind === 'ok' ? 'status' : 'alert'}>
            <div className="git-notice__head">
              {notice.kind === 'ok' ? (
                <CircleCheck size={15} aria-hidden="true" />
              ) : (
                <CircleExclamationPoint size={15} aria-hidden="true" />
              )}
              <p className="git-notice__title">{notice.title}</p>
              <button
                type="button"
                className="git-notice__close"
                aria-label="Dismiss message"
                onClick={git.clearNotice}
              >
                <X size={13} aria-hidden="true" />
              </button>
            </div>
            <p className="git-notice__text">{notice.message}</p>
            {notice.files.length > 0 && (
              <ul className="git-notice__files">
                {notice.files.map((path) => (
                  <li key={path}>
                    <button
                      type="button"
                      className="git-notice__file"
                      title={canOpenFiles ? `Open ${path} in the editor` : path}
                      onClick={() => (canOpenFiles ? onOpenFile(path) : undefined)}
                    >
                      <FileDiff size={12} aria-hidden="true" />
                      {path}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {renderAccount()}

        {folderPath === null ? (
          <section className="git-section" aria-label="Repository">
            <div className="git-section__head">
              <h3 className="git-section__title">
                <FolderGit2 size={14} aria-hidden="true" />
                Repository
              </h3>
            </div>
            <p className="git-copy git-copy--last">
              Open a folder in Code mode first, then return here to check its repository, clone one, or initialize
              one.
            </p>
          </section>
        ) : git.snapshotLoading && snapshot === null ? (
          <section className="git-section" aria-label="Repository">
            <p className="git-copy git-copy--last" role="status">
              Reading the repository…
            </p>
          </section>
        ) : snapshot && !snapshot.gitAvailable ? (
          <section className="git-section" aria-label="Git is required">
            <div className="git-section__head">
              <h3 className="git-section__title" style={{ color: '#8e2a21' }}>
                <CircleExclamationPoint size={14} aria-hidden="true" />
                Git is not installed
              </h3>
            </div>
            <p className="git-copy">
              Cometflow uses the git program on your computer. Git was not found, so nothing here can be read or
              changed yet. Install Git, then refresh.
            </p>
            <div className="git-actions">
              <button
                type="button"
                className="btn btn--primary btn--small"
                onClick={() => openExternal(snapshot.gitDownloadUrl)}
              >
                <ExternalLink size={14} aria-hidden="true" />
                Get Git
              </button>
              <button type="button" className="btn btn--small" disabled={locked} onClick={() => void git.refresh()}>
                <RefreshCw size={14} aria-hidden="true" />
                Check again
              </button>
            </div>
          </section>
        ) : repo === null ? (
          renderNoRepo()
        ) : (
          <>
            {renderRepoSummary()}
            {renderConflicts()}
            {renderChanges()}
            {renderCommitBox()}
            {renderBranches()}
            {renderHistory()}
          </>
        )}

        {snapshot?.gitVersion && repo && (
          <p className="git-hint" style={{ padding: '0 6px' }}>
            Using {snapshot.gitVersion}
          </p>
        )}
      </aside>

      <main className={`editor-main git-main${dark ? ' editor-shell--dark' : ''}`} aria-label="Source control details">
        {renderDetail()}
      </main>

      {git.pendingClone && (
        <CloneConfirm
          pending={git.pendingClone}
          onConfirm={() => void git.confirmClone()}
          onCancel={git.cancelClone}
        />
      )}

      {!git.pendingClone && confirm === 'signout' && (
        <ConfirmDialog
          title="Sign out of GitHub?"
          message="The saved GitHub sign-in is removed from this computer. Push and pull for private repositories will ask you to connect again."
          confirmLabel="Sign out"
          danger
          onConfirm={() => {
            setConfirm(null)
            void git.signOut()
          }}
          onCancel={() => setConfirm(null)}
        />
      )}

      {!git.pendingClone && confirm === 'abort' && (
        <ConfirmDialog
          title="Abort the merge?"
          message="Git goes back to the commit from before the merge started. The conflicting changes made during the merge are dropped, but your committed work is kept."
          confirmLabel="Abort merge"
          danger
          onConfirm={() => {
            setConfirm(null)
            void git.abortMerge()
          }}
          onCancel={() => setConfirm(null)}
        />
      )}
    </>
  )
}

function CloneConfirm({
  pending,
  onConfirm,
  onCancel
}: {
  pending: PendingClone
  onConfirm: () => void
  onCancel: () => void
}): ReactElement {
  const separator = pending.parent.includes('\\') ? '\\' : '/'
  const target = `${pending.parent.replace(/[\\/]+$/, '')}${separator}${pending.folderName}`
  return (
    <ConfirmDialog
      title="Clone this repository?"
      message={`Git will clone ${pending.url} into a new folder: ${target}`}
      confirmLabel="Clone"
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  )
}
