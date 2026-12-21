/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useState } from 'react'
import { parseGitHubRemote } from '@shared/git'
import { trimLogTail } from '@shared/github-api'
import { parseConflictHunks, resolveConflictFile } from '@shared/conflict-merge'
import type { GitCommit, GitSnapshot } from '@shared/contracts'
import './github.css'

interface Props {
  folderPath: string | null
  settings: { editorTheme?: string }
}

type Tab = 'pulls' | 'issues' | 'actions' | 'branches' | 'stash' | 'conflicts'

export function GitHubProPanel({ folderPath }: Props) {
  const [tab, setTab] = useState<Tab>('pulls')
  const [snapshot, setSnapshot] = useState<GitSnapshot | null>(null)
  const [owner, setOwner] = useState('')
  const [repo, setRepo] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const refreshSnapshot = async () => {
    if (!folderPath) return
    const next = await window.cometflow.git.snapshot()
    setSnapshot(next)
    const remote = next?.repo?.remoteUrl ?? ''
    const parsed = parseGitHubRemote(remote)
    if (parsed) { setOwner(parsed.owner); setRepo(parsed.repo) }
  }

  useEffect(() => { void refreshSnapshot() }, [folderPath]) // eslint-disable-line react-hooks/exhaustive-deps

  const run = async (fn: () => Promise<void>) => {
    setLoading(true); setError('')
    try { await fn() } catch (e) { setError(e instanceof Error ? e.message : String(e)) }
    finally { setLoading(false) }
  }

  return (
    <section className="panel">
      <h2>GitHub</h2>
      <div className="panel__toolbar">
        {(['pulls','issues','actions','branches','stash','conflicts'] as Tab[]).map((item) => (
          <button key={item} type="button" onClick={() => setTab(item)}>{item}</button>
        ))}
      </div>
      {loading && <p>Loading…</p>}
      {error && <p className="field__error">{error}</p>}
      {!owner && <p className="field__help">Open a folder with a GitHub remote to use these tools.</p>}
      {tab === 'pulls' && <PullsTab owner={owner} repo={repo} run={run} />}
      {tab === 'issues' && <IssuesTab owner={owner} repo={repo} run={run} />}
      {tab === 'actions' && <ActionsTab owner={owner} repo={repo} run={run} />}
      {tab === 'branches' && <BranchesTab snapshot={snapshot} run={run} refreshSnapshot={refreshSnapshot} />}
      {tab === 'stash' && <StashTab run={run} />}
      {tab === 'conflicts' && <ConflictsTab snapshot={snapshot} run={run} refreshSnapshot={refreshSnapshot} />}
    </section>
  )
}

