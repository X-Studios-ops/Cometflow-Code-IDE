import { mkdtemp, mkdir, readFile, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { MAX_EDITABLE_FILE_BYTES, MAX_SAVE_LENGTH } from '@shared/project'
import { ProjectFiles } from './file-service'

let base: string
let projectDir: string
let files: ProjectFiles

beforeEach(async () => {
  base = await mkdtemp(join(tmpdir(), 'cometflow-files-'))
  projectDir = join(base, 'project')
  await mkdir(join(projectDir, 'src', 'utils'), { recursive: true })
  await mkdir(join(projectDir, 'node_modules', 'pkg'), { recursive: true })
  await mkdir(join(projectDir, '.git'), { recursive: true })
  await mkdir(join(projectDir, 'dist'), { recursive: true })
  await mkdir(join(projectDir, 'build'), { recursive: true })
  await mkdir(join(base, 'outside'), { recursive: true })
  await writeFile(join(base, 'outside', 'secret.txt'), 'secret')
  await writeFile(join(projectDir, 'README.md'), '# readme\n')
  await writeFile(join(projectDir, 'src', 'app.ts'), 'export const answer = 42\n')
  await writeFile(join(projectDir, 'src', 'utils', 'helper.ts'), 'export const x = 1\n')
  await writeFile(join(projectDir, 'node_modules', 'pkg', 'index.js'), 'module.exports = 1\n')
  await writeFile(join(projectDir, 'dist', 'out.js'), 'out\n')
  await writeFile(join(projectDir, '.git', 'HEAD'), 'ref: refs/heads/main\n')
  files = new ProjectFiles()
  await files.open(projectDir)
})

afterEach(async () => {
  files.close()
  await rm(base, { recursive: true, force: true })
})

describe('open', () => {
  it('returns the real folder path and its name', async () => {
    const opened = await files.open(projectDir)
    expect(opened.name).toBe('project')
    expect(opened.path).toBe(await realpath(projectDir))
    expect(files.rootPath).toBe(opened.path)
  })

  it('rejects a file and a missing folder', async () => {
    await expect(files.open(join(projectDir, 'README.md'))).rejects.toThrow('not a folder')
    await expect(files.open(join(base, 'missing'))).rejects.toThrow('no longer exists')
  })

  it('requires an open folder before anything else', async () => {
    const idle = new ProjectFiles()
    await expect(idle.list('', false)).rejects.toThrow('Open a folder first.')
    await expect(idle.searchFiles(false)).rejects.toThrow('Open a folder first.')
  })
})

describe('list', () => {
  it('lists folders first, hides ignored folders by default', async () => {
    expect(await files.list('', false)).toEqual([
      { name: 'src', kind: 'directory' },
      { name: 'README.md', kind: 'file' }
    ])
  })

  it('shows node_modules, .git, dist and build when asked', async () => {
    const names = (await files.list('', true)).map((entry) => entry.name)
    expect(names).toEqual(
      expect.arrayContaining(['.git', 'build', 'dist', 'node_modules', 'src', 'README.md'])
    )
  })

  it('lists a subfolder', async () => {
    expect(await files.list('src', false)).toEqual([
      { name: 'utils', kind: 'directory' },
      { name: 'app.ts', kind: 'file' }
    ])
  })

  it('rejects paths outside the folder and absolute paths', async () => {
    await expect(files.list('../outside', false)).rejects.toThrow('outside the open folder')
    await expect(files.list('/etc', false)).rejects.toThrow('not allowed')
    await expect(files.list('..', false)).rejects.toThrow('outside the open folder')
  })

  it('rejects a folder symlink that points outside', async () => {
    await symlink(join(base, 'outside'), join(projectDir, 'escape'), 'dir')
    await expect(files.list('escape', false)).rejects.toThrow('outside the open folder')
  })
})

describe('readFile', () => {
  it('reads text and returns the relative path and size', async () => {
    const file = await files.readFile('src/app.ts')
    expect(file).toEqual({
      path: 'src/app.ts',
      content: 'export const answer = 42\n',
      size: 'export const answer = 42\n'.length
    })
  })

  it('rejects traversal, absolute paths, and folder symlinks to the outside', async () => {
    await expect(files.readFile('../outside/secret.txt')).rejects.toThrow('outside the open folder')
    await expect(files.readFile(join(base, 'outside', 'secret.txt'))).rejects.toThrow('not allowed')
    await symlink(join(base, 'outside', 'secret.txt'), join(projectDir, 'leak.txt'))
    await expect(files.readFile('leak.txt')).rejects.toThrow('outside the open folder')
  })

  it('rejects a symlink loop', async () => {
    await symlink(join(projectDir, 'loop-b'), join(projectDir, 'loop-a'))
    await symlink(join(projectDir, 'loop-a'), join(projectDir, 'loop-b'))
    await expect(files.readFile('loop-a')).rejects.toThrow('outside the open folder')
    await expect(files.list('loop-a', false)).rejects.toThrow('outside the open folder')
  })

  it('rejects a folder', async () => {
    await expect(files.readFile('src')).rejects.toThrow('folder, not a file')
  })

  it('rejects binary files with a clear message', async () => {
    await writeFile(join(projectDir, 'logo.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0x01]))
    await expect(files.readFile('logo.png')).rejects.toThrow('binary file')
  })

  it('rejects files larger than the limit with a clear message', async () => {
    await writeFile(join(projectDir, 'big.txt'), Buffer.alloc(MAX_EDITABLE_FILE_BYTES + 1, 0x61))
    await expect(files.readFile('big.txt')).rejects.toThrow('not opened in the editor')
  })

  it('rejects text that is not UTF-8', async () => {
    await writeFile(join(projectDir, 'latin.txt'), Buffer.from([0x41, 0xe9, 0x42]))
    await expect(files.readFile('latin.txt')).rejects.toThrow('UTF-8')
  })

  it('reports a missing file in plain words', async () => {
    await expect(files.readFile('gone.txt')).rejects.toThrow('no longer exists')
  })
})

describe('writeFile', () => {
  it('writes content to disk and returns the new size', async () => {
    const saved = await files.writeFile('README.md', 'hello world')
    expect(saved).toEqual({ path: 'README.md', size: 11 })
    expect(await readFile(join(projectDir, 'README.md'), 'utf8')).toBe('hello world')
  })

  it('rejects new files, folders, traversal, and oversized text', async () => {
    await expect(files.writeFile('new.txt', 'x')).rejects.toThrow('no longer exists')
    await expect(files.writeFile('src', 'x')).rejects.toThrow('folder, not a file')
    await expect(files.writeFile('../outside/secret.txt', 'x')).rejects.toThrow(
      'outside the open folder'
    )
    await expect(files.writeFile('README.md', 'a'.repeat(MAX_SAVE_LENGTH + 1))).rejects.toThrow(
      'too large to save'
    )
    expect(await readFile(join(base, 'outside', 'secret.txt'), 'utf8')).toBe('secret')
  })
})

describe('createFile and createFolder', () => {
  it('creates an empty file in the folder and at the root', async () => {
    expect(await files.createFile('src', 'new.ts')).toEqual({ path: 'src/new.ts' })
    expect(await readFile(join(projectDir, 'src', 'new.ts'), 'utf8')).toBe('')
    expect(await files.createFile('', 'root.txt')).toEqual({ path: 'root.txt' })
  })

  it('creates a folder and a file inside it', async () => {
    expect(await files.createFolder('src', 'components')).toEqual({ path: 'src/components' })
    expect(await files.createFile('src/components', 'Button.tsx')).toEqual({
      path: 'src/components/Button.tsx'
    })
    const entries = await files.list('src/components', false)
    expect(entries).toEqual([{ name: 'Button.tsx', kind: 'file' }])
  })

  it('rejects bad names, duplicates, missing parents, and file parents', async () => {
    await expect(files.createFile('', '../evil.txt')).rejects.toThrow()
    await expect(files.createFile('', 'CON')).rejects.toThrow()
    await expect(files.createFile('', 'README.md')).rejects.toThrow('already exists')
    await expect(files.createFolder('', 'src')).rejects.toThrow('already exists')
    await expect(files.createFile('missing', 'x.txt')).rejects.toThrow('no longer exists')
    await expect(files.createFile('README.md', 'x.txt')).rejects.toThrow(
      'only create files inside a folder'
    )
    await expect(files.createFolder('README.md', 'x')).rejects.toThrow(
      'only create folders inside a folder'
    )
  })
})

describe('rename', () => {
  it('renames a file in place', async () => {
    expect(await files.rename('src/app.ts', 'main.ts')).toEqual({ path: 'src/main.ts' })
    expect(await files.readFile('src/main.ts')).toMatchObject({ path: 'src/main.ts' })
    await expect(files.readFile('src/app.ts')).rejects.toThrow('no longer exists')
  })

  it('renames a folder and keeps its contents reachable', async () => {
    expect(await files.rename('src/utils', 'lib')).toEqual({ path: 'src/lib' })
    const file = await files.readFile('src/lib/helper.ts')
    expect(file.content).toBe('export const x = 1\n')
  })

  it('returns the same path for an unchanged name', async () => {
    expect(await files.rename('README.md', 'README.md')).toEqual({ path: 'README.md' })
  })

  it('rejects collisions, bad names, and missing entries', async () => {
    await expect(files.rename('README.md', 'src')).rejects.toThrow('already exists')
    await expect(files.rename('README.md', 'bad/name')).rejects.toThrow()
    await expect(files.rename('gone.txt', 'new.txt')).rejects.toThrow('no longer exists')
    await expect(files.rename('README.md', '..')).rejects.toThrow()
  })
})

describe('remove', () => {
  it('deletes a file and a folder with its contents', async () => {
    await files.remove('README.md')
    await expect(files.readFile('README.md')).rejects.toThrow('no longer exists')

    await files.remove('src')
    expect(await files.list('', false)).toEqual([])
  })

  it('rejects the root, traversal, and missing entries', async () => {
    await expect(files.remove('')).rejects.toThrow('Choose a file or folder first.')
    await expect(files.remove('../outside')).rejects.toThrow('outside the open folder')
    await expect(files.remove('gone.txt')).rejects.toThrow('no longer exists')
    expect(await readFile(join(base, 'outside', 'secret.txt'), 'utf8')).toBe('secret')
  })
})

describe('searchFiles', () => {
  it('returns files with forward slashes and hides ignored folders by default', async () => {
    const result = await files.searchFiles(false)
    expect(result.truncated).toBe(false)
    expect(result.files).toEqual(['README.md', 'src/app.ts', 'src/utils/helper.ts'])
  })

  it('includes ignored folders when asked', async () => {
    const result = await files.searchFiles(true)
    expect(result.files).toEqual(
      expect.arrayContaining([
        '.git/HEAD',
        'dist/out.js',
        'node_modules/pkg/index.js',
        'src/app.ts'
      ])
    )
  })
})
