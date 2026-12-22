import { describe, expect, it } from 'vitest'
import {
  classifyGitFailure,
  conflictingFilesFromOutput,
  isConflictOutput,
  normalizeCloneUrl,
  normalizeCommitHash,
  normalizeStashIndex,
  parseAheadBehind,
  parseBranchList,
  parseBranchTrack,
  parseCloneProgress,
  parseCommitLog,
  parseGitHubRemote,
  parsePorcelainStatus,
  parseRemotes,
  validateBranchName,
  validateCompareRef
} from './git'

describe('parsePorcelainStatus', () => {
  it('returns staged and unstaged entries with kinds and codes', () => {
    const output = [
      ' M src/app.ts',
      'MM both.txt',
      'A  staged.ts',
      ' D gone.txt',
      '?? new.txt',
      '!! ignored.log',
      'AD added-then-deleted.txt',
      ''
    ].join('\0')

    expect(parsePorcelainStatus(output)).toEqual([
      { path: 'src/app.ts', originalPath: null, kind: 'modified', staged: false, code: 'M' },
      { path: 'both.txt', originalPath: null, kind: 'modified', staged: true, code: 'M' },
      { path: 'both.txt', originalPath: null, kind: 'modified', staged: false, code: 'M' },
      { path: 'staged.ts', originalPath: null, kind: 'added', staged: true, code: 'A' },
      { path: 'gone.txt', originalPath: null, kind: 'deleted', staged: false, code: 'D' },
      { path: 'new.txt', originalPath: null, kind: 'untracked', staged: false, code: '??' },
      { path: 'added-then-deleted.txt', originalPath: null, kind: 'added', staged: true, code: 'A' },
      {
        path: 'added-then-deleted.txt',
        originalPath: null,
        kind: 'deleted',
        staged: false,
        code: 'D'
      }
    ])
  })

  it('reads the original path of a rename or copy', () => {
    const output = 'R  src/new-name.ts\0src/old-name.ts\0C  copy.ts\0source.ts\0'
    expect(parsePorcelainStatus(output)).toEqual([
      {
        path: 'src/new-name.ts',
        originalPath: 'src/old-name.ts',
        kind: 'renamed',
        staged: true,
        code: 'R'
      },
      { path: 'copy.ts', originalPath: 'source.ts', kind: 'copied', staged: true, code: 'C' }
    ])
  })

  it('marks every unmerged status code as a conflict', () => {
    const output = 'UU one.ts\0AA two.ts\0DD three.ts\0AU four.ts\0UD five.ts\0UA six.ts\0DU seven.ts\0'
    const changes = parsePorcelainStatus(output)
    expect(changes).toHaveLength(7)
    expect(changes.every((change) => change.kind === 'conflicted' && !change.staged)).toBe(true)
    expect(changes.map((change) => change.path)).toEqual([
      'one.ts',
      'two.ts',
      'three.ts',
      'four.ts',
      'five.ts',
      'six.ts',
      'seven.ts'
    ])
  })

  it('ignores empty output and malformed tokens', () => {
    expect(parsePorcelainStatus('')).toEqual([])
    expect(parsePorcelainStatus('\0\0x\0')).toEqual([])
  })
})

describe('parseAheadBehind', () => {
  it('reads ahead and behind counts', () => {
    expect(parseAheadBehind('2\t1\n')).toEqual({ ahead: 2, behind: 1 })
    expect(parseAheadBehind('0 0')).toEqual({ ahead: 0, behind: 0 })
  })

  it('returns null for unexpected output', () => {
    expect(parseAheadBehind('')).toBeNull()
    expect(parseAheadBehind('fatal: no upstream')).toBeNull()
  })
})

describe('parseRemotes', () => {
  it('returns the fetch URL of each remote once, in order', () => {
    const output = [
      'origin\thttps://github.com/acme/app.git (fetch)',
      'origin\thttps://github.com/acme/app.git (push)',
      'upstream\tgit@github.com:other/app.git (fetch)',
      'upstream\tgit@github.com:other/app.git (push)',
      ''
    ].join('\n')

    expect(parseRemotes(output)).toEqual([
      { name: 'origin', url: 'https://github.com/acme/app.git' },
      { name: 'upstream', url: 'git@github.com:other/app.git' }
    ])
  })

  it('returns an empty list when there are no remotes', () => {
    expect(parseRemotes('')).toEqual([])
  })
})

