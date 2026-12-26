import { useEffect, useRef, useState } from 'react'
import { Bot, Check, FilePlus, RefreshCw, Undo2, X } from 'lucide-react'
import type { AgentApplyResult, AgentBackupManifest, AgentEvent, AgentFileDiff, AgentFinding, AgentPlan, AgentRunRequest } from '@shared/agent'
import type { PermissionApprovalRequest } from '@shared/permission-gate'
import { userMessageFromError } from '@shared/errors'
import { PanelEmptyState } from '@renderer/ui/EmptyState'
import { SpecPanel } from '@renderer/spec/SpecPanel'
import { McpPanel } from '@renderer/mcp/McpPanel'
import { CustomAgentsPanel } from '@renderer/agents/CustomAgentsPanel'
import './agent.css'

interface AgentPanelProps {
  folderPath: string | null
  openFilePath: string | null
  settingsModel: string | null
  onFilesChanged?: (paths: string[]) => void
  onOpenSettings?: () => void
}

type AgentStatus = 'idle' | 'thinking' | 'reading' | 'ready' | 'applying' | 'done' | 'error'

export function AgentPanel({ folderPath, openFilePath, settingsModel, onFilesChanged, onOpenSettings }: AgentPanelProps) {
  const [mode, setMode] = useState<'ask' | 'plan' | 'agent' | 'review'>('agent')
  const [view, setView] = useState<'agent' | 'spec' | 'mcp' | 'agents'>('agent')
  const [customAgents, setCustomAgents] = useState<{ name: string; model: string | null }[]>([])
  const [selectedCustomAgent, setSelectedCustomAgent] = useState<string | null>(null)
  const [answer, setAnswer] = useState<string | null>(null)
  const [reviewFindings, setReviewFindings] = useState<AgentFinding[]>([])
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
  const [checkpoints, setCheckpoints] = useState<AgentBackupManifest[]>([])
  const [recovery, setRecovery] = useState<{ checkpointId: string | null; summary: string } | null>(null)
  const [timeline, setTimeline] = useState<string[]>([])
  const [permission, setPermission] = useState<PermissionApprovalRequest | null>(null)
  const [permissionBusy, setPermissionBusy] = useState(false)
  const requestIdRef = useRef<string | null>(null)
  const promptRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    if (!folderPath) {
      setCustomAgents([])
      return
    }
    let cancelled = false
    void (async () => {
      try {
        const opened = await window.cometflow.project.readFile('.cometflow/agents.json')
        const parsed = JSON.parse(opened.content) as { agents?: { name: string; model: string | null }[] }
        if (!cancelled) setCustomAgents(parsed.agents ?? [])
      } catch {
        if (!cancelled) setCustomAgents([])
      }
    })()
    return () => {
      cancelled = true
    }
  }, [folderPath])

  useEffect(() => {
    void window.cometflow.agent.checkpoints().then(setCheckpoints).catch(() => undefined)
    void window.cometflow.agent.recovery().then(setRecovery).catch(() => undefined)
    const offPermission = window.cometflow.agent.onPermissionRequest((request) => {
      setPermission(request)
      setPermissionBusy(false)
    })
    return () => {
      offPermission()
    }
  }, [])

  useEffect(() => {
    return window.cometflow.agent.onEvent((event: AgentEvent) => {
      if (event.requestId !== requestIdRef.current) return
      if (event.type === 'status') {
        setStatus(event.status === 'error' ? 'error' : (event.status as AgentStatus))
        setTimeline((items) => [...items, `status: ${event.status}`])
        return
      }
      if (event.type === 'answer') {
        setAnswer(event.content)
        setStatus('done')
        return
      }
      if (event.type === 'review') {
        setReviewFindings(event.findings)
        setStatus('done')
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

  const respondPermission = async (allow: boolean): Promise<void> => {
    if (!permission || permissionBusy) return
    setPermissionBusy(true)
    try {
      await window.cometflow.agent.respondPermission(permission.id, allow)
    } finally {
      setPermission(null)
      setPermissionBusy(false)
    }
  }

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
    setTimeline([])
    setPlan(null)
    setDiffs([])
    setApplyResult(null)
    setSummary(null)

    const request: AgentRunRequest = {
      requestId: nextRequestId,
      mode,
      prompt: prompt.trim(),
      scope,
      scopePath: scope === 'folder' ? '' : scope === 'file' ? openFilePath : null,
      openFilePath,
      customAgent: selectedCustomAgent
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
      void window.cometflow.agent.checkpoints().then(setCheckpoints)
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

  if (view !== 'agent') {
    return (
      <section className="agent-panel" aria-label="Agent mode">
        <header className="agent-panel__head">
          <Bot size={18} aria-hidden="true" />
          <h2>Agent mode</h2>
        </header>
        <div className="agent-panel__row">
          <button type="button" className="btn btn--small" onClick={() => setView('agent')}>Agent</button>
          <button type="button" className="btn btn--small" onClick={() => setView('spec')}>Spec</button>
          <button type="button" className="btn btn--small" onClick={() => setView('mcp')}>MCP</button>
          <button type="button" className="btn btn--small" onClick={() => setView('agents')}>Agents</button>
        </div>
        {view === 'spec' && <SpecPanel folderPath={folderPath} settingsModel={settingsModel} onOpenSettings={onOpenSettings} />}
        {view === 'mcp' && <McpPanel folderPath={folderPath} />}
        {view === 'agents' && <CustomAgentsPanel folderPath={folderPath} settingsModel={settingsModel} />}
      </section>
    )
  }

  return (
    <section className="agent-panel" aria-label="Agent mode">
      <header className="agent-panel__head">
        <Bot size={18} aria-hidden="true" />
        <h2>Agent mode</h2>
      </header>
      <div className="agent-panel__row">
        <button type="button" className="btn btn--small" onClick={() => setView('spec')}>Spec</button>
        <button type="button" className="btn btn--small" onClick={() => setView('mcp')}>MCP</button>
        <button type="button" className="btn btn--small" onClick={() => setView('agents')}>Agents</button>
      </div>

      {recovery && (
        <div className="agent-panel__error" role="status">
          <span>Recovery available: {recovery.summary}</span>
          {recovery.checkpointId && (
            <button type="button" className="btn btn--small" onClick={() => void window.cometflow.agent.restoreCheckpoint(recovery.checkpointId!).then(() => setRecovery(null))}>
              Restore
            </button>
          )}
        </div>
      )}

      <div className="agent-panel__card">
        <div className="agent-panel__row">
          <label className="agent-panel__label" htmlFor="agent-mode">
            Mode
          </label>
          <select
            id="agent-mode"
            className="agent-panel__select"
            value={mode}
            onChange={(event) => setMode(event.target.value as 'ask' | 'plan' | 'agent' | 'review')}
            disabled={running}
          >
            <option value="ask">Ask</option>
            <option value="plan">Plan</option>
            <option value="agent">Agent</option>
            <option value="review">Review</option>
          </select>
        </div>

        <label className="agent-panel__label" htmlFor="agent-prompt">
          Task
        </label>
        <textarea
          ref={promptRef}
          id="agent-prompt"
          className="agent-panel__prompt"
          value={prompt}
          onChange={(event) => setPrompt(event.target.value)}
          placeholder="Describe a change you want across the project."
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

        <div className="agent-panel__row">
          <label className="agent-panel__label" htmlFor="agent-custom">
            Custom agent
          </label>
          <select
            id="agent-custom"
            className="agent-panel__select"
            value={selectedCustomAgent ?? ''}
            onChange={(event) => setSelectedCustomAgent(event.target.value || null)}
            disabled={running}
          >
            <option value="">Built-in</option>
            {customAgents.map((agent) => (
              <option key={agent.name} value={agent.name}>{agent.name}</option>
            ))}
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
              Stop
            </button>
          )}
          {running && (
            <button type="button" className="btn btn--small" onClick={() => requestIdRef.current && void window.cometflow.agent.pause(requestIdRef.current)}>
              Pause
            </button>
          )}
          {running && (
            <button type="button" className="btn btn--small" onClick={() => requestIdRef.current && void window.cometflow.agent.resume(requestIdRef.current)}>
              Resume
            </button>
          )}
          <button type="button" className="btn btn--small" onClick={() => void undo()}>
            <Undo2 size={13} aria-hidden="true" />
            Undo last
          </button>
        </div>
      </div>

      {permission && (
        <div className="agent-panel__permission" role="dialog" aria-modal="true" aria-label="Permission request">
          <strong>Permission needed</strong>
          <p>{permission.prompt}</p>
          {permission.server && <p>Server: <code>{permission.server}</code></p>}
          {permission.tool && <p>Tool: <code>{permission.tool}</code></p>}
          {permission.arguments !== undefined && (
            <pre className="agent-panel__permission-args" aria-label="Tool arguments">
              {JSON.stringify(permission.arguments, null, 2)}
            </pre>
          )}
          <div className="agent-panel__actions">
            <button type="button" className="btn btn--primary btn--small" disabled={permissionBusy} onClick={() => void respondPermission(true)}>
              <Check size={13} aria-hidden="true" /> Allow
            </button>
            <button type="button" className="btn btn--small" disabled={permissionBusy} onClick={() => void respondPermission(false)}>
              <X size={13} aria-hidden="true" /> Deny
            </button>
          </div>
        </div>
      )}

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
        <PanelEmptyState
          title="No task yet"
          description="Describe a change and Cometflow proposes edits across files for your review. Nothing is applied until you approve it."
          actionLabel="Write a task"
          onAction={() => promptRef.current?.focus()}
        />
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

      {answer && (
        <div className="agent-panel__done" role="status">
          <pre>{answer}</pre>
        </div>
      )}

      {reviewFindings.length > 0 && (
        <ul className="agent-panel__files">
          {reviewFindings.map((finding, index) => (
            <li key={index} className="agent-panel__file">
              {finding.file}:{finding.line} {finding.message}
              {finding.suggestion && <pre>{finding.suggestion}</pre>}
            </li>
          ))}
        </ul>
      )}

      {mode === 'plan' && plan && (
        <div className="agent-panel__actions">
          <button type="button" className="btn btn--primary btn--small" onClick={() => { setMode('agent'); window.setTimeout(() => void run(), 0) }}>
            Start agent
          </button>
        </div>
      )}

      {timeline.length > 0 && (
        <details className="agent-panel__card">
          <summary>Activity timeline</summary>
          <ul>
            {timeline.map((item, index) => (
              <li key={index}>{item}</li>
            ))}
          </ul>
        </details>
      )}

      {checkpoints.length > 0 && (
        <details className="agent-panel__card">
          <summary>Checkpoints</summary>
          <ul>
            {checkpoints.map((checkpoint) => (
              <li key={checkpoint.id}>
                {checkpoint.summary}
                <button type="button" className="btn btn--small" onClick={() => void window.cometflow.agent.restoreCheckpoint(checkpoint.id).then(() => undefined)}>
                  Restore
                </button>
              </li>
            ))}
          </ul>
        </details>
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