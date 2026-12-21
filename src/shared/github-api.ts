export interface GitHubPullRequest {
  number: number
  title: string
  state: string
  draft: boolean
  user: string
  base: string
  head: string
  body: string | null
  htmlUrl: string
}

export interface GitHubPullRequestFile {
  filename: string
  status: string
  additions: number
  deletions: number
  patch: string | null
}

export interface GitHubReviewComment {
  id: number
  user: string
  body: string
  path: string | null
  line: number | null
  createdAt: string
}

export interface GitHubIssue {
  number: number
  title: string
  state: string
  user: string
  body: string | null
  labels: string[]
  assignees: string[]
  htmlUrl: string
}

export interface GitHubWorkflowRun {
  id: number
  name: string
  status: string
  conclusion: string | null
  headBranch: string
  htmlUrl: string
  createdAt: string
}

export interface GitHubWorkflowJob {
  id: number
  name: string
  status: string
  conclusion: string | null
  steps: { name: string; status: string; conclusion: string | null; number: number }[]
}

export function parsePullRequests(payload: unknown): GitHubPullRequest[] {
  if (!Array.isArray(payload)) return []
  return payload.map((item) => {
    const record = item as Record<string, unknown>
    const user = isRecord(record.user) ? String(record.user.login ?? '') : ''
    const base = isRecord(record.base) ? String(record.base.ref ?? '') : ''
    const head = isRecord(record.head) ? String(record.head.ref ?? '') : ''
    return {
      number: Number(record.number ?? 0),
      title: String(record.title ?? ''),
      state: String(record.state ?? ''),
      draft: Boolean(record.draft),
      user,
      base,
      head,
      body: record.body === null ? null : String(record.body ?? ''),
      htmlUrl: String(record.html_url ?? '')
    }
  })
}

export function parsePullRequestFiles(payload: unknown): GitHubPullRequestFile[] {
  if (!Array.isArray(payload)) return []
  return payload.map((item) => {
    const record = item as Record<string, unknown>
    return {
      filename: String(record.filename ?? ''),
      status: String(record.status ?? ''),
      additions: Number(record.additions ?? 0),
      deletions: Number(record.deletions ?? 0),
      patch: record.patch === undefined ? null : String(record.patch)
    }
  })
}

export function parseReviewComments(payload: unknown): GitHubReviewComment[] {
  if (!Array.isArray(payload)) return []
  return payload.map((item) => {
    const record = item as Record<string, unknown>
    const user = isRecord(record.user) ? String(record.user.login ?? '') : ''
    return {
      id: Number(record.id ?? 0),
      user,
      body: String(record.body ?? ''),
      path: record.path === null ? null : String(record.path ?? ''),
      line: record.line === null ? null : Number(record.line ?? 0),
      createdAt: String(record.created_at ?? '')
    }
  })
}

export function parseIssues(payload: unknown): GitHubIssue[] {
  if (!Array.isArray(payload)) return []
  return payload
    .filter((item) => !isRecord(item) || !isRecord((item as Record<string, unknown>).pull_request))
    .map((item) => {
      const record = item as Record<string, unknown>
      const user = isRecord(record.user) ? String(record.user.login ?? '') : ''
      const labels = Array.isArray(record.labels) ? record.labels.map((label) => isRecord(label) ? String(label.name ?? '') : String(label)) : []
      const assignees = Array.isArray(record.assignees) ? record.assignees.map((assignee) => isRecord(assignee) ? String(assignee.login ?? '') : String(assignee)) : []
      return {
        number: Number(record.number ?? 0),
        title: String(record.title ?? ''),
        state: String(record.state ?? ''),
        user,
        body: record.body === null ? null : String(record.body ?? ''),
        labels,
        assignees,
        htmlUrl: String(record.html_url ?? '')
      }
    })
}

export function parseWorkflowRuns(payload: unknown): GitHubWorkflowRun[] {
  const items = isRecord(payload) && Array.isArray(payload.workflow_runs) ? payload.workflow_runs : Array.isArray(payload) ? payload : []
  return items.map((item) => {
    const record = item as Record<string, unknown>
    return {
      id: Number(record.id ?? 0),
      name: String(record.name ?? ''),
      status: String(record.status ?? ''),
      conclusion: record.conclusion === null ? null : String(record.conclusion ?? ''),
      headBranch: String(record.head_branch ?? ''),
      htmlUrl: String(record.html_url ?? ''),
      createdAt: String(record.created_at ?? '')
    }
  })
}

export function parseWorkflowJobs(payload: unknown): GitHubWorkflowJob[] {
  const items = isRecord(payload) && Array.isArray(payload.jobs) ? payload.jobs : Array.isArray(payload) ? payload : []
  return items.map((item) => {
    const record = item as Record<string, unknown>
    const steps = Array.isArray(record.steps) ? record.steps.map((step) => {
      const stepRecord = step as Record<string, unknown>
      return {
        name: String(stepRecord.name ?? ''),
        status: String(stepRecord.status ?? ''),
        conclusion: stepRecord.conclusion === null ? null : String(stepRecord.conclusion ?? ''),
        number: Number(stepRecord.number ?? 0)
      }
    }) : []
    return {
      id: Number(record.id ?? 0),
      name: String(record.name ?? ''),
      status: String(record.status ?? ''),
      conclusion: record.conclusion === null ? null : String(record.conclusion ?? ''),
      steps
    }
  })
}

export function trimLogTail(log: string, maxChars = 8000): string {
  if (log.length <= maxChars) return log
  return log.slice(log.length - maxChars)
}

export function buildReviewCommentBody(body: string, path: string, line: number): Record<string, unknown> {
  return { body, path, line }
}

export function buildReviewSubmission(event: 'APPROVE' | 'COMMENT' | 'REQUEST_CHANGES', body: string): Record<string, unknown> {
  return { event, body }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}