describe('parseGitHubRemote', () => {
  it('reads HTTPS and SSH GitHub URLs', () => {
    const expected = { owner: 'X-Studios-ops', repo: 'Cometflow-Code-IDE', webUrl: 'https://github.com/X-Studios-ops/Cometflow-Code-IDE' }
    expect(parseGitHubRemote('https://github.com/X-Studios-ops/Cometflow-Code-IDE.git')).toEqual(expected)
    expect(parseGitHubRemote('https://github.com/X-Studios-ops/Cometflow-Code-IDE/')).toEqual(expected)
    expect(parseGitHubRemote('https://token@github.com/X-Studios-ops/Cometflow-Code-IDE.git')).toEqual(expected)
    expect(parseGitHubRemote('git@github.com:X-Studios-ops/Cometflow-Code-IDE.git')).toEqual(expected)
    expect(parseGitHubRemote('ssh://git@github.com/X-Studios-ops/Cometflow-Code-IDE.git')).toEqual(expected)
  })

  it('rejects other hosts and malformed URLs', () => {
    expect(parseGitHubRemote('https://gitlab.com/acme/app.git')).toBeNull()
    expect(parseGitHubRemote('git@gitlab.com:acme/app.git')).toBeNull()
    expect(parseGitHubRemote('https://github.com/acme')).toBeNull()
    expect(parseGitHubRemote('https://github.com/acme/app/tree/main')).toBeNull()
    expect(parseGitHubRemote('/tmp/local-remote.git')).toBeNull()
    expect(parseGitHubRemote('')).toBeNull()
    expect(parseGitHubRemote('C:\\repos\\app')).toBeNull()
  })
})

describe('normalizeCloneUrl', () => {
  it('turns HTTPS and SSH GitHub URLs into the canonical HTTPS clone URL', () => {
    expect(normalizeCloneUrl('https://github.com/acme/app')).toBe('https://github.com/acme/app.git')
    expect(normalizeCloneUrl('https://github.com/acme/app/')).toBe('https://github.com/acme/app.git')
    expect(normalizeCloneUrl('git@github.com:acme/app.git')).toBe('https://github.com/acme/app.git')
    expect(normalizeCloneUrl('ssh://git@github.com/acme/app')).toBe('https://github.com/acme/app.git')
  })

  it('rejects anything that is not a GitHub repository URL', () => {
    expect(normalizeCloneUrl('https://example.com/acme/app.git')).toBeNull()
    expect(normalizeCloneUrl('not a url')).toBeNull()
    expect(normalizeCloneUrl('')).toBeNull()
  })
})

describe('validateBranchName', () => {
  it('accepts normal branch names', () => {
    expect(validateBranchName('feature/github-panel')).toBeNull()
    expect(validateBranchName('release-0.2.0')).toBeNull()
    expect(validateBranchName('  fix_bug  ')).toBeNull()
  })

  it('rejects names git cannot use', () => {
    const bad = [
      '',
      '   ',
      '-start',
      'two words',
      'a..b',
      'a~1',
      'a^2',
      'a:b',
      'a?b',
      'a*b',
      'a[0]',
      'a\\b',
      'a@{1}',
      'a//b',
      '/leading',
      'trailing/',
      '.hidden',
      'a/.hidden',
      'dir/',
      'name.lock',
      'dir.lock/name',
      '@',
      'HEAD',
      'x'.repeat(201)
    ]
    for (const name of bad) {
      expect(validateBranchName(name), name).not.toBeNull()
    }
    expect(validateBranchName(42)).not.toBeNull()
  })
})

describe('command argument helpers', () => {
  it('accepts short and full commit hashes only', () => {
    expect(normalizeCommitHash(' 1a2B3c4 ')).toBe('1a2b3c4')
    expect(normalizeCommitHash('a'.repeat(40))).toBe('a'.repeat(40))
    expect(normalizeCommitHash('--help')).toBeNull()
    expect(normalizeCommitHash('1a2')).toBeNull()
    expect(normalizeCommitHash('main')).toBeNull()
    expect(normalizeCommitHash('a'.repeat(41))).toBeNull()
    expect(normalizeCommitHash(42)).toBeNull()
  })

  it('accepts stash indexes from 0 to 999 only', () => {
    expect(normalizeStashIndex(undefined)).toBe(0)
    expect(normalizeStashIndex(0)).toBe(0)
    expect(normalizeStashIndex(12)).toBe(12)
    expect(normalizeStashIndex(-1)).toBeNull()
    expect(normalizeStashIndex(1.5)).toBeNull()
    expect(normalizeStashIndex('1')).toBeNull()
    expect(normalizeStashIndex(1000)).toBeNull()
  })

  it('rejects option-like compare refs and accepts branch names', () => {
    expect(validateCompareRef('main')).toBeNull()
    expect(validateCompareRef('origin/feature/x')).toBeNull()
    expect(validateCompareRef('--all')).not.toBeNull()
    expect(validateCompareRef('-x')).not.toBeNull()
    expect(validateCompareRef('')).not.toBeNull()
  })
})

