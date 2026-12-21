import { useEffect, useRef, useState } from 'react'
import { Bot, Check, FilePlus, RefreshCw, Undo2, X } from 'lucide-react'
import type { AgentApplyResult, AgentEvent, AgentFileDiff, AgentPlan, AgentRunRequest } from '@shared/agent'
import { userMessageFromError } from '@shared/errors'
import './agent.css'

interface AgentPanelProps {
  folderPath: string | null
  openFilePath: string | null
  settingsModel: string | null
  onFilesChanged?: (paths: string[]) => void
}

type AgentStatus = 'idle' | 'thinking' | 'reading' | 'ready' | 'applying' | 'done' | 'error'

export function AgentPanel({ folderPath, openFilePath, settingsModel, onFilesChanged }: AgentPanelProps) {
  const [prompt, setPrompt] = useState('')
  const [scope, setScope] = useState<'project' | 'folder' | 'file'>('project')
  const [status, setStatus] = useState<AgentStatus>('idle')
  const [error, setError] = useState<string | null>(null)
  const [retryable, setRetryable] = useState(false)
  const [plan, setPlan] = useState<AgentPlan | null>(null)
  const [diffs, setDiffs] = useState<AgentFileDiff[]>([])
  const [approved, setApproved] = useState<Record<string, boolean>>({})
  const [summary, setSummary] = useState<string | null>(null)
  const [applyResult, setApplyResult] = useState<AgentApplyResult | null>(null)
  const requestIdRef = useRef<string | null>(null)

  useEffect(() => {
    return window.cometflow.agent.onEvent((event: AgentEvent) => {
      if (event.requestId !== requestIdRef.current) return
      if (event.type === 'status') {
        setStatus(event.status === 'error' ? 'error' : (event.status as AgentStatus))
        return
      }
      if (event.type === 'plan') {
        setPlan(event.plan)
        setDiffs(event.diffs)
        const nextApproved: Record<string, boolean> = {}
        for (const diff of event.diffs) nextApproved[diff.path] = true
        setApproved(nextApproved)
        setError(null)
        setRetryable(false)
        return
      }
      if (event.type === 'error') {
        setStatus('error')
        setError(event.message)
        setRetryable(Boolean(event.retryable))
      }
    })
  }, [])

  const run = async (): Promise<void> => {
    if (!folderPath) {
      setError('Open a folder first.')
      return
    }
    if (!settingsModel) {
      setError('Choose a model first.')
      return
    }
    if (prompt.trim().length === 0) {
      setError('Enter a task for the agent.')
      return
    }

    const nextRequestId = crypto.randomUUID()
    requestIdRef.current = nextRequestId
    setStatus('thinking')
    setError(null)
    setRetryable(false)
    setPlan(null)
    setDiffs([])
    setApplyResult(null)
    setSummary(null)

    const request: AgentRunRequest = {
      requestId: nextRequestId,
      prompt: prompt.trim(),
      scope,
      scopePath: scope === 'folder' ? '' : scope === 'file' ? openFilePath : null,
      openFilePath
    }

    try {
      await window.cometflow.agent.run(request)
    } catch (caught) {
      setStatus('error')
      setError(userMessageFromError(caught))
    }
  }

  const cancel = async (): Promise<void> => {
    if (requestIdRef.current) {
      await window.cometflow.agent.cancel(requestIdRef.current).catch(() => undefined)
    }
    setStatus('idle')
  }

  const applyApproved = async (): Promise<void> => {
    if (!plan) return
    const approvedPaths = diffs.filter((diff) => approved[diff.path]).map((diff) => diff.path)
    if (approvedPaths.length === 0) {
      setError('Choose at least one file to apply.')
      return
    }
    setStatus('applying')
    setError(null)
    try {
      const result = await window.cometflow.agent.apply({
        requestId: crypto.randomUUID(),
        plan,
        approvedPaths
      })
      setApplyResult(result)
      setSummary(`Changed ${result.filesChanged} file${result.filesChanged === 1 ? '' : 's'}: +${result.additions} -${result.deletions}.`)
      onFilesChanged?.(result.files)
      setStatus('done')
    } catch (caught) {
      setStatus('error')
      setError(userMessageFromError(caught))
    }
  }

  const rejectAll = (): void => {
    const next: Record<string, boolean> = {}
    for (const diff of diffs) next[diff.path] = false
    setApproved(next)
  }

  const approveAll = (): void => {
    const next: Record<string, boolean> = {}
    for (const diff of diffs) next[diff.path] = true
    setApproved(next)
  }

  const undo = async (): Promise<void> => {
    if (!window.confirm('Undo the last agent change and restore the previous files?')) return
    try {
      await window.cometflow.agent.undo()
      setSummary('Undo complete.')
    } catch (caught) {
      setError(userMessageFromError(caught))
    }
  }

  const running = status === 'thinking' || status === 'reading' || status === 'applying'

  return (
    <section className="agent-panel" aria-label="Agent mode">
      <header className="agent-panel__head">
        <Bot size={18} aria-hidden="true" />
        <h2>Agent mode</h2>
      </header>

      <div className="agent-panel__card">
        <label className="agent-panel__label" htmlFor="agent-prompt">
          Task
        </label>
        <textarea
          id="agent-prompt"
          className="agent-panel__prompt"
          value={prompt}
          onChange={(event) => setPrompt(event.target.value)}
          placeholder="Describe the change you want across the project."
          rows={4}
          disabled={running}
        />

        <div className="agent-panel__row">
          <label className="agent-panel__label" htmlFor="agent-scope">
            Scope
          </label>
          <select
            id="agent-scope"
            className="agent-panel__select"
            value={scope}
            onChange={(event) => setScope(event.target.value as 'project' | 'folder' | 'file')}
            disabled={running}
          >
            <option value="project">Whole project</option>
            <option value="folder">Open folder root</option>
            <option value="file">Open file</option>
          </select>
        </div>

        <div className="agent-panel__actions">
          <button type="button" className="btn btn--primary btn--small" onClick={() => void run()} disabled={running}>
            {running ? <RefreshCw size={13} aria-hidden="true" className="agent-panel__spin" /> : <Bot size={13} aria-hidden="true" />}
            {status === 'thinking' ? 'Thinking…' : status === 'reading' ? 'Reading files…' : status === 'applying' ? 'Applying…' : 'Run agent'}
          </button>
          {running && (
            <button type="button" className="btn btn--small" onClick={() => void cancel()}>
              <X size={13} aria-hidden="true" />
              Cancel
            </button>
          )}
          <button type="button" className="btn btn--small" onClick={() => void undo()}>
            <Undo2 size={13} aria-hidden="true" />
            Undo last
          </button>
        </div>
      </div>

      {error && (
        <div className="agent-panel__error" role="alert">
          <span>{error}</span>
          {retryable && (
            <button type="button" className="btn btn--small" onClick={() => void run()}>
              Retry
            </button>
          )}
        </div>
      )}

      {status === 'idle' && !plan && !error && (
        <div className="agent-panel__empty">
          <h3>What agent mode does</h3>
          <p>Describe a change and Cometflow proposes edits across files for your review. Nothing is applied until you approve it.</p>
        </div>
      )}

      {status === 'ready' && plan && (
        <div className="agent-panel__review">
          <p className="agent-panel__summary">{plan.summary}</p>
          <div className="agent-panel__review-actions">
            <button type="button" className="btn btn--small" onClick={approveAll}>
              <Check size={13} aria-hidden="true" />
              Approve all
            </button>
            <button type="button" className="btn btn--small" onClick={rejectAll}>
              <X size={13} aria-hidden="true" />
              Reject all
            </button>
            <button type="button" className="btn btn--primary btn--small" onClick={() => void applyApproved()}>
              Apply approved
            </button>
          </div>

          <ul className="agent-panel__files">
            {diffs.map((diff) => (
              <li key={diff.path} className="agent-panel__file">
                <label className="agent-panel__file-head">
                  <input
                    type="checkbox"
                    checked={Boolean(approved[diff.path])}
                    onChange={(event) =>
                      setApproved((previous) => ({ ...previous, [diff.path]: event.target.checked }))
                    }
                  />
                  <span className="agent-panel__path">{diff.path}</span>
                  <span className="agent-panel__counts">
                    <span className="apply-diff__stat--add">+{diff.additions}</span>{' '}
                    <span className="apply-diff__stat--del">−{diff.deletions}</span>
                  </span>
                  <span className="agent-panel__kind">
                    {diff.action === 'create' ? 'new' : diff.action === 'delete' ? 'deleted' : 'edited'}
                  </span>
                </label>
                <pre className="apply-diff agent-panel__diff">
                  {diff.diff.length === 0 ? 'No changes.' : diff.diff}
                </pre>
              </li>
            ))}
          </ul>
        </div>
      )}

      {applyResult && (
        <div className="agent-panel__done" role="status">
          <FilePlus size={14} aria-hidden="true" />
          {summary}
        </div>
      )}
    </section>
  )
}
