import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CheckpointService, type WriteFileImpl } from './checkpoint-service'

vi.mock('electron', () => ({ app: { getPath: () => '' } }))

let baseDir: string
let userDataDir: string
let workspace: string
let outsideDir: string

const up = '..'
const pct = String.fromCharCode(37)
const traversalSecret = [up, up, 'outside', 'secret.txt'].join('/')
const siblingSecret = [up, 'outside', 'secret.txt'].join('/')
const encodedSecret = `${up}${pct}2f${up}${pct}2foutside${pct}2fsecret.txt`
const nestedEscapeSecret = ['src', up, up, 'outside', 'secret.txt'].join('/')
const traversalId = [up, up, 'etc', 'passwd'].join('/')
const absoluteEtcPasswd = ['', 'etc', 'passwd'].join('/')
const encodedTraversalId = `${up}${pct}2f${up}${pct}2fetc`
const metadataEscape = [up, 'escape.txt'].join('/')

function storeRoot(ws = workspace): string {
  const hash = createHash('sha256').update(ws).digest('hex').slice(0, 16)
  return join(userDataDir, 'checkpoints', hash)
}

function writeWorkspace(relative: string, content: string): void {
  const target = join(workspace, relative)
  mkdirSync(dirname(target), { recursive: true })
  writeFileSync(target, content)
}

beforeEach(() => {
  baseDir = mkdtempSync(join(tmpdir(), 'cometflow-checkpoints-'))
  userDataDir = join(baseDir, 'userData')
  workspace = join(baseDir, 'workspace')
  outsideDir = join(baseDir, 'outside')
  mkdirSync(userDataDir, { recursive: true })
  mkdirSync(workspace, { recursive: true })
  mkdirSync(outsideDir, { recursive: true })
})

afterEach(() => {
  rmSync(baseDir, { recursive: true, force: true })
})

describe('CheckpointService storage', () => {
  it('keeps files whose names collide under the old "__" encoding', () => {
    writeWorkspace('src/foo.ts', 'nested content')
    writeWorkspace('src__foo.ts', 'flat content')
    const service = new CheckpointService({ userDataDir })

    const checkpoint = service.create(workspace, 'manual', ['src/foo.ts', 'src__foo.ts'])
    expect(checkpoint.files).toEqual(['src/foo.ts', 'src__foo.ts'])
    expect(service.list(workspace)).toHaveLength(1)
    expect(service.read(workspace, checkpoint.id, 'src/foo.ts')).toBe('nested content')
    expect(service.read(workspace, checkpoint.id, 'src__foo.ts')).toBe('flat content')

    const filesDir = join(storeRoot(), checkpoint.id, 'files')
    expect(existsSync(join(filesDir, 'src', 'foo.ts'))).toBe(true)
    expect(existsSync(join(filesDir, 'src__foo.ts'))).toBe(true)

    writeWorkspace('src/foo.ts', 'changed nested')
    writeWorkspace('src__foo.ts', 'changed flat')
    expect(service.restore(workspace, checkpoint.id, ['src/foo.ts', 'src__foo.ts'])).toEqual([
      'src/foo.ts',
      'src__foo.ts'
    ])
    expect(readFileSync(join(workspace, 'src', 'foo.ts'), 'utf8')).toBe('nested content')
    expect(readFileSync(join(workspace, 'src__foo.ts'), 'utf8')).toBe('flat content')
  })

  it('reads and restores legacy flat checkpoints', () => {
    const id = '123-legacy'
    const dir = join(storeRoot(), id)
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'src__a.ts'), 'legacy content')
    writeFileSync(
      join(dir, 'meta.json'),
      JSON.stringify({ id, timestamp: 123, label: 'legacy', files: ['src/a.ts'], sizeBytes: 14 })
    )
    const service = new CheckpointService({ userDataDir })

    expect(service.list(workspace).map((item) => item.id)).toEqual([id])
    expect(service.read(workspace, id, 'src/a.ts')).toBe('legacy content')
    writeWorkspace('src/a.ts', 'changed')
    expect(service.restore(workspace, id, ['src/a.ts'])).toEqual(['src/a.ts'])
    expect(readFileSync(join(workspace, 'src', 'a.ts'), 'utf8')).toBe('legacy content')
  })

  it('does not overwrite a checkpoint created in the same millisecond', () => {
    writeWorkspace('a.txt', 'one')
    const service = new CheckpointService({ userDataDir, now: () => 500 })
    const first = service.create(workspace, 'manual', ['a.txt'])
    writeWorkspace('a.txt', 'two')
    const second = service.create(workspace, 'manual', ['a.txt'])

    expect(second.id).not.toBe(first.id)
    expect(service.list(workspace)).toHaveLength(2)
    expect(service.read(workspace, first.id, 'a.txt')).toBe('one')
    expect(service.read(workspace, second.id, 'a.txt')).toBe('two')
  })
})