function PullsTab({ owner, repo, run }: { owner: string; repo: string; run: (fn: () => Promise<void>) => Promise<void> }) {
  const [state, setState] = useState<'open' | 'closed'>('open')
  const [pulls, setPulls] = useState<any[]>([])
  const [selected, setSelected] = useState<number | null>(null)
  const [detail, setDetail] = useState<any>(null)
  const [files, setFiles] = useState<any[]>([])
  const [comments, setComments] = useState<any[]>([])
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [base, setBase] = useState('main')
  const [head, setHead] = useState('')
  const [draft, setDraft] = useState(false)
  const [reviewBody, setReviewBody] = useState('')
  const [commentPath, setCommentPath] = useState('')
  const [commentLine, setCommentLine] = useState(1)
  const [commentBody, setCommentBody] = useState('')
  const [aiDraft, setAiDraft] = useState('')

  const load = () => run(async () => {
    const list = await window.cometflow.githubApi.listPulls(owner, repo, state)
    setPulls(list)
  })

  useEffect(() => { if (owner && repo) void load() }, [owner, repo, state]) // eslint-disable-line react-hooks/exhaustive-deps

  const openPull = (number: number) => run(async () => {
    setSelected(number)
    const [pr, prFiles, prComments] = await Promise.all([
      window.cometflow.githubApi.getPull(owner, repo, number),
      window.cometflow.githubApi.listPullFiles(owner, repo, number),
      window.cometflow.githubApi.listPullComments(owner, repo, number)
    ])
    setDetail(pr)
    setFiles(prFiles)
    setComments(prComments)
  })

  const createPull = () => run(async () => {
    await window.cometflow.githubApi.createPull(owner, repo, { title, body, base, head, draft })
    setTitle(''); setBody(''); setHead('')
    await load()
  })

  const submitReview = (event: 'APPROVE' | 'COMMENT' | 'REQUEST_CHANGES') => run(async () => {
    if (!selected) return
    if (!window.confirm(`Submit review on PR #${selected}?`)) return
    await window.cometflow.githubApi.submitReview(owner, repo, selected, event, reviewBody)
    await openPull(selected)
  })

  const addComment = () => run(async () => {
    if (!selected) return
    await window.cometflow.githubApi.createReviewComment(owner, repo, selected, { body: commentBody, path: commentPath, line: commentLine })
    setCommentBody('')
    await openPull(selected)
  })

  const runAi = async (prompt: string) => {
    let text = ''
    const requestId = crypto.randomUUID()
    const off = window.cometflow.chat.onEvent((event: any) => {
      if (event.requestId !== requestId) return
      if (event.type === 'delta') text += event.content ?? ''
      if (event.type === 'done') setAiDraft(text)
    })
    await window.cometflow.chat.start({ requestId, messages: [{ role: 'user', content: prompt }], model: '' })
    off()
  }

  return (
    <div>
      <div className="panel__toolbar">
        <select value={state} onChange={(e) => setState(e.target.value as 'open' | 'closed')}>
          <option value="open">Open</option>
          <option value="closed">Closed</option>
        </select>
        <button type="button" onClick={() => void load()}>Refresh</button>
      </div>
      {pulls.map((pr) => (
        <button key={pr.number} type="button" onClick={() => void openPull(pr.number)}>
          #{pr.number} {pr.title} by {pr.user}
        </button>
      ))}
      {pulls.length === 0 && <p>No pull requests.</p>}
      {selected && detail && (
        <div>
          <h3>#{detail.number} {detail.title}</h3>
          <p>{detail.body}</p>
          <h4>Files</h4>
          {files.map((file) => (
            <details key={file.filename}>
              <summary>{file.filename} (+{file.additions} -{file.deletions})</summary>
              <pre className="test-output">{file.patch ?? 'No patch'}</pre>
            </details>
          ))}
          <h4>Review comments</h4>
          {comments.map((comment) => <p key={comment.id}>{comment.user}: {comment.body}</p>)}
          <div className="panel__toolbar">
            <input value={commentPath} onChange={(e) => setCommentPath(e.target.value)} placeholder="path" />
            <input type="number" value={commentLine} onChange={(e) => setCommentLine(Number(e.target.value))} />
            <input value={commentBody} onChange={(e) => setCommentBody(e.target.value)} placeholder="comment" />
            <button type="button" onClick={() => void addComment()}>Add comment</button>
          </div>
          <textarea value={reviewBody} onChange={(e) => setReviewBody(e.target.value)} placeholder="Review body" />
          <div className="panel__toolbar">
            <button type="button" onClick={() => void submitReview('APPROVE')}>Approve</button>
            <button type="button" onClick={() => void submitReview('COMMENT')}>Comment</button>
            <button type="button" onClick={() => void submitReview('REQUEST_CHANGES')}>Request changes</button>
          </div>
        </div>
      )}
      <h3>Create pull request</h3>
      <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title" />
      <textarea value={body} onChange={(e) => setBody(e.target.value)} placeholder="Body" />
      <input value={base} onChange={(e) => setBase(e.target.value)} placeholder="Base" />
      <input value={head} onChange={(e) => setHead(e.target.value)} placeholder="Head" />
      <label><input type="checkbox" checked={draft} onChange={(e) => setDraft(e.target.checked)} /> Draft</label>
      <button type="button" onClick={() => void createPull()}>Create</button>
      <h3>AI helpers</h3>
      <div className="panel__toolbar">
        <button type="button" onClick={() => void runAi('Generate a commit message from the staged diff.')}>Commit message</button>
        <button type="button" onClick={() => void runAi('Generate a pull request description from the branch diff.')}>PR description</button>
        <button type="button" onClick={() => void runAi('Review the changed files and list findings by file and line.')}>AI review</button>
      </div>
      <textarea value={aiDraft} onChange={(e) => setAiDraft(e.target.value)} />
    </div>
  )
}

