import { describe, expect, it, vi } from 'vitest'
import { GitHubApiService } from './github-api'

describe('GitHubApiService timeout', () => {
  it('surfaces a clear error when the network never responds', async () => {
    const fetchImpl = vi.fn((_url: unknown, init?: { signal?: AbortSignal }) => new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))
    }))
    const service = new GitHubApiService({ getToken: async () => 'token', fetchImpl: fetchImpl as unknown as typeof fetch, fetchTimeoutMs: 50 })
    await expect(service.listPullRequests('o', 'r')).rejects.toThrow(/timed out/i)
  })
})
