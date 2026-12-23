import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, readFile, realpath, rm, stat, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { GitCloneProgress } from '@shared/contracts'
import { AskpassHelper, askpassScript } from './askpass'
import { GitService } from './git-service'

const execFileAsync = promisify(execFile)
const ASKPASS_DIR = 'askpass'

let base: string
let repoDir: string
let service: GitService

async function rawGit(cwd: string, args: string[]): Promise<string> {
  const { stdout } = await execFileAsync('git', ['-c', 'core.quotepath=false', ...args], {
    cwd,
    env: {
      ...process.env,
      LC_ALL: 'C',
      GIT_TERMINAL_PROMPT: '0',
      GIT_ASKPASS: 'echo',
      SSH_ASKPASS: 'echo'
    }
  })
  return stdout
}

/** Creates a repository with a known identity and one initial commit. */
async function createRepoWithCommit(directory: string, fileName = 'README.md', text = '# hello\n'): Promise<void> {
  await mkdir(directory, { recursive: true })
  await rawGit(directory, ['init', '-b', 'main'])
  await rawGit(directory, ['config', 'user.name', 'Test User'])
  await rawGit(directory, ['config', 'user.email', 'test@example.com'])
  // Keep test worktree files LF on every platform so content assertions are exact.
  await rawGit(directory, ['config', 'core.autocrlf', 'false'])
  await writeFile(join(directory, fileName), text)
  await rawGit(directory, ['add', '-A'])
  await rawGit(directory, ['commit', '-m', 'Initial commit'])
}

beforeEach(async () => {
  base = await mkdtemp(join(tmpdir(), 'cometflow-git-'))
  repoDir = join(base, 'project')
  await mkdir(repoDir, { recursive: true })
  service = new GitService({ askpassDir: join(base, ASKPASS_DIR) })
})

afterEach(async () => {
  await rm(base, { recursive: true, force: true })
})

describe('git availability and repository detection', () => {
  it('reports a missing git instead of faking results', async () => {
    const missing = new GitService({
      gitPath: join(base, 'no-such-git-program'),
      askpassDir: join(base, ASKPASS_DIR)
    })
    const snapshot = await missing.snapshot(repoDir)
    expect(snapshot.gitAvailable).toBe(false)
    expect(snapshot.repo).toBeNull()
    expect(snapshot.changes).toEqual([])
    expect(snapshot.gitDownloadUrl).toBe('https://git-scm.com/downloads')

    await expect(missing.stage(repoDir, ['a.txt'])).rejects.toThrow(/Git is not installed/)
    await expect(missing.init(repoDir)).rejects.toThrow(/Git is not installed/)
    const clone = await missing.clone('https://github.com/acme/app', base)
    expect(clone.ok).toBe(false)
    expect(clone.message).toMatch(/Git is not installed/)
  })

  it('returns gitAvailable with no repository for a plain folder or no folder', async () => {
    const plain = await service.snapshot(repoDir)
    expect(plain.gitAvailable).toBe(true)
    expect(plain.gitVersion).toMatch(/^\d+\.\d+/)
    expect(plain.repo).toBeNull()

    const none = await service.snapshot(null)
    expect(none.gitAvailable).toBe(true)
    expect(none.repo).toBeNull()
    await expect(service.stage(null, ['a.txt'])).rejects.toThrow('Open a folder with a git repository first.')
  })

  it('detects a repository that is a parent of the open folder', async () => {
    await createRepoWithCommit(repoDir)
    const nested = join(repoDir, 'src', 'deep')
    await mkdir(nested, { recursive: true })
    const snapshot = await service.snapshot(nested)
    // Compare resolved real paths: Windows temp paths can use an 8.3 short name (RUNNER~1).
    expect(await realpath(snapshot.repo?.root ?? '')).toBe(await realpath(repoDir))
  })
})

