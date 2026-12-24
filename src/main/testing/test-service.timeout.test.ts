import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TestService } from './test-service'

vi.mock('../util/timeout', () => ({
  runChildProcess: vi.fn(async () => ({ stdout: '', stderr: '', code: null, signal: null, timedOut: true, error: null }))
}))

let root: string

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'cometflow-tests-timeout-'))
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('TestService timeout', () => {
  it('surfaces a timeout when the test runner hangs', async () => {
    const service = new TestService({ getRoot: () => root })
    const result = await service.runAll()
    expect(result.ok).toBe(false)
    expect(result.output).toMatch(/timed out/i)
  })
})