describe('CheckpointService traversal protection', () => {
  it('rejects invalid checkpoint ids', () => {
    writeWorkspace('src/a.ts', 'a')
    const service = new CheckpointService({ userDataDir })
    const checkpoint = service.create(workspace, 'manual', ['src/a.ts'])
    const badIds = [
      '',
      up,
      traversalId,
      absoluteEtcPasswd,
      encodedTraversalId,
      `123-${up}/escape`,
      '123-my__edit',
      '123-a/b',
      `123-${'a'.repeat(200)}`,
      `C:\\temp\\${checkpoint.id}`
    ]

    for (const id of badIds) {
      expect(() => service.read(workspace, id, 'src/a.ts')).toThrow(/not valid/)
      expect(() => service.restore(workspace, id, ['src/a.ts'])).toThrow(/not valid/)
    }
    expect(() => service.read(workspace, '999-missing', 'src/a.ts')).toThrow(/not found/)
    expect(existsSync(join(baseDir, 'etc'))).toBe(false)
    expect(existsSync(join(outsideDir, 'passwd'))).toBe(false)
  })

  it('rejects traversal file paths in create, read, and restore', () => {
    writeWorkspace('keep.txt', 'keep')
    const outsideSecret = join(outsideDir, 'secret.txt')
    writeFileSync(outsideSecret, 'secret')
    const service = new CheckpointService({ userDataDir })

    const checkpoint = service.create(workspace, 'manual', [
      'keep.txt',
      traversalSecret,
      siblingSecret,
      outsideSecret,
      encodedSecret,
      nestedEscapeSecret
    ])
    expect(checkpoint.files).toEqual(['keep.txt'])
    expect(service.read(workspace, checkpoint.id, 'keep.txt')).toBe('keep')
    for (const file of [
      traversalSecret,
      siblingSecret,
      outsideSecret,
      encodedSecret,
      nestedEscapeSecret
    ]) {
      expect(service.read(workspace, checkpoint.id, file)).toBe('')
    }

    writeFileSync(outsideSecret, 'outside stays')
    expect(
      service.restore(workspace, checkpoint.id, [traversalSecret, outsideSecret, encodedSecret])
    ).toEqual([])
    expect(readFileSync(outsideSecret, 'utf8')).toBe('outside stays')
    expect(existsSync(join(baseDir, 'secret.txt'))).toBe(false)
  })

  it('rejects files not listed in checkpoint metadata and escaping metadata paths', () => {
    const id = '123-legacy'
    const dir = join(storeRoot(), id)
    mkdirSync(join(dir, 'files'), { recursive: true })
    writeFileSync(join(dir, 'outside.txt'), 'sneaky')
    writeFileSync(
      join(dir, 'meta.json'),
      JSON.stringify({
        id,
        timestamp: 123,
        label: 'legacy',
        files: [metadataEscape, 'not-in-meta.txt'],
        sizeBytes: 6
      })
    )
    writeFileSync(join(outsideDir, 'escape.txt'), 'safe')
    const service = new CheckpointService({ userDataDir })

    expect(service.read(workspace, id, 'outside.txt')).toBe('')
    expect(service.restore(workspace, id, [metadataEscape])).toEqual([])
    expect(readFileSync(join(outsideDir, 'escape.txt'), 'utf8')).toBe('safe')
    expect(existsSync(join(baseDir, 'escape.txt'))).toBe(false)
  })

  it.skipIf(process.platform === 'win32')('rejects symlinks that point outside the workspace or store', () => {
    const outsideSecret = join(outsideDir, 'secret.txt')
    writeFileSync(outsideSecret, 'outside secret')
    writeWorkspace('note.txt', 'original note')
    symlinkSync(outsideSecret, join(workspace, 'linked.txt'))
    const service = new CheckpointService({ userDataDir })

    const checkpoint = service.create(workspace, 'manual', ['note.txt', 'linked.txt'])
    expect(checkpoint.files).toEqual(['note.txt'])
    expect(service.read(workspace, checkpoint.id, 'linked.txt')).toBe('')

    // Replace the workspace file with a symlink that points outside.
    rmSync(join(workspace, 'note.txt'))
    symlinkSync(outsideSecret, join(workspace, 'note.txt'))
    expect(service.restore(workspace, checkpoint.id, ['note.txt'])).toEqual([])
    expect(readFileSync(outsideSecret, 'utf8')).toBe('outside secret')
    expect(existsSync(join(workspace, 'note.txt'))).toBe(true)
    expect(readFileSync(join(workspace, 'note.txt'), 'utf8')).toBe('outside secret')

    // A checkpoint folder that is a symlink to another folder must be ignored.
    const fakeDir = join(outsideDir, 'fake-checkpoint')
    mkdirSync(fakeDir, { recursive: true })
    writeFileSync(
      join(fakeDir, 'meta.json'),
      JSON.stringify({ id: '123-evil', timestamp: 123, label: 'evil', files: [], sizeBytes: 0 })
    )
    symlinkSync(fakeDir, join(storeRoot(), '123-evil'))
    expect(service.list(workspace).map((item) => item.id)).toEqual([checkpoint.id])
    expect(() => service.read(workspace, '123-evil', 'x.txt')).toThrow(/not valid/)
  })
})