describe('init and repository info', () => {
  it('initializes a repository on main and reports the unborn branch', async () => {
    const result = await service.init(repoDir)
    expect(result).toEqual({
      ok: true,
      message: 'Created a new git repository on branch main.',
      conflicts: [],
      failure: null
    })

    const snapshot = await service.snapshot(repoDir)
    expect(snapshot.repo).toMatchObject({
      name: 'project',
      branch: 'main',
      detached: false,
      unborn: true,
      headShort: null,
      upstream: null,
      ahead: 0,
      behind: 0,
      remoteName: null,
      remoteUrl: null,
      github: null
    })
    expect(snapshot.history).toEqual([])
    expect(snapshot.changes).toEqual([])
    expect(snapshot.conflicted).toBe(false)

    const again = await service.init(repoDir)
    expect(again.ok).toBe(false)
    expect(again.message).toMatch(/already a git repository/)
  })

  it('reads branch, remote, and GitHub reference from the repository', async () => {
    await createRepoWithCommit(repoDir)
    await rawGit(repoDir, ['remote', 'add', 'origin', 'git@github.com:X-Studios-ops/Cometflow-Code-IDE.git'])

    const snapshot = await service.snapshot(repoDir)
    expect(snapshot.repo).toMatchObject({
      branch: 'main',
      unborn: false,
      headShort: expect.stringMatching(/^[0-9a-f]{7}$/),
      remoteName: 'origin',
      remoteUrl: 'git@github.com:X-Studios-ops/Cometflow-Code-IDE.git',
      github: {
        owner: 'X-Studios-ops',
        repo: 'Cometflow-Code-IDE',
        webUrl: 'https://github.com/X-Studios-ops/Cometflow-Code-IDE'
      }
    })
  })
})

