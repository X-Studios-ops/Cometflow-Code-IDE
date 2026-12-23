import { mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { CodebaseIndexService } from './codebase-service'

const tempDirs: string[] = []

async function makeTempDir(prefix: string): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

describe('CodebaseIndexService ignore file', () => {
  it('applies a normal .cometflowignore in the workspace root', async () => {
    const root = await makeTempDir('cometflow-codebase-root-')
    const dataDir = await makeTempDir('cometflow-codebase-data-')
    await writeFile(join(root, '.cometflowignore'), 'secret.ts\n', 'utf8')
    await writeFile(join(root, 'secret.ts'), 'export const secret = 1\n', 'utf8')
    await writeFile(join(root, 'keep.ts'), 'export const keep = 1\n', 'utf8')

    const service = new CodebaseIndexService(dataDir)
    service.setRoot(root)
    const index = await service.build()

    expect(Object.keys(index?.files ?? {})).toEqual(['keep.ts'])
  })

  it('does not read a .cometflowignore symlink that points outside the workspace', async () => {
    const root = await makeTempDir('cometflow-codebase-root-')
    const outside = await makeTempDir('cometflow-codebase-outside-')
    const dataDir = await makeTempDir('cometflow-codebase-data-')
    const outsideIgnore = join(outside, '.cometflowignore')
    await writeFile(outsideIgnore, 'keep.ts\n', 'utf8')
    await writeFile(join(root, 'keep.ts'), 'export const keep = 1\n', 'utf8')
    await symlink(outsideIgnore, join(root, '.cometflowignore'))

    const service = new CodebaseIndexService(dataDir)
    service.setRoot(root)
    const index = await service.build()

    // The outside ignore file must not hide workspace files.
    expect(Object.keys(index?.files ?? {})).toEqual(['keep.ts'])
  })
})
