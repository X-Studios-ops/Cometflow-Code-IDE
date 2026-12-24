import { fetchWithTimeout } from '../util/timeout'
import type {
  GitHubIssue,
  GitHubPullRequest,
  GitHubPullRequestFile,
  GitHubReviewComment,
  GitHubWorkflowJob,
  GitHubWorkflowRun
} from '@shared/github-api'
import {
  buildReviewCommentBody,
  buildReviewSubmission,
  parseIssues,
  parsePullRequestFiles,
  parsePullRequests,
  parseReviewComments,
  parseWorkflowJobs,
  parseWorkflowRuns
} from '@shared/github-api'

export interface GitHubApiOptions {
  getToken: () => Promise<string | null>
  fetchImpl?: typeof fetch
  fetchTimeoutMs?: number
}

export class GitHubApiError extends Error {
  status: number
  resetAt: string | null
  constructor(message: string, status: number, resetAt: string | null = null) {
    super(message)
    this.status = status
    this.resetAt = resetAt
  }
}

export class GitHubApiService {
  private readonly getToken: () => Promise<string | null>
  private readonly fetchImpl: typeof fetch
  private readonly fetchTimeoutMs: number

  constructor(options: GitHubApiOptions) {
    this.getToken = options.getToken
    this.fetchImpl = options.fetchImpl ?? fetch
    this.fetchTimeoutMs = options.fetchTimeoutMs ?? 15_000
  }