describe('changes, diffs, staging', () => {
  it('lists untracked files and previews their text as added lines', async () => {
    await service.init(repoDir)
    await writeFile(join(repoDir, 'notes.txt'), 'first line\nsecond line\n')

    const snapshot = await service.snapshot(repoDir)
    expect(snapshot.changes).toEqual([
      { path: 'notes.txt', originalPath: null, kind: 'untracked', staged: false, code: '??' }
    ])

    const preview = await service.diff(repoDir, 'notes.txt', false)
    expect(preview.binary).toBe(false)
    expect(preview.truncated).toBe(false)
    expect(preview.staged).toBe(false)
    expect(preview.diff).toContain('--- /dev/null')
    expect(preview.diff).toContain('@@ -0,0 +1,2 @@')
    expect(preview.diff).toContain('+first line')
    expect(preview.diff).toContain('+second line')
  })

  it('marks a binary untracked file as binary instead of showing text', async () => {
    await service.init(repoDir)
    await writeFile(join(repoDir, 'logo.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0x01, 0x02]))

    const preview = await service.diff(repoDir, 'logo.png', false)
    expect(preview.binary).toBe(true)
    expect(preview.diff).toBe('')
  })

  it('refuses to preview an untracked symlink that points outside the repository', async () => {
    await service.init(repoDir)
    await writeFile(join(base, 'secret.txt'), 'TOP SECRET')
    try {
      await symlink(join(base, 'secret.txt'), join(repoDir, 'leak.txt'))
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code
      if (process.platform !== 'linux' && (code === 'EPERM' || code === 'EACCES' || code === 'ENOSYS')) return
      throw error
    }

    await expect(service.diff(repoDir, 'leak.txt', false)).rejects.toThrow(/outside/i)
    const versions = await service.conflictVersions(repoDir, 'leak.txt')
    expect(versions.result).toBe('')
    await expect(service.resolveConflict(repoDir, 'leak.txt', 'overwritten')).rejects.toThrow(/outside/i)
    expect(await readFile(join(base, 'secret.txt'), 'utf8')).toBe('TOP SECRET')
  })

  it('allows an untracked symlink that stays inside the repository', async () => {
    await service.init(repoDir)
    await writeFile(join(repoDir, 'inside.txt'), 'inside text\n')
    try {
      await symlink(join(repoDir, 'inside.txt'), join(repoDir, 'alias.txt'))
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code
      if (process.platform !== 'linux' && (code === 'EPERM' || code === 'EACCES' || code === 'ENOSYS')) return
      throw error
    }

    const preview = await service.diff(repoDir, 'alias.txt', false)
    expect(preview.binary).toBe(false)
    expect(preview.diff).toContain('+inside text')
  })

  it('stages and unstages single files and all files', async () => {
    await service.init(repoDir)
    await writeFile(join(repoDir, 'a.txt'), 'alpha\n')
    await writeFile(join(repoDir, 'b.txt'), 'beta\n')

    let snapshot = await service.stage(repoDir, ['a.txt'])
    expect(snapshot.changes).toEqual([
      { path: 'a.txt', originalPath: null, kind: 'added', staged: true, code: 'A' },
      { path: 'b.txt', originalPath: null, kind: 'untracked', staged: false, code: '??' }
    ])

    snapshot = await service.stageAll(repoDir)
    expect(snapshot.changes.filter((change) => change.staged).map((change) => change.path)).toEqual([
      'a.txt',
      'b.txt'
    ])

    snapshot = await service.unstage(repoDir, ['a.txt'])
    expect(snapshot.changes.some((change) => change.path === 'a.txt' && !change.staged)).toBe(true)
    expect(snapshot.changes.some((change) => change.path === 'b.txt' && change.staged)).toBe(true)

    snapshot = await service.unstageAll(repoDir)
    expect(snapshot.changes.every((change) => !change.staged)).toBe(true)
  })

  it('shows modified, deleted, and staged versions of a tracked file with real diffs', async () => {
    await createRepoWithCommit(repoDir, 'app.txt', 'one\ntwo\n')

    await writeFile(join(repoDir, 'app.txt'), 'one\nchanged\n')
    let preview = await service.diff(repoDir, 'app.txt', false)
    expect(preview.diff).toContain('-two')
    expect(preview.diff).toContain('+changed')

    const staged = await service.stage(repoDir, ['app.txt'])
    expect(staged.changes).toEqual([
      { path: 'app.txt', originalPath: null, kind: 'modified', staged: true, code: 'M' }
    ])
    preview = await service.diff(repoDir, 'app.txt', true)
    expect(preview.staged).toBe(true)
    expect(preview.diff).toContain('+changed')

    await rm(join(repoDir, 'app.txt'))
    const deleted = await service.snapshot(repoDir)
    expect(deleted.changes).toContainEqual({
      path: 'app.txt',
      originalPath: null,
      kind: 'deleted',
      staged: false,
      code: 'D'
    })
    preview = await service.diff(repoDir, 'app.txt', false)
    expect(preview.diff).toContain('-changed')
  })

  it('rejects unsafe paths and empty stage lists', async () => {
    await createRepoWithCommit(repoDir)
    await expect(service.stage(repoDir, ['../outside.txt'])).rejects.toThrow('The file path is not valid.')
    await expect(service.stage(repoDir, ['/etc/passwd'])).rejects.toThrow('The file path is not valid.')
    await expect(service.stage(repoDir, ['C:\\Windows\\win.ini'])).rejects.toThrow('The file path is not valid.')
    await expect(service.stage(repoDir, [])).rejects.toThrow('Choose at least one file.')
    await expect(service.diff(repoDir, '../secret', false)).rejects.toThrow('The file path is not valid.')
  })
})

describe('commit and history', () => {
  it('refuses empty messages and commits with nothing staged', async () => {
    await createRepoWithCommit(repoDir)
    const empty = await service.commit(repoDir, '   ')
    expect(empty).toMatchObject({ ok: false, message: 'Write a commit message first.' })

    const nothing = await service.commit(repoDir, 'Try to commit')
    expect(nothing.ok).toBe(false)
    expect(nothing.failure).toBe('nothing-to-commit')
    expect(nothing.message).toMatch(/Stage at least one file/)
  })

  it('commits staged files and lists the commit with its files', async () => {
    await createRepoWithCommit(repoDir, 'README.md', '# hello\n')
    await writeFile(join(repoDir, 'src.ts'), 'export const value = 1\n')
    await writeFile(join(repoDir, 'README.md'), '# hello\nmore\n')
    await service.stageAll(repoDir)

    const result = await service.commit(repoDir, 'Add source file')
    expect(result.ok).toBe(true)
    expect(result.message).toMatch(/^Committed [0-9a-f]+: Add source file$/)
    expect(result.conflicts).toEqual([])
    expect(result.failure).toBeNull()

    const snapshot = await service.snapshot(repoDir)
    expect(snapshot.changes).toEqual([])
    expect(snapshot.repo?.unborn).toBe(false)
    expect(snapshot.history).toHaveLength(2)
    const [latest] = snapshot.history
    expect(latest?.subject).toBe('Add source file')
    expect(latest?.author).toBe('Test User')
    expect(latest?.email).toBe('test@example.com')
    expect(latest?.files.map((file) => `${file.status}:${file.path}`).sort()).toEqual([
      'A:src.ts',
      'M:README.md'
    ])
    expect(latest?.parents).toHaveLength(1)
  })

  it('returns more history when asked with a limit', async () => {
    await createRepoWithCommit(repoDir)
    for (const name of ['one.txt', 'two.txt', 'three.txt']) {
      await writeFile(join(repoDir, name), `${name}\n`)
      await service.stageAll(repoDir)
      const result = await service.commit(repoDir, `Add ${name}`)
      expect(result.ok).toBe(true)
    }

    const limited = await service.history(repoDir, 2)
    expect(limited).toHaveLength(2)
    expect(limited[0]?.subject).toBe('Add three.txt')
    expect(limited[1]?.subject).toBe('Add two.txt')

    const all = await service.history(repoDir, 500)
    expect(all).toHaveLength(4)
    expect(await service.history(repoDir, 'many')).toHaveLength(4)
  })
})

describe('branches', () => {
  it('creates, validates, and switches branches and reports history per branch', async () => {
    await createRepoWithCommit(repoDir)

    const created = await service.createBranch(repoDir, 'feature/source-control')
    expect(created).toMatchObject({ ok: true, message: 'Created and switched to branch feature/source-control.' })

    await writeFile(join(repoDir, 'panel.ts'), 'export const panel = true\n')
    await service.stageAll(repoDir)
    await service.commit(repoDir, 'Add panel on the feature branch')

    let snapshot = await service.snapshot(repoDir)
    expect(snapshot.repo?.branch).toBe('feature/source-control')
    expect(snapshot.branches.map((branch) => `${branch.current ? '*' : ' '}${branch.name}`)).toEqual([
      '*feature/source-control',
      ' main'
    ])
    expect(snapshot.history[0]?.subject).toBe('Add panel on the feature branch')

    const duplicate = await service.createBranch(repoDir, 'feature/source-control')
    expect(duplicate.ok).toBe(false)
    expect(duplicate.message).toMatch(/already exists/)

    const invalid = await service.createBranch(repoDir, 'bad name')
    expect(invalid.ok).toBe(false)
    expect(invalid.message).toMatch(/spaces/)

    const missing = await service.switchBranch(repoDir, 'does-not-exist')
    expect(missing.ok).toBe(false)
    expect(missing.message).toMatch(/was not found/)

    const switched = await service.switchBranch(repoDir, 'main')
    expect(switched).toMatchObject({ ok: true, message: 'Switched to branch main.' })
    snapshot = await service.snapshot(repoDir)
    expect(snapshot.repo?.branch).toBe('main')
    expect(snapshot.history).toHaveLength(1)
    expect(snapshot.history[0]?.subject).toBe('Initial commit')
  })

  it('refuses to switch away when local changes would be lost', async () => {
    await createRepoWithCommit(repoDir, 'shared.txt', 'main version\n')
    await service.createBranch(repoDir, 'other')
    await writeFile(join(repoDir, 'shared.txt'), 'other version\n')
    await service.stageAll(repoDir)
    await service.commit(repoDir, 'Change on other')

    await service.switchBranch(repoDir, 'main')
    await writeFile(join(repoDir, 'shared.txt'), 'uncommitted main edit\n')

    const result = await service.switchBranch(repoDir, 'other')
    expect(result.ok).toBe(false)
    expect(result.failure).toBe('dirty-worktree')
    expect(result.message).toMatch(/Commit them first/)
    expect((await service.snapshot(repoDir)).repo?.branch).toBe('main')
  })
})

describe('remote, push, pull, sync, and conflicts', () => {
  async function setupWithBareRemote(): Promise<{ bare: string; other: string }> {
    const bare = join(base, 'remote.git')
    await rawGit(base, ['init', '--bare', '--initial-branch=main', bare])
    await createRepoWithCommit(repoDir, 'file.txt', 'line one\nline two\n')
    await rawGit(repoDir, ['remote', 'add', 'origin', bare])
    const pushed = await service.push(repoDir)
    expect(pushed.ok).toBe(true)

    const other = join(base, 'other')
    await execFileAsync('git', ['clone', bare, other], { cwd: base })
    await rawGit(other, ['config', 'user.name', 'Other User'])
    await rawGit(other, ['config', 'user.email', 'other@example.com'])
    await rawGit(other, ['config', 'core.autocrlf', 'false'])
    return { bare, other }
  }

  it('validates and saves a GitHub remote URL', async () => {
    await createRepoWithCommit(repoDir)

    const bad = await service.setRemote(repoDir, 'https://example.com/acme/app.git')
    expect(bad.ok).toBe(false)
    expect(bad.message).toMatch(/GitHub repository URL/)
    expect((await service.snapshot(repoDir)).repo?.remoteUrl).toBeNull()

    const saved = await service.setRemote(repoDir, 'git@github.com:acme/app.git')
    expect(saved).toMatchObject({ ok: true, message: 'Remote origin is set to https://github.com/acme/app.git.' })

    const snapshot = await service.snapshot(repoDir)
    expect(snapshot.repo?.remoteUrl).toBe('https://github.com/acme/app.git')
    expect(snapshot.repo?.github?.webUrl).toBe('https://github.com/acme/app')
  })

  it('refuses push and pull with no remote or no upstream, and reports no-remote honestly', async () => {
    await createRepoWithCommit(repoDir)
    const push = await service.push(repoDir)
    expect(push.ok).toBe(false)
    expect(push.failure).toBe('no-remote')
    expect(push.message).toMatch(/No remote is set/)

    const pull = await service.pull(repoDir)
    expect(pull.ok).toBe(false)
    expect(pull.failure).toBe('no-upstream')
  })

  it('pushes a new branch with upstream, then reports ahead, behind, pull, and sync', async () => {
    const { bare, other } = await setupWithBareRemote()

    let snapshot = await service.snapshot(repoDir)
    expect(snapshot.repo).toMatchObject({
      branch: 'main',
      upstream: 'origin/main',
      ahead: 0,
      behind: 0
    })
    expect(snapshot.branches.find((branch) => branch.name === 'origin/main')?.remote).toBe(true)

    const again = await service.push(repoDir)
    expect(again.ok).toBe(true)
    expect(again.message).toBe('Already up to date with origin/main. Nothing to push.')

    // A local commit makes the branch one ahead.
    await writeFile(join(repoDir, 'local.txt'), 'local\n')
    await service.stageAll(repoDir)
    await service.commit(repoDir, 'Local commit')
    snapshot = await service.snapshot(repoDir)
    expect(snapshot.repo?.ahead).toBe(1)
    expect(snapshot.repo?.behind).toBe(0)

    // Another clone pushes a commit, so this branch becomes one behind.
    await writeFile(join(other, 'remote.txt'), 'remote\n')
    await rawGit(other, ['add', '-A'])
    await rawGit(other, ['commit', '-m', 'Remote commit'])
    await rawGit(other, ['push'])
    // Ahead/behind counts compare with the last known remote state, so fetch first.
    const fetched = await service.fetch(repoDir)
    expect(fetched).toMatchObject({ ok: true, message: 'Fetched the latest branches and commits from origin.' })
    snapshot = await service.snapshot(repoDir)
    expect(snapshot.repo?.ahead).toBe(1)
    expect(snapshot.repo?.behind).toBe(1)

    const pulled = await service.pull(repoDir)
    expect(pulled.ok).toBe(true)
    expect(pulled.message).toBe('Pulled the latest commits from origin/main.')
    expect(await readFile(join(repoDir, 'remote.txt'), 'utf8')).toBe('remote\n')
    snapshot = await service.snapshot(repoDir)
    // The merge commit plus the local commit are both ahead of origin/main now.
    expect(snapshot.repo?.ahead).toBe(2)
    expect(snapshot.repo?.behind).toBe(0)

    // Sync pulls a new remote commit and pushes the local one.
    await writeFile(join(other, 'remote2.txt'), 'remote again\n')
    await rawGit(other, ['add', '-A'])
    await rawGit(other, ['commit', '-m', 'Second remote commit'])
    await rawGit(other, ['push'])

    const synced = await service.sync(repoDir)
    expect(synced.ok).toBe(true)
    expect(synced.message).toBe('Pulled the latest commits from origin/main. Pushed to origin/main.')
    snapshot = await service.snapshot(repoDir)
    expect(snapshot.repo).toMatchObject({ ahead: 0, behind: 0 })
    expect((await rawGit(base, ['--git-dir', bare, 'show', 'main:local.txt'])).trim()).toBe('local')
    expect((await rawGit(base, ['--git-dir', bare, 'show', 'main:remote2.txt'])).trim()).toBe('remote again')
    expect(other).toBeTruthy()
  })

  it('stops a pull on a real merge conflict, lists the file, never claims success, and can abort', async () => {
    const { other } = await setupWithBareRemote()

    await writeFile(join(other, 'file.txt'), 'line one from other\nline two\n')
    await rawGit(other, ['add', '-A'])
    await rawGit(other, ['commit', '-m', 'Remote edit'])
    await rawGit(other, ['push'])

    await writeFile(join(repoDir, 'file.txt'), 'line one from local\nline two\n')
    await service.stageAll(repoDir)
    await service.commit(repoDir, 'Local edit')

    const pulled = await service.pull(repoDir)
    expect(pulled.ok).toBe(false)
    expect(pulled.failure).toBe('conflict')
    expect(pulled.conflicts).toEqual(['file.txt'])
    expect(pulled.message).toMatch(/merge conflict/i)

    let snapshot = await service.snapshot(repoDir)
    expect(snapshot.conflicted).toBe(true)
    expect(snapshot.changes).toContainEqual({
      path: 'file.txt',
      originalPath: null,
      kind: 'conflicted',
      staged: false,
      code: 'UU'
    })

    const secondPull = await service.pull(repoDir)
    expect(secondPull.ok).toBe(false)
    expect(secondPull.failure).toBe('conflict')
    expect(secondPull.conflicts).toEqual(['file.txt'])
    expect(secondPull.message).toMatch(/already in progress/)

    const push = await service.push(repoDir)
    expect(push.ok).toBe(false)
    expect(push.failure).toBe('rejected')
    expect(push.message).toMatch(/Pull from GitHub first/)

    const sync = await service.sync(repoDir)
    expect(sync.ok).toBe(false)
    expect(sync.failure).toBe('conflict')
    expect(sync.message).toMatch(/Sync stopped/)

    const aborted = await service.abortMerge(repoDir)
    expect(aborted).toMatchObject({ ok: true, message: 'Merge aborted. The branch is back at its last commit.' })
    snapshot = await service.snapshot(repoDir)
    expect(snapshot.conflicted).toBe(false)
    expect(await readFile(join(repoDir, 'file.txt'), 'utf8')).toBe('line one from local\nline two\n')
  })

  it('commits and pushes as one action, and says so honestly when only the push fails', async () => {
    await setupWithBareRemote()
    await writeFile(join(repoDir, 'one.txt'), 'one\n')
    await service.stageAll(repoDir)

    const combined = await service.commitAndPush(repoDir, 'Add one.txt')
    expect(combined.ok).toBe(true)
    expect(combined.message).toMatch(/^Committed [0-9a-f]+: Add one\.txt Pushed to origin\/main\.$/)
    expect((await service.snapshot(repoDir)).repo?.ahead).toBe(0)

    // Point origin at a missing local folder so the push fails after the commit.
    await rawGit(repoDir, ['remote', 'set-url', 'origin', join(base, 'missing-remote.git')])
    await writeFile(join(repoDir, 'two.txt'), 'two\n')
    await service.stageAll(repoDir)

    const partial = await service.commitAndPush(repoDir, 'Add two.txt')
    expect(partial.ok).toBe(false)
    expect(partial.message).toMatch(/^Committed [0-9a-f]+: Add two\.txt The push failed\./)
    const snapshot = await service.snapshot(repoDir)
    expect(snapshot.changes).toEqual([])
    expect(snapshot.repo?.ahead).toBe(1)
    expect(snapshot.history[0]?.subject).toBe('Add two.txt')
  })

  it('rejects option-like commit hashes, bad stash indexes, and unsafe compare refs', async () => {
    await createRepoWithCommit(repoDir)

    const badHash = await service.cherryPick(repoDir, '--help')
    expect(badHash.ok).toBe(false)
    expect(badHash.message).toBe('Choose a commit to cherry-pick.')
    const textHash = await service.cherryPick(repoDir, 'not-a-hash')
    expect(textHash.ok).toBe(false)

    const badPop = await service.stashPop(repoDir, -1)
    expect(badPop.ok).toBe(false)
    expect(badPop.message).toBe('The stash entry is not valid.')
    const badDrop = await service.stashDrop(repoDir, 1.5)
    expect(badDrop.ok).toBe(false)
    expect(badDrop.message).toBe('The stash entry is not valid.')

    await expect(service.branchCompare(repoDir, '--all', 'main')).rejects.toThrow(/dash/)
    await expect(service.branchCompare(repoDir, 'main', 'bad name')).rejects.toThrow(/spaces/)
    expect(await service.branchCompare(repoDir, 'main', 'main')).toEqual({
      ahead: 0,
      behind: 0,
      aheadCommits: [],
      behindCommits: []
    })
  })

  it('switches to a remote-only branch by creating a local tracking branch', async () => {
    const { other } = await setupWithBareRemote()
    await rawGit(other, ['checkout', '-b', 'remote-feature'])
    await writeFile(join(other, 'feature.txt'), 'feature\n')
    await rawGit(other, ['add', '-A'])
    await rawGit(other, ['commit', '-m', 'Feature work'])
    await rawGit(other, ['push', '-u', 'origin', 'remote-feature'])
    // Remote-tracking branches update on fetch; the app refreshes them on pull and sync.
    await rawGit(repoDir, ['fetch', 'origin'])

    const snapshot = await service.snapshot(repoDir)
    expect(snapshot.branches.some((branch) => branch.name === 'origin/remote-feature' && branch.remote)).toBe(true)

    const switched = await service.switchBranch(repoDir, 'origin/remote-feature')
    expect(switched).toMatchObject({ ok: true, message: 'Switched to branch remote-feature.' })
    const after = await service.snapshot(repoDir)
    expect(after.repo?.branch).toBe('remote-feature')
    expect(after.repo?.upstream).toBe('origin/remote-feature')
    expect(await readFile(join(repoDir, 'feature.txt'), 'utf8')).toBe('feature\n')
  })
})

describe('clone', () => {
  it('rejects invalid URLs and missing target folders', async () => {
    const bad = await service.clone('https://example.com/acme/app.git', base)
    expect(bad).toEqual({
      ok: false,
      path: null,
      message: 'Enter a GitHub repository URL, like https://github.com/owner/repo.'
    })

    const noParent = await service.clone('https://github.com/acme/app', join(base, 'missing'))
    expect(noParent.ok).toBe(false)
    expect(noParent.message).toMatch(/no longer exists/)
  })

  it('clones a real repository with progress, and refuses to clone over an existing folder', async () => {
    const bare = join(base, 'sample.git')
    await rawGit(base, ['init', '--bare', '--initial-branch=main', bare])
    const seed = join(base, 'seed')
    await createRepoWithCommit(seed, 'hello.txt', 'hello clone\n')
    await rawGit(seed, ['remote', 'add', 'origin', bare])
    await rawGit(seed, ['push', '-u', 'origin', 'main'])

    const target = join(base, 'clones')
    await mkdir(target)
    // Test seam: accept the local bare repository path as the clone URL.
    const localService = new GitService({
      askpassDir: join(base, ASKPASS_DIR),
      normalizeCloneUrl: (raw) => (raw.length > 0 ? raw : null)
    })

    const events: GitCloneProgress[] = []
    const result = await localService.clone(bare, target, (progress) => events.push(progress))
    expect(result.ok).toBe(true)
    expect(result.path).toBe(join(target, 'sample'))
    // A clone follows the machine's core.autocrlf setting, so allow CRLF endings here.
    expect((await readFile(join(target, 'sample', 'hello.txt'), 'utf8')).replace(/\r\n/g, '\n')).toBe(
      'hello clone\n'
    )
    expect(events.at(-1)).toEqual({ percent: 100, phase: 'Done' })

    const again = await localService.clone(bare, target)
    expect(again.ok).toBe(false)
    expect(again.message).toMatch(/already exists/)

    const snapshot = await localService.snapshot(join(target, 'sample'))
    expect(snapshot.repo?.branch).toBe('main')
    expect(snapshot.history[0]?.subject).toBe('Initial commit')
  })
})

describe('askpass helper', () => {
  it('builds a script per platform that reads the token from the environment', () => {
    const windows = askpassScript('win32')
    expect(windows).toContain('COMETFLOW_GIT_TOKEN')
    expect(windows).toContain('Username')
    expect(windows).toContain('x-access-token')

    const unix = askpassScript('linux')
    expect(unix.startsWith('#!/bin/sh')).toBe(true)
    expect(unix).toContain('$COMETFLOW_GIT_TOKEN')
    expect(unix).toContain('[Uu]sername')
  })

  it('writes the script and passes the token only through the environment', async () => {
    const helper = new AskpassHelper(join(base, 'askpass-linux'), 'linux')
    const env = await helper.env('super-secret-token')
    const script = await helper.path()

    expect(env.GIT_ASKPASS).toBe(script)
    expect(env.SSH_ASKPASS).toBe(script)
    expect(env.GIT_TERMINAL_PROMPT).toBe('0')
    expect(env.GIT_ASKPASS_REQUIRE).toBe('force')
    expect(env.COMETFLOW_GIT_TOKEN).toBe('super-secret-token')

    const content = await readFile(script, 'utf8')
    expect(content).not.toContain('super-secret-token')
  })

  // chmod modes are POSIX-only; Windows reports a fixed mode for every file.
  it.skipIf(process.platform === 'win32')('sets the askpass script mode to owner-only', async () => {
    const helper = new AskpassHelper(join(base, 'askpass-mode'), 'linux')
    const script = await helper.path()
    expect((await stat(script)).mode & 0o777).toBe(0o700)
  })
})