describe('CheckpointService write failures', () => {
  it('leaves the store clean when a file write fails', () => {
    writeWorkspace('a.txt', 'a content')
    writeWorkspace('b.txt', 'b content')
    const writeFileImpl: WriteFileImpl = (file, data) => {
      if (file.includes('b.txt')) {
        writeFileSync(file, 'partial')
        throw new Error('disk full')
      }
      writeFileSync(file, data)
    }
    const service = new CheckpointService({ userDataDir, writeFileImpl })

    expect(() => service.create(workspace, 'manual', ['a.txt', 'b.txt'])).toThrow(/disk full/)
    expect(service.list(workspace)).toEqual([])
    const root = storeRoot()
    expect(existsSync(root)).toBe(true)
    expect(readdirSync(root)).toEqual([])
  })

  it('leaves no partial checkpoint when the metadata write fails and keeps older checkpoints', () => {
    writeWorkspace('a.txt', 'a content')
    const first = new CheckpointService({ userDataDir, now: () => 111 }).create(workspace, 'manual', ['a.txt'])
    const writeFileImpl: WriteFileImpl = (file, data) => {
      if (file.includes('meta.json')) {
        writeFileSync(file, '{"partial"')
        throw new Error('disk full')
      }
      writeFileSync(file, data)
    }
    const service = new CheckpointService({ userDataDir, now: () => 222, writeFileImpl })

    expect(() => service.create(workspace, 'manual', ['a.txt'])).toThrow(/disk full/)
    expect(service.list(workspace).map((item) => item.id)).toEqual([first.id])
    expect(service.read(workspace, first.id, 'a.txt')).toBe('a content')
    expect(readdirSync(storeRoot())).toEqual([first.id])
  })
})
