import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { SearchService } from './search-service'

let root: string
let service: SearchService

async function put(path: string, content: string): Promise<void> {
  await mkdir(join(root, path, '..'), { recursive: true })
  await writeFile(join(root, path), content, 'utf8')
}

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'cometflow-search-'))
  service = new SearchService({ getRoot: () => root })
  await put('src/app.ts', 'const todo = 1\n// TODO: fix this\nfunction run() {}\n')
  await put('src/util.ts', 'export const TODO_LIST = true\n')
  await put('docs/readme.md', 'TODO: write docs\n')
  await put('src/app.test.ts', 'TODO in a test\n')
  await put('node_modules/pkg/index.ts', 'TODO should never be searched\n')
  await put('.git/config', 'TODO ignored folder\n')
  await put('bin.dat', 'TODO\u0000binary')
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('SearchService.search', () => {
  it('groups matches by file with line and column, skipping ignored folders and binaries', async () => {
    const result = await service.search({
      query: 'TODO',
      include: '',
      exclude: '',
      caseSensitive: true,
      regex: false
    })
    expect(result.error).toBeNull()
    expect(result.truncated).toBe(false)
    expect(result.files.map((file) => file.path)).toEqual([
      'docs/readme.md',
      'src/app.test.ts',
      'src/app.ts',
      'src/util.ts'
    ])
    const app = result.files.find((file) => file.path === 'src/app.ts')
    expect(app?.matches).toEqual([
      {
        line: 2,
        column: 4,
        length: 4,
        text: 'TODO',
        lineText: '// TODO: fix this'
      }
    ])
    expect(result.totalMatches).toBe(4)
    expect(result.filesScanned).toBe(4)
  })

  it('is case-insensitive by default for plain text', async () => {
    const result = await service.search({
      query: 'todo',
      include: '',
      exclude: '',
      caseSensitive: false,
      regex: false
    })
    expect(result.files.map((file) => file.path)).toEqual([
      'docs/readme.md',
      'src/app.test.ts',
      'src/app.ts',
      'src/util.ts'
    ])
  })

  it('applies include and exclude globs', async () => {
    const onlyDocs = await service.search({
      query: 'TODO',
      include: '*.md',
      exclude: '',
      caseSensitive: true,
      regex: false
    })
    expect(onlyDocs.files.map((file) => file.path)).toEqual(['docs/readme.md'])

    const noTests = await service.search({
      query: 'TODO',
      include: '*.ts',
      exclude: '*.test.ts,node_modules/**',
      caseSensitive: true,
      regex: false
    })
    expect(noTests.files.map((file) => file.path)).toEqual(['src/app.ts', 'src/util.ts'])
  })

  it('supports regular expressions and reports bad ones honestly', async () => {
    const result = await service.search({
      query: 'const\\s+\\w+',
      include: '*.ts',
      exclude: '',
      caseSensitive: true,
      regex: true
    })
    expect(result.files.map((file) => file.path)).toEqual(['src/app.ts', 'src/util.ts'])
    expect(result.totalMatches).toBe(2)

    const bad = await service.search({
      query: '(unclosed',
      include: '',
      exclude: '',
      caseSensitive: true,
      regex: true
    })
    expect(bad.error).toBe('That regular expression is not valid. Check the pattern and try again.')
    expect(bad.files).toEqual([])
  })

  it('returns an empty result for an empty query and a clear error with no folder', async () => {
    const empty = await service.search({
      query: '',
      include: '',
      exclude: '',
      caseSensitive: true,
      regex: false
    })
    expect(empty).toEqual({ files: [], totalMatches: 0, filesScanned: 0, truncated: false, error: null })

    const noFolder = new SearchService({ getRoot: () => null })
    const result = await noFolder.search({
      query: 'x',
      include: '',
      exclude: '',
      caseSensitive: true,
      regex: false
    })
    expect(result.error).toBe('Open a folder first to search its files.')
  })
})

