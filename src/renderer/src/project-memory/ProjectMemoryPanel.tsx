import { useEffect, useState } from 'react'
import { FileText, Save } from 'lucide-react'
import { PanelEmptyState, PanelHeader } from '@renderer/ui'
import '@renderer/ui/design-system.css'

const MEMORY_FILES = ['AGENTS.md', '.cometflow/memory.md'] as const

interface MemoryDoc {
  path: string
  content: string
  exists: boolean
  dirty: boolean
}

interface ProjectMemoryPanelProps {
  folderPath: string | null
}

export function ProjectMemoryPanel({ folderPath }: ProjectMemoryPanelProps) {
  const [docs, setDocs] = useState<MemoryDoc[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState<string | null>(null)

  useEffect(() => {
    if (!folderPath) {
      setDocs([])
      return
    }
    let cancelled = false
    setLoading(true)
    setError(null)
    void (async () => {
      const next: MemoryDoc[] = []
      for (const relativePath of MEMORY_FILES) {
        try {
          const opened = await window.cometflow.project.readFile(relativePath)
          next.push({ path: relativePath, content: opened.content, exists: true, dirty: false })
        } catch {
          next.push({ path: relativePath, content: '', exists: false, dirty: false })
        }
      }
      if (!cancelled) {
        setDocs(next)
        setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [folderPath])

  const handleChange = (path: string, content: string): void => {
    setDocs((current) =>
      current.map((doc) => (doc.path === path ? { ...doc, content, dirty: true } : doc))
    )
  }

  const handleSave = async (path: string): Promise<void> => {
    const doc = docs.find((item) => item.path === path)
    if (!doc) return
    setSaving(path)
    setError(null)
    try {
      await window.cometflow.project.writeFile(path, doc.content)
      setDocs((current) =>
        current.map((item) => (item.path === path ? { ...item, exists: true, dirty: false } : item))
      )
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught))
    } finally {
      setSaving(null)
    }
  }

  if (!folderPath) {
    return (
      <div className="ds-panel">
        <PanelHeader title="Project memory" subtitle="AGENTS.md and .cometflow/memory.md" />
        <PanelEmptyState
          title="No folder open"
          description="Open a folder to read and edit its agent rules and memory."
        />
      </div>
    )
  }

  return (
    <div className="ds-panel" aria-label="Project memory">
      <PanelHeader title="Project memory" subtitle="Rules and memory included in agent context." />
      {loading && <p className="ds-empty__hint">Loading…</p>}
      {error && <p className="ds-notice ds-notice--error" role="alert">{error}</p>}
      {docs.map((doc) => (
        <section key={doc.path} className="ds-card">
          <header className="ds-panel-header__actions">
            <FileText size={14} aria-hidden="true" />
            <strong>{doc.path}</strong>
            <span className="ds-badge ds-badge--idle">{doc.exists ? 'exists' : 'missing'}</span>
            {doc.dirty && <span className="ds-badge ds-badge--warn">unsaved</span>}
          </header>
          <textarea
            className="ds-textarea ds-textarea--mono"
            value={doc.content}
            onChange={(event) => handleChange(doc.path, event.target.value)}
            placeholder={`Write ${doc.path} here…`}
            aria-label={doc.path}
          />
          <div className="ds-toolbar">
            <button
              type="button"
              className="ds-btn ds-btn--primary ds-btn--sm"
              onClick={() => void handleSave(doc.path)}
              disabled={saving === doc.path}
            >
              <Save size={13} aria-hidden="true" /> {saving === doc.path ? 'Saving…' : 'Save'}
            </button>
          </div>
        </section>
      ))}
    </div>
  )
}