describe('parseBranchList', () => {
  it('separates local and remote branches, skips origin/HEAD, and reads tracking data', () => {
    const output = [
      'refs/heads/feature\t1111111\t\t\t\tAdd the GitHub panel',
      'refs/heads/main\t2222222\torigin/main\t[ahead 2, behind 1]\t*\tInitial commit',
      'refs/remotes/origin/HEAD\t2222222\t\t\t\tInitial commit',
      'refs/remotes/origin/main\t2222222\t\t\t\tInitial commit',
      'refs/tags/v0.1.0\t3333333\t\t\t\tRelease',
      ''
    ].join('\n')

    expect(parseBranchList(output)).toEqual([
      {
        name: 'feature',
        fullName: 'refs/heads/feature',
        remote: false,
        current: false,
        upstream: null,
        ahead: 0,
        behind: 0,
        gone: false,
        commit: '1111111',
        subject: 'Add the GitHub panel'
      },
      {
        name: 'main',
        fullName: 'refs/heads/main',
        remote: false,
        current: true,
        upstream: 'origin/main',
        ahead: 2,
        behind: 1,
        gone: false,
        commit: '2222222',
        subject: 'Initial commit'
      },
      {
        name: 'origin/main',
        fullName: 'refs/remotes/origin/main',
        remote: true,
        current: false,
        upstream: null,
        ahead: 0,
        behind: 0,
        gone: false,
        commit: '2222222',
        subject: 'Initial commit'
      }
    ])
  })

  it('returns an empty list for an empty repository', () => {
    expect(parseBranchList('')).toEqual([])
  })
})

describe('parseBranchTrack', () => {
  it('reads ahead, behind, and gone markers', () => {
    expect(parseBranchTrack('[ahead 2, behind 1]')).toEqual({ ahead: 2, behind: 1, gone: false })
    expect(parseBranchTrack('[behind 3]')).toEqual({ ahead: 0, behind: 3, gone: false })
    expect(parseBranchTrack('[ahead 4]')).toEqual({ ahead: 4, behind: 0, gone: false })
    expect(parseBranchTrack('[gone]')).toEqual({ ahead: 0, behind: 0, gone: true })
    expect(parseBranchTrack('')).toEqual({ ahead: 0, behind: 0, gone: false })
  })
})

describe('parseCommitLog', () => {
  it('reads commit fields and changed files, including renames', () => {
    const output =
      '\x1eaaaaaaa1111\x1faaaaaaa\x1fAda Lovelace\x1fada@example.com\x1f2026-12-20T10:00:00+00:00\x1fbbbbbbb2222\x1fAdd source control\n\x1f\n' +
      'A\tsrc/git.ts\nM\tREADME.md\nR100\told-name.ts\tnew-name.ts\nD\tremoved.txt\n\n' +
      '\x1ebbbbbbb2222\x1fbbbbbbb\x1fGrace Hopper\x1fgrace@example.com\x1f2026-12-19T09:00:00+00:00\x1f\x1fInitial commit\n\x1f\n' +
      'A\tREADME.md\n'

    expect(parseCommitLog(output)).toEqual([
      {
        hash: 'aaaaaaa1111',
        shortHash: 'aaaaaaa',
        author: 'Ada Lovelace',
        email: 'ada@example.com',
        date: '2026-12-20T10:00:00+00:00',
        parents: ['bbbbbbb2222'],
        subject: 'Add source control',
        files: [
          { path: 'src/git.ts', originalPath: null, status: 'A' },
          { path: 'README.md', originalPath: null, status: 'M' },
          { path: 'new-name.ts', originalPath: 'old-name.ts', status: 'R' },
          { path: 'removed.txt', originalPath: null, status: 'D' }
        ]
      },
      {
        hash: 'bbbbbbb2222',
        shortHash: 'bbbbbbb',
        author: 'Grace Hopper',
        email: 'grace@example.com',
        date: '2026-12-19T09:00:00+00:00',
        parents: [],
        subject: 'Initial commit',
        files: [{ path: 'README.md', originalPath: null, status: 'A' }]
      }
    ])
  })

  it('keeps a merge commit with two parents and returns an empty list for no output', () => {
    const output = '\x1eccccccc3333\x1fccccccc\x1fAda\x1fada@example.com\x1f2026-12-20T11:00:00+00:00\x1faaaaaaa1111 bbbbbbb2222\x1fMerge branch main\n\x1f'
    const commits = parseCommitLog(output)
    expect(commits).toHaveLength(1)
    expect(commits[0]?.parents).toEqual(['aaaaaaa1111', 'bbbbbbb2222'])
    expect(commits[0]?.files).toEqual([])
    expect(parseCommitLog('')).toEqual([])
  })
})