  private async request(path: string, init: RequestInit = {}): Promise<unknown> {
    const token = await this.getToken()
    if (!token) throw new GitHubApiError('Sign in to GitHub first.', 401, null)
    const response = await fetchWithTimeout(this.fetchImpl, `https://api.github.com${path}`, {
      ...init,
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'User-Agent': 'Cometflow-IDE',
        ...(init.headers ?? {})
      }
    }, this.fetchTimeoutMs)
    if (!response.ok) {
      const resetHeader = response.headers.get('x-ratelimit-reset')
      const resetAt = resetHeader ? new Date(Number(resetHeader) * 1000).toISOString() : null
      let message = response.statusText
      try {
        const body = await response.json() as { message?: string }
        if (typeof body.message === 'string') message = body.message
      } catch { /* ignore */ }
      if (response.status === 403 && resetAt) {
        message = `${message} Rate limit resets at ${resetAt}.`
      }
      throw new GitHubApiError(message, response.status, resetAt)
    }
    if (response.status === 204) return null
    return response.json()
  }

  async listPullRequests(owner: string, repo: string, state: 'open' | 'closed' | 'all' = 'open'): Promise<GitHubPullRequest[]> {
    const payload = await this.request(`/repos/${owner}/${repo}/pulls?state=${state}&per_page=50`)
    return parsePullRequests(payload)
  }

  async getPullRequest(owner: string, repo: string, number: number): Promise<GitHubPullRequest> {
    const payload = await this.request(`/repos/${owner}/${repo}/pulls/${number}`)
    return parsePullRequests([payload])[0] ?? (payload as GitHubPullRequest)
  }

  async listPullRequestFiles(owner: string, repo: string, number: number): Promise<GitHubPullRequestFile[]> {
    const payload = await this.request(`/repos/${owner}/${repo}/pulls/${number}/files?per_page=100`)
    return parsePullRequestFiles(payload)
  }

  async listReviewComments(owner: string, repo: string, number: number): Promise<GitHubReviewComment[]> {
    const payload = await this.request(`/repos/${owner}/${repo}/pulls/${number}/comments?per_page=100`)
    return parseReviewComments(payload)
  }

  async createPullRequest(owner: string, repo: string, input: { title: string; body: string; head: string; base: string; draft?: boolean }): Promise<GitHubPullRequest> {
    const payload = await this.request(`/repos/${owner}/${repo}/pulls`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input)
    })
    return parsePullRequests([payload])[0] ?? (payload as GitHubPullRequest)
  }

  async createReviewComment(owner: string, repo: string, number: number, input: { body: string; path: string; line: number }): Promise<void> {
    await this.request(`/repos/${owner}/${repo}/pulls/${number}/comments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(buildReviewCommentBody(input.body, input.path, input.line))
    })
  }

  async submitReview(owner: string, repo: string, number: number, event: 'APPROVE' | 'COMMENT' | 'REQUEST_CHANGES', body: string): Promise<void> {
    await this.request(`/repos/${owner}/${repo}/pulls/${number}/reviews`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(buildReviewSubmission(event, body))
    })
  }

  async listIssues(owner: string, repo: string, filters: { state?: 'open' | 'closed' | 'all'; assignee?: string; labels?: string[] } = {}): Promise<GitHubIssue[]> {
    const params = new URLSearchParams({ state: filters.state ?? 'open', per_page: '50' })
    if (filters.assignee) params.set('assignee', filters.assignee)
    if (filters.labels?.length) params.set('labels', filters.labels.join(','))
    const payload = await this.request(`/repos/${owner}/${repo}/issues?${params.toString()}`)
    return parseIssues(payload)
  }

  async getIssue(owner: string, repo: string, number: number): Promise<GitHubIssue> {
    const payload = await this.request(`/repos/${owner}/${repo}/issues/${number}`)
    return parseIssues([payload])[0] ?? (payload as GitHubIssue)
  }

  async createIssue(owner: string, repo: string, input: { title: string; body?: string; labels?: string[]; assignees?: string[] }): Promise<GitHubIssue> {
    const payload = await this.request(`/repos/${owner}/${repo}/issues`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input)
    })
    return parseIssues([payload])[0] ?? (payload as GitHubIssue)
  }

  async updateIssue(owner: string, repo: string, number: number, input: { title?: string; body?: string; labels?: string[]; assignees?: string[]; state?: 'open' | 'closed' }): Promise<GitHubIssue> {
    const payload = await this.request(`/repos/${owner}/${repo}/issues/${number}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input)
    })
    return parseIssues([payload])[0] ?? (payload as GitHubIssue)
  }

  async listWorkflowRuns(owner: string, repo: string, branch?: string): Promise<GitHubWorkflowRun[]> {
    const query = branch ? `?branch=${encodeURIComponent(branch)}&per_page=50` : '?per_page=50'
    const payload = await this.request(`/repos/${owner}/${repo}/actions/runs${query}`)
    return parseWorkflowRuns(payload)
  }

  async getWorkflowRun(owner: string, repo: string, runId: number): Promise<GitHubWorkflowRun> {
    const payload = await this.request(`/repos/${owner}/${repo}/actions/runs/${runId}`)
    return parseWorkflowRuns([payload])[0] ?? (payload as GitHubWorkflowRun)
  }

  async listWorkflowJobs(owner: string, repo: string, runId: number): Promise<GitHubWorkflowJob[]> {
    const payload = await this.request(`/repos/${owner}/${repo}/actions/runs/${runId}/jobs?per_page=100`)
    return parseWorkflowJobs(payload)
  }

  async getJobLog(owner: string, repo: string, jobId: number): Promise<string> {
    const token = await this.getToken()
    if (!token) throw new GitHubApiError('Sign in to GitHub first.', 401, null)
    const response = await fetchWithTimeout(this.fetchImpl, `https://api.github.com/repos/${owner}/${repo}/actions/jobs/${jobId}/logs`, {
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'User-Agent': 'Cometflow-IDE'
      }
    }, this.fetchTimeoutMs)
    if (!response.ok) {
      const resetHeader = response.headers.get('x-ratelimit-reset')
      const resetAt = resetHeader ? new Date(Number(resetHeader) * 1000).toISOString() : null
      throw new GitHubApiError(response.statusText, response.status, resetAt)
    }
    return response.text()
  }
}