describe('SearchService.replaceAll', () => {
  it('replaces every match in the matching files and reports the real counts', async () => {
    const result = await service.replaceAll({
      query: 'TODO',
      include: 'src/*.ts',
      exclude: '*.test.ts',
      caseSensitive: true,
      regex: false,
      replacement: 'DONE'
    })
    expect(result).toMatchObject({ ok: true, filesChanged: 2, replacements: 2, files: ['src/app.ts', 'src/util.ts'] })
    expect(result.message).toBe('Replaced 2 matches in 2 files.')
    expect(await readFile(join(root, 'src', 'app.ts'), 'utf8')).toBe(
      'const todo = 1\n// DONE: fix this\nfunction run() {}\n'
    )
    expect(await readFile(join(root, 'src', 'util.ts'), 'utf8')).toBe('export const DONE_LIST = true\n')
    // Files outside the include glob stay untouched.
    expect(await readFile(join(root, 'src', 'app.test.ts'), 'utf8')).toBe('TODO in a test\n')
    expect(await readFile(join(root, 'docs', 'readme.md'), 'utf8')).toBe('TODO: write docs\n')
  })

  it('uses regex matches with literal replacement text', async () => {
    const result = await service.replaceAll({
      query: 'TODO:?',
      include: '*.md',
      exclude: '',
      caseSensitive: true,
      regex: true,
      replacement: '$& done'
    })
    expect(result.ok).toBe(true)
    expect(result.replacements).toBe(1)
    expect(await readFile(join(root, 'docs/readme.md'), 'utf8')).toBe('$& done write docs\n')
  })

  it('changes nothing and says so when nothing matches', async () => {
    const result = await service.replaceAll({
      query: 'nowhere-in-the-project',
      include: '',
      exclude: '',
      caseSensitive: true,
      regex: false,
      replacement: 'x'
    })
    expect(result).toMatchObject({ ok: true, filesChanged: 0, replacements: 0 })
    expect(result.message).toBe('No matches were found, so no files changed.')
  })

  it('rejects a bad pattern and a missing folder', async () => {
    const bad = await service.replaceAll({
      query: '[bad',
      include: '',
      exclude: '',
      caseSensitive: true,
      regex: true,
      replacement: 'x'
    })
    expect(bad.ok).toBe(false)
    expect(bad.message).toBe('That regular expression is not valid. Check the pattern and try again.')

    const noFolder = new SearchService({ getRoot: () => null })
    const result = await noFolder.replaceAll({
      query: 'x',
      include: '',
      exclude: '',
      caseSensitive: true,
      regex: false,
      replacement: 'y'
    })
    expect(result).toMatchObject({ ok: false, message: 'Open a folder first to replace text.' })
  })
})

describe('SearchService.replaceOne', () => {
  it('replaces one exact match and writes the file', async () => {
    const result = await service.replaceOne({
      path: 'src/app.ts',
      line: 2,
      column: 4,
      length: 4,
      query: 'TODO',
      caseSensitive: true,
      regex: false,
      replacement: 'FIXME'
    })
    expect(result).toMatchObject({ ok: true, filesChanged: 1, replacements: 1, files: ['src/app.ts'] })
    expect(await readFile(join(root, 'src/app.ts'), 'utf8')).toBe(
      'const todo = 1\n// FIXME: fix this\nfunction run() {}\n'
    )
  })

  it('accepts a path written with the platform separator', async () => {
    const result = await service.replaceOne({
      path: join('src', 'app.ts'),
      line: 2,
      column: 4,
      length: 4,
      query: 'TODO',
      caseSensitive: true,
      regex: false,
      replacement: 'FIXED'
    })
    expect(result).toMatchObject({ ok: true, filesChanged: 1, replacements: 1, files: ['src/app.ts'] })
    expect(await readFile(join(root, 'src/app.ts'), 'utf8')).toBe(
      'const todo = 1\n// FIXED: fix this\nfunction run() {}\n'
    )
  })

  it('matches globs written with backslashes on every platform', async () => {
    const result = await service.search({
      query: 'TODO',
      include: 'src\\*.ts',
      exclude: '*.test.ts',
      caseSensitive: true,
      regex: false
    })
    expect(result.files.map((file) => file.path)).toEqual(['src/app.ts', 'src/util.ts'])
  })

  it('refuses stale results and unsafe paths', async () => {
    const stale = await service.replaceOne({
      path: 'src/app.ts',
      line: 1,
      column: 4,
      length: 4,
      query: 'TODO',
      caseSensitive: true,
      regex: false,
      replacement: 'X'
    })
    expect(stale.ok).toBe(false)
    expect(stale.message).toBe('The text at that place has changed. Search again before replacing.')

    const outside = await service.replaceOne({
      path: join('..', 'outside.txt'),
      line: 1,
      column: 1,
      length: 1,
      query: 'a',
      caseSensitive: true,
      regex: false,
      replacement: 'b'
    })
    expect(outside).toMatchObject({ ok: false, message: 'That file path is not allowed.' })

    // Windows drive letters and backslash traversal are refused on every platform.
    for (const badPath of ['C:\\Windows\\win.ini', 'C:/Windows/win.ini', '..\\outside.txt']) {
      const rejected = await service.replaceOne({
        path: badPath,
        line: 1,
        column: 1,
        length: 1,
        query: 'a',
        caseSensitive: true,
        regex: false,
        replacement: 'b'
      })
      expect(rejected).toMatchObject({ ok: false, message: 'That file path is not allowed.' })
    }

    const binary = await service.replaceOne({
      path: 'bin.dat',
      line: 1,
      column: 1,
      length: 4,
      query: 'TODO',
      caseSensitive: true,
      regex: false,
      replacement: 'X'
    })
    expect(binary.ok).toBe(false)
    expect(binary.message).toContain('could not be read as a UTF-8 text file')
  })
})