describe('conflicts', () => {
  const pullOutput = [
    'Auto-merging src/app.ts',
    'CONFLICT (content): Merge conflict in src/app.ts',
    'CONFLICT (modify/delete): docs/old.md deleted in HEAD and modified in origin/main. Version origin/main of docs/old.md left in tree.',
    'Automatic merge failed; fix conflicts and then commit the result.'
  ].join('\n')

  it('detects conflict output', () => {
    expect(isConflictOutput(pullOutput)).toBe(true)
    expect(isConflictOutput('Already up to date.')).toBe(false)
  })

  it('lists conflicting files from content and modify/delete messages', () => {
    expect(conflictingFilesFromOutput(pullOutput)).toEqual(['src/app.ts', 'docs/old.md'])
    expect(conflictingFilesFromOutput('nothing here')).toEqual([])
  })
})

describe('classifyGitFailure', () => {
  it('classifies conflicts', () => {
    const failure = classifyGitFailure(
      'CONFLICT (content): Merge conflict in src/app.ts\nAutomatic merge failed; fix conflicts and then commit the result.',
      'Pull failed.'
    )
    expect(failure.kind).toBe('conflict')
    expect(failure.message).toMatch(/merge conflict/i)
  })

  it('classifies rejected pushes', () => {
    const failure = classifyGitFailure(
      ' ! [rejected]        main -> main (fetch first)\nerror: failed to push some refs to https://github.com/acme/app.git',
      'Push failed.'
    )
    expect(failure.kind).toBe('rejected')
    expect(failure.message).toMatch(/Pull from GitHub first/)
  })

  it('classifies sign-in failures', () => {
    for (const text of [
      "remote: Permission to acme/app.git denied to someone.\nfatal: unable to access 'https://github.com/acme/app.git/': The requested URL returned error: 403",
      "fatal: Authentication failed for 'https://github.com/acme/app.git/'",
      "fatal: could not read Username for 'https://github.com': terminal prompts disabled",
      'remote: Repository not found.\nfatal: repository not found'
    ]) {
      expect(classifyGitFailure(text, 'Push failed.').kind).toBe('auth')
    }
  })

  it('classifies network failures', () => {
    const failure = classifyGitFailure(
      "fatal: unable to access 'https://github.com/acme/app.git/': Could not resolve host: github.com",
      'Push failed.'
    )
    expect(failure.kind).toBe('network')
  })

  it('classifies dirty worktree, missing upstream, missing remote, identity, and empty commits', () => {
    expect(
      classifyGitFailure(
        'error: Your local changes to the following files would be overwritten by merge:\n\tREADME.md',
        'Pull failed.'
      ).kind
    ).toBe('dirty-worktree')
    expect(
      classifyGitFailure('fatal: The current branch feature has no upstream branch.', 'Pull failed.').kind
    ).toBe('no-upstream')
    expect(
      classifyGitFailure("fatal: 'origin' does not appear to be a git repository", 'Push failed.').kind
    ).toBe('no-remote')
    expect(
      classifyGitFailure('*** Please tell me who you are.\n\nRun git config --global user.email', 'Commit failed.').kind
    ).toBe('identity')
    expect(classifyGitFailure('nothing to commit, working tree clean', 'Commit failed.').kind).toBe(
      'nothing-to-commit'
    )
    expect(classifyGitFailure('fatal: not a git repository', 'Commit failed.').kind).toBe('not-a-repo')
  })

  it('falls back to the supplied message for unknown output', () => {
    const failure = classifyGitFailure('something unexpected happened', 'Pull failed.')
    expect(failure).toEqual({ kind: 'other', message: 'Pull failed.' })
  })
})

describe('parseCloneProgress', () => {
  it('reads the latest phase and percentage', () => {
    const output =
      "Cloning into 'app'...\nremote: Enumerating objects: 10, done.\nReceiving objects:  45% (123/273)\rReceiving objects: 100% (273/273), done.\nResolving deltas:  50% (10/20)\r"
    expect(parseCloneProgress(output)).toEqual({ phase: 'Resolving deltas', percent: 50 })
  })

  it('returns null before the first percentage line', () => {
    expect(parseCloneProgress("Cloning into 'app'...\n")).toBeNull()
  })

  it('never reports more than 100 percent', () => {
    expect(parseCloneProgress('Receiving objects: 120% (9/9)')).toEqual({
      phase: 'Receiving objects',
      percent: 100
    })
  })
})