function IssuesTab({ owner, repo, run }: { owner: string; repo: string; run: (fn: () => Promise<void>) => Promise<void> }) {
  const [state, setState] = useState<'open' | 'closed'>('open')
  const [assigned, setAssigned] = useState(false)
  const [label, setLabel] = useState('')
  const [issues, setIssues] = useState<any[]>([])
  const [selected, setSelected] = useState<number | null>(null)
  const [detail, setDetail] = useState<any>(null)
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [labels, setLabels] = useState('')
  const [assignees, setAssignees] = useState('')
  const [user, setUser] = useState('')

  useEffect(() => { void window.cometflow.github.status().then((s: any) => setUser(s?.user?.login ?? '')) }, [])

  const load = () => run(async () => {
    const filters: any = { state }
    if (assigned && user) filters.assignee = user
    if (label) filters.labels = [label]
    const list = await window.cometflow.githubApi.listIssues(owner, repo, filters)
    setIssues(list)
  })

  useEffect(() => { if (owner && repo) void load() }, [owner, repo, state, assigned, label]) // eslint-disable-line react-hooks/exhaustive-deps

  const openIssue = (number: number) => run(async () => {
    setSelected(number)
    const issue = await window.cometflow.githubApi.getIssue(owner, repo, number) as any
    setDetail(issue)
    setTitle(issue.title); setBody(issue.body ?? ''); setLabels((issue.labels ?? []).join(', ')); setAssignees((issue.assignees ?? []).join(', '))
  })

  const createIssue = () => run(async () => {
    await window.cometflow.githubApi.createIssue(owner, repo, { title, body, labels: labels.split(',').map((s) => s.trim()).filter(Boolean), assignees: assignees.split(',').map((s) => s.trim()).filter(Boolean) })
    setTitle(''); setBody(''); setLabels(''); setAssignees('')
    await load()
  })

  const updateIssue = () => run(async () => {
    if (!selected) return
    await window.cometflow.githubApi.updateIssue(owner, repo, selected, { title, body, labels: labels.split(',').map((s) => s.trim()).filter(Boolean), assignees: assignees.split(',').map((s) => s.trim()).filter(Boolean) })
    await openIssue(selected)
    await load()
  })

  const sendToAgent = () => {
    if (!detail) return
    void window.cometflow.agent.run({ task: `${detail.title}\n\n${detail.body ?? ''}`, issueNumber: detail.number } as any)
  }

  return (
    <div>
      <div className="panel__toolbar">
        <select value={state} onChange={(e) => setState(e.target.value as 'open' | 'closed')}>
          <option value="open">Open</option>
          <option value="closed">Closed</option>
        </select>
        <label><input type="checkbox" checked={assigned} onChange={(e) => setAssigned(e.target.checked)} /> Assigned to me</label>
        <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Label" />
        <button type="button" onClick={() => void load()}>Refresh</button>
      </div>
      {issues.map((issue) => (
        <button key={issue.number} type="button" onClick={() => void openIssue(issue.number)}>
          #{issue.number} {issue.title}
        </button>
      ))}
      {issues.length === 0 && <p>No issues.</p>}
      {selected && detail && (
        <div>
          <h3>#{detail.number} {detail.title}</h3>
          <input value={title} onChange={(e) => setTitle(e.target.value)} />
          <textarea value={body} onChange={(e) => setBody(e.target.value)} />
          <input value={labels} onChange={(e) => setLabels(e.target.value)} placeholder="labels" />
          <input value={assignees} onChange={(e) => setAssignees(e.target.value)} placeholder="assignees" />
          <div className="panel__toolbar">
            <button type="button" onClick={() => void updateIssue()}>Save</button>
            <button type="button" onClick={() => void sendToAgent()}>Send to agent</button>
          </div>
        </div>
      )}
      <h3>Create issue</h3>
      <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title" />
      <textarea value={body} onChange={(e) => setBody(e.target.value)} placeholder="Body" />
      <input value={labels} onChange={(e) => setLabels(e.target.value)} placeholder="Labels" />
      <input value={assignees} onChange={(e) => setAssignees(e.target.value)} placeholder="Assignees" />
      <button type="button" onClick={() => void createIssue()}>Create</button>
    </div>
  )
}

