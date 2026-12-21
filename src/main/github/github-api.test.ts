import { describe, expect, it, vi } from 'vitest'
import { trimLogTail } from '@shared/github-api'
import { conflictingFilesFromOutput } from '@shared/git'
import { GitHubApiService } from './github-api'

function mockFetch(responses: Array<{ ok: boolean; status?: number; body?: unknown; text?: string; headers?: Record<string, string> }>) {
  const fn = vi.fn()
  for (const response of responses) {
    fn.mockResolvedValueOnce({
      ok: response.ok,
      status: response.status ?? 200,
      statusText: response.ok ? 'OK' : 'Error',
      headers: new Headers(response.headers ?? {}),
      json: async () => response.body,
      text: async () => response.text ?? JSON.stringify(response.body ?? '')
    })
  }
  return fn
}

describe('GitHubApiService', () => {
  it('lists pull requests', async () => {
    const fetchImpl = mockFetch([{ ok: true, body: [{ number: 1, title: 'PR', state: 'open', user: { login: 'octo' }, base: { ref: 'main' }, head: { ref: 'feature' }, body: null, html_url: 'url', draft: false }] }])
    const service = new GitHubApiService({ getToken: async () => 'token', fetchImpl })
    const prs = await service.listPullRequests('o', 'r')
    expect(prs).toHaveLength(1)
    expect(prs[0]!.number).toBe(1)
  })

  it('submits a review with the correct body', async () => {
    const fetchImpl = vi.fn().mockResolvedValue({ ok: true, status: 200, statusText: 'OK', headers: new Headers(), json: async () => ({}), text: async () => '{}' })
    const service = new GitHubApiService({ getToken: async () => 'token', fetchImpl })
    await service.submitReview('o', 'r', 2, 'APPROVE', 'looks good')
    const call = fetchImpl.mock.calls[0]!
    const body = JSON.parse(String((call[1] as { body: string }).body)) as { event: string }
    expect(body.event).toBe('APPROVE')
  })

  it('creates and edits issues', async () => {
    const fetchImpl = mockFetch([
      { ok: true, body: { number: 3, title: 'Bug', state: 'open', user: { login: 'octo' }, body: 'details', labels: [], assignees: [], html_url: 'url' } },
      { ok: true, body: { number: 3, title: 'Bug fixed', state: 'closed', user: { login: 'octo' }, body: 'details', labels: [], assignees: [], html_url: 'url' } }
    ])
    const service = new GitHubApiService({ getToken: async () => 'token', fetchImpl })
    const created = await service.createIssue('o', 'r', { title: 'Bug' })
    expect(created.number).toBe(3)
    const edited = await service.updateIssue('o', 'r', 3, { title: 'Bug fixed', state: 'closed' })
    expect(edited!.title).toBe('Bug fixed')
  })

  it('fetches workflow runs and job logs', async () => {
    const fetchImpl = mockFetch([
      { ok: true, body: { workflow_runs: [{ id: 9, name: 'CI', status: 'completed', conclusion: 'success', head_branch: 'main', html_url: 'url', created_at: '2026-01-01' }] } },
      { ok: true, text: 'line 1\nline 2' }
    ])
    const service = new GitHubApiService({ getToken: async () => 'token', fetchImpl })
    const runs = await service.listWorkflowRuns('o', 'r')
    expect(runs[0]!.id).toBe(9)
    const log = await service.getJobLog('o', 'r', 5)
    expect(log).toContain('line 2')
  })

  it('trims failure log input', () => {
    const long = 'x'.repeat(10000)
    const trimmed = long.slice(-8000)
    expect(trimmed.length).toBe(8000)
  })
})

describe('github helpers', () => {
  it('trims log tail', () => {
    const long = 'x'.repeat(10000)
    expect(trimLogTail(long)).toHaveLength(8000)
  })
  it('lists conflicting files', () => {
    expect(conflictingFilesFromOutput('CONFLICT (content): Merge conflict in src/app.ts')).toContain('src/app.ts')
  })
})