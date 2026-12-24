import { describe, expect, it, vi } from 'vitest'
import { FormatService } from './format-service'

vi.mock('../util/timeout', () => ({
  runChildProcess: vi.fn(async () => ({ stdout: '', stderr: '', code: null, signal: null, timedOut: true, error: null }))
}))

describe('FormatService timeout', () => {
  it('surfaces a timeout when the formatter hangs', async () => {
    const service = new FormatService()
    await expect(service.format('typescript', 'a.ts', 'const x = 1')).rejects.toThrow(/timed out/i)
  })
})
