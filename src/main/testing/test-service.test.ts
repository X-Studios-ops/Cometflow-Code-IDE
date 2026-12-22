import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { TestService } from './test-service'

let root: string
let originalPath: string | undefined

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'cometflow-tests-'))
  originalPath = process.env.PATH
})

afterEach(async () => {
  process.env.PATH = originalPath
  await rm(root, { recursive: true, force: true })
})

describe('TestService', () => {
  it('reports a missing test runner instead of crashing the main process', async () => {
    process.env.PATH = ''
    const service = new TestService({ getRoot: () => root })
    const result = await service.runAll()
    expect(result.ok).toBe(false)
    expect(result.output.length).toBeGreaterThan(0)
  })
})