function ActionsTab({ owner, repo, run }: { owner: string; repo: string; run: (fn: () => Promise<void>) => Promise<void> }) {
  const [runs, setRuns] = useState<any[]>([])
  const [selectedRun, setSelectedRun] = useState<number | null>(null)
  const [jobs, setJobs] = useState<any[]>([])
  const [selectedJob, setSelectedJob] = useState<number | null>(null)
  const [log, setLog] = useState('')
  const [aiAnswer, setAiAnswer] = useState('')

  const loadRuns = () => run(async () => {
    const list = await window.cometflow.githubApi.listRuns(owner, repo)
    setRuns(list)
  })

  useEffect(() => { if (owner && repo) void loadRuns() }, [owner, repo]) // eslint-disable-line react-hooks/exhaustive-deps

  const openRun = (id: number) => run(async () => {
    setSelectedRun(id)
    const jobList = await window.cometflow.githubApi.listJobs(owner, repo, id)
    setJobs(jobList)
    setSelectedJob(null); setLog('')
  })

  const openJob = (id: number) => run(async () => {
    setSelectedJob(id)
    const text = await window.cometflow.githubApi.getJobLog(owner, repo, id)
    setLog(text)
  })

  const explain = async () => {
    const trimmed = trimLogTail(log)
    let answer = ''
    const requestId = crypto.randomUUID()
    const off = window.cometflow.chat.onEvent((event: any) => {
      if (event.requestId !== requestId) return
      if (event.type === 'delta') answer += event.content ?? ''
      if (event.type === 'done') setAiAnswer(answer)
    })
    await window.cometflow.chat.start({ requestId, messages: [{ role: 'user', content: `Explain this CI failure and suggest a fix:\n${trimmed}` }], model: '' })
    off()
  }

  return (
    <div>
      <button type="button" onClick={() => void loadRuns()}>Refresh</button>
      {runs.map((runItem) => (
        <button key={runItem.id} type="button" onClick={() => void openRun(runItem.id)}>
          {runItem.name} - {runItem.status} {runItem.conclusion ?? ''}
        </button>
      ))}
      {runs.length === 0 && <p>No workflow runs.</p>}
      {selectedRun && (
        <div>
          <h3>Jobs</h3>
          {jobs.map((job) => (
            <button key={job.id} type="button" onClick={() => void openJob(job.id)}>
              {job.name} - {job.status} {job.conclusion ?? ''}
            </button>
          ))}
          {selectedJob && (
            <div>
              <div className="panel__toolbar">
                <button type="button" onClick={() => void navigator.clipboard.writeText(log)}>Copy log</button>
                <button type="button" onClick={() => void explain()}>Explain failure</button>
              </div>
              <pre className="test-output">{log}</pre>
              {aiAnswer && <pre className="test-output">{aiAnswer}</pre>}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function BranchesTab({ snapshot, run, refreshSnapshot }: any) {
  const [base, setBase] = useState('main')
  const [target, setTarget] = useState('HEAD')
  const [compare, setCompare] = useState<any>(null)
  const [branchName, setBranchName] = useState('')
  const [switchName, setSwitchName] = useState('')

  const doCompare = () => run(async () => {
    const result = await window.cometflow.git.branchCompare(base, target)
    setCompare(result)
  })

  const createBranch = () => run(async () => {
    await window.cometflow.git.createBranch(branchName)
    setBranchName('')
    await refreshSnapshot()
  })

  const switchBranch = () => run(async () => {
    const snap = await window.cometflow.git.snapshot()
    const dirty = (snap?.changes ?? []).some((c: any) => !c.staged || c.kind === 'conflicted')
    if (dirty && !window.confirm('The tree is not clean. Switch anyway?')) return
    await window.cometflow.git.switchBranch(switchName)
    await refreshSnapshot()
  })

  const cherryPick = (hash: string) => run(async () => {
    if (!window.confirm(`Cherry-pick ${hash}?`)) return
    await window.cometflow.git.cherryPick(hash)
    await refreshSnapshot()
  })

  return (
    <div>
      <h3>Branch compare</h3>
      <div className="panel__toolbar">
        <input value={base} onChange={(e) => setBase(e.target.value)} placeholder="Base" />
        <input value={target} onChange={(e) => setTarget(e.target.value)} placeholder="Target" />
        <button type="button" onClick={() => void doCompare()}>Compare</button>
      </div>
      {compare && (
        <div>
          <p>Ahead: {compare.ahead} Behind: {compare.behind}</p>
          <h4>Ahead commits</h4>
          {compare.aheadCommits.map((c: GitCommit) => <p key={c.hash}>{c.hash.slice(0,7)} {c.subject}</p>)}
          <h4>Behind commits</h4>
          {compare.behindCommits.map((c: GitCommit) => <p key={c.hash}>{c.hash.slice(0,7)} {c.subject}</p>)}
        </div>
      )}
      <h3>Create branch</h3>
      <input value={branchName} onChange={(e) => setBranchName(e.target.value)} placeholder="Branch name" />
      <button type="button" onClick={() => void createBranch()}>Create from HEAD</button>
      <h3>Switch branch</h3>
      <input value={switchName} onChange={(e) => setSwitchName(e.target.value)} placeholder="Branch name" />
      <button type="button" onClick={() => void switchBranch()}>Switch</button>
      <h3>Commit graph</h3>
      {(snapshot?.history ?? []).map((c: GitCommit) => (
        <div key={c.hash} className="panel__toolbar">
          <span>{c.hash.slice(0,7)}</span>
          <span>{c.subject}</span>

          <button type="button" onClick={() => void cherryPick(c.hash)}>Cherry-pick</button>
        </div>
      ))}
    </div>
  )
}

function StashTab({ run }: any) {
  const [stashes, setStashes] = useState<string[]>([])
  const [message, setMessage] = useState('')

  const load = () => run(async () => {
    const list = await window.cometflow.git.stashList()
    setStashes(list)
  })

  useEffect(() => { void load() }, []) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div>
      <div className="panel__toolbar">
        <input value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Stash message" />
        <button type="button" onClick={() => run(async () => { await window.cometflow.git.stashPush(message); setMessage(''); await load() })}>Push</button>
        <button type="button" onClick={() => void load()}>Refresh</button>
      </div>
      {stashes.map((stash, index) => (
        <div key={index} className="panel__toolbar">
          <span>{stash}</span>
          <button type="button" onClick={() => run(async () => { await window.cometflow.git.stashPop(index); await load() })}>Pop</button>
          <button type="button" onClick={() => run(async () => { await window.cometflow.git.stashDrop(index); await load() })}>Drop</button>
        </div>
      ))}
      {stashes.length === 0 && <p>No stashes.</p>}
    </div>
  )
}

function ConflictsTab({ snapshot, run, refreshSnapshot }: any) {
  const conflicts = (snapshot?.changes ?? []).filter((c: any) => c.kind === 'conflicted')
  const [selected, setSelected] = useState<string | null>(null)
  const [versions, setVersions] = useState<{ base: string; ours: string; theirs: string; result: string } | null>(null)
  const [choices, setChoices] = useState<Array<'ours' | 'theirs' | 'both'>>([])
  const [result, setResult] = useState('')

  const loadFile = (path: string) => run(async () => {
    setSelected(path)
    const v = await window.cometflow.git.conflictVersions(path)
    setVersions(v)
    setResult(v.result || v.ours)
    const hunks = parseConflictHunks(v.result || v.ours || '')
    setChoices(hunks.map(() => 'ours'))
  })

  const save = () => run(async () => {
    if (!selected) return
    const merged = result || resolveConflictFile(versions?.result || versions?.ours || '', choices)
    await window.cometflow.git.resolveConflict(selected, merged)
    await refreshSnapshot()
  })

  const continueMerge = () => run(async () => {
    await window.cometflow.git.continueMerge()
    await refreshSnapshot()
  })

  const abortMerge = () => run(async () => {
    if (!window.confirm('Abort the merge?')) return
    await window.cometflow.git.abortMerge()
    await refreshSnapshot()
  })

  return (
    <div>
      {conflicts.length === 0 && <p>No conflicts. {snapshot?.repo?.mergeInProgress ? 'Merge in progress.' : ''}</p>}
      {conflicts.map((change: any) => (
        <button key={change.path} type="button" onClick={() => void loadFile(change.path)}>
          {change.path}
        </button>
      ))}
      {selected && versions && (
        <div>
          <h3>{selected}</h3>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
            <div><h4>Ours</h4><pre className="test-output">{versions.ours}</pre></div>
            <div><h4>Theirs</h4><pre className="test-output">{versions.theirs}</pre></div>
            <div><h4>Result</h4><textarea value={result} onChange={(e) => setResult(e.target.value)} /></div>
          </div>
          <div className="panel__toolbar">
            {parseConflictHunks(versions.result || versions.ours).map((_, index) => (
              <span key={index}>
                Hunk {index + 1}:
                <button type="button" onClick={() => setChoices((prev) => { const next = [...prev]; next[index] = 'ours'; return next })}>Ours</button>
                <button type="button" onClick={() => setChoices((prev) => { const next = [...prev]; next[index] = 'theirs'; return next })}>Theirs</button>
                <button type="button" onClick={() => setChoices((prev) => { const next = [...prev]; next[index] = 'both'; return next })}>Both</button>
              </span>
            ))}
          </div>
          <div className="panel__toolbar">
            <button type="button" onClick={() => void save()}>Save resolved</button>
            <button type="button" onClick={() => void continueMerge()}>Continue merge</button>
            <button type="button" onClick={() => void abortMerge()}>Abort merge</button>
          </div>
        </div>
      )}
    </div>
  )
}