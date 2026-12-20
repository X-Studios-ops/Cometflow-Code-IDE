import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ProjectFiles } from './file-service'

let base: string
let root: string
let files: ProjectFiles

beforeEach(async () => {
  base = await mkdtemp(join(tmpdir(), 'cometflow-apply-'))
  root = join(base, 'project')
  await mkdir(join(root, 'src'), { recursive: true })
  files = new ProjectFiles()
  await files.open(root)
})

afterEach(async () => {
  files.close()
  await rm(base, { recursive: true, force: true })
})

describe('ProjectFiles.previewWrite and applyWrite', () => {
  it('previews a change to an existing file without touching it', async () => {
    await writeFile(join(root, 'src/app.ts'), 'const a = 1\nexport { a }\n', 'utf8')
    const preview = await files.previewWrite('src/app.ts', 'const a = 2\nexport { a }\n')
    expect(preview.exists).toBe(true)
    expect(preview.path).toBe('src/app.ts')
    expect(preview.additions).toBe(1)
    expect(preview.deletions).toBe(1)
    expect(preview.truncated).toBe(false)
    expect(preview.diff).toBe(
      ['--- a/src/app.ts', '+++ b/src/app.ts', '@@ -1,2 +1,2 @@', '-const a = 1', '+const a = 2', ' export { a }'].join('\n')
    )
    // The preview never writes.
    expect(await readFile(join(root, 'src/app.ts'), 'utf8')).toBe('const a = 1\nexport { a }\n')
  })

  it('previews a new file and creates it only when applied', async () => {
    const preview = await files.previewWrite('src/new.ts', 'export const x = 1\n')
    expect(preview.exists).toBe(false)
    expect(preview.additions).toBe(1)
    expect(preview.deletions).toBe(0)
    expect(preview.diff).toContain('--- /dev/null')
    expect(preview.diff).toContain('+export const x = 1')

    await expect(readFile(join(root, 'src/new.ts'), 'utf8')).rejects.toThrow()

    const saved = await files.applyWrite('src/new.ts', 'export const x = 1\n')
    expect(saved).toEqual({ path: 'src/new.ts', size: 'export const x = 1\n'.length })
    expect(await readFile(join(root, 'src/new.ts'), 'utf8')).toBe('export const x = 1\n')
  })

  it('applies a change to an existing file', async () => {
    await writeFile(join(root, 'src/app.ts'), 'old\n', 'utf8')
    const saved = await files.applyWrite('src/app.ts', 'new\n')
    expect(saved.path).toBe('src/app.ts')
    expect(await readFile(join(root, 'src/app.ts'), 'utf8')).toBe('new\n')
  })

  it('refuses paths outside the folder, missing folders, and binary files', async () => {
    await expect(files.previewWrite('../outside.ts', 'x')).rejects.toThrow('outside the open folder')
    await expect(files.applyWrite('/etc/passwd', 'x')).rejects.toThrow('not allowed')
    await expect(files.previewWrite('missing/new.ts', 'x')).rejects.toThrow('no longer exists')
    await expect(files.applyWrite('missing/new.ts', 'x')).rejects.toThrow('no longer exists')

    await writeFile(join(root, 'image.bin'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0x01, 0x02]))
    await expect(files.previewWrite('image.bin', 'text')).rejects.toThrow('binary file')

    await mkdir(join(root, 'src/folder'))
    await expect(files.previewWrite('src/folder', 'text')).rejects.toThrow('not a file')
  })
})
