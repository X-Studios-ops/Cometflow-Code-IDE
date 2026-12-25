import { useEffect, useRef, useState } from 'react'
import { FileText, Save, Sparkles } from 'lucide-react'
import { PanelEmptyState, PanelHeader } from '@renderer/ui'
import '@renderer/ui/design-system.css'

interface SpecPanelProps {
  folderPath: string | null
  settingsModel: string | null
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'spec'
}

export function SpecPanel({ folderPath, settingsModel }: SpecPanelProps) {
  const [task, setTask] = useState('')
  const [spec, setSpec] = useState('')
  const [status, setStatus] = useState<'idle' | 'drafting' | 'ready' | 'error'>('idle')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [savedPath, setSavedPath] = useState<string | null>(null)
  const requestIdRef = useRef<string | null>(null)

  useEffect(() => {
    return window.cometflow.agent.onEvent((event) => {
      if (event.requestId !== requestIdRef.current) return
      if (event.type === 'answer') {
        setSpec(event.content)
        setStatus('ready')
        return
      }
      if (event.type === 'error') {
        setStatus('error')
        setError(event.message)
      }
    })
  }, [])

  const draft = async (): Promise<void> => {
    if (!folderPath) {
      setError('Open a folder first.')
      return
    }
    if (!settingsModel) {
      setError('Choose a model first.')
      return
    }
    if (task.trim().length === 0) {
      setError('Describe the task first.')
      return
    }
    setError(null)
    setStatus('drafting')
    setSpec('')
    setSavedPath(null)
    const requestId = crypto.randomUUID()
    requestIdRef.current = requestId
    try {
      await window.cometflow.agent.run({
        requestId,
        mode: 'ask',
        prompt: `Draft a Markdown spec for this task. Include sections: # Goal, ## Requirements, ## Files likely touched, ## Steps. Task: ${task.trim()}`,
        scope: 'project',
        scopePath: null,
        openFilePath: null
      })
    } catch (caught) {
      setStatus('error')
      setError(caught instanceof Error ? caught.message : String(caught))
    }
  }

  const save = async (): Promise<void> => {
    if (!folderPath) return
    if (spec.trim().length === 0) {
      setError('Draft a spec first.')
      return
    }
    setSaving(true)
    setError(null)
    try {
      const slug = slugify(task || spec.split('\n')[0] || 'spec')
      const path = `.cometflow/specs/${slug}.md`
      await window.cometflow.project.createFolder('', '.cometflow').catch(() => undefined)
      await window.cometflow.project.createFolder('.cometflow', 'specs').catch(() => undefined)
      await window.cometflow.project.applyWrite(path, spec)
      setSavedPath(path)
      setStatus('ready')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught))
    } finally {
      setSaving(false)
    }
  }

  if (!folderPath) {
    return (
      <div className="ds-panel" aria-label="Spec mode">
        <PanelHeader title="Spec mode" subtitle="Draft a spec before writing code." />
        <PanelEmptyState
          title="No folder open"
          description="Open a folder to draft and save a spec."
          icon={<FileText size={18} aria-hidden="true" />}
        />
      </div>
    )
  }

  return (
    <div className="ds-panel" aria-label="Spec mode">
      <PanelHeader title="Spec mode" subtitle="Draft a spec before writing code." />
      {error && <p className="ds-notice ds-notice--error" role="alert">{error}</p>}
      {savedPath && <p className="ds-notice ds-notice--success" role="status">Saved to {savedPath}</p>}
      <section className="ds-card">
        <label className="ds-label" htmlFor="spec-task">Task</label>
        <textarea
          id="spec-task"
          className="ds-textarea"
          value={task}
          onChange={(event) => setTask(event.target.value)}
          placeholder="Describe the change you want."
          rows={3}
          disabled={status === 'drafting'}
        />
        <div className="ds-toolbar">
          <button type="button" className="ds-btn ds-btn--primary ds-btn--sm" onClick={() => void draft()} disabled={status === 'drafting'}>
            <Sparkles size={13} aria-hidden="true" /> {status === 'drafting' ? 'Drafting…' : 'Draft spec'}
          </button>
        </div>
      </section>
      <section className="ds-card">
        <header className="ds-panel-header__actions">
          <FileText size={14} aria-hidden="true" />
          <strong>Spec (Markdown)</strong>
        </header>
        <textarea
          className="ds-textarea ds-textarea--mono"
          value={spec}
          onChange={(event) => setSpec(event.target.value)}
          placeholder="Drafted spec appears here. You can edit it."
          rows={16}
          aria-label="Spec markdown"
        />
        <div className="ds-card">
          <div className="ds-toolbar">
            <button type="button" className="ds-btn ds-btn--primary ds-btn--sm" onClick={() => void save()} disabled={saving || spec.trim().length === 0}>
              <Save size={13} aria-hidden="true" /> {saving ? 'Saving…' : 'Approve and save'}
            </button>
          </div>
        </div>
      </section>
    </div>
  )
}
