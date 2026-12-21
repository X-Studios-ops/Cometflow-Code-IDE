import { useEffect, useState } from 'react'
import { FolderOpen, Puzzle, RefreshCw } from 'lucide-react'
import type { ExtensionRecord } from '@shared/extensions'
import './extensions.css'

export function ExtensionsPanel() {
  const [records, setRecords] = useState<ExtensionRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = async (): Promise<void> => {
    setLoading(true)
    setError(null)
    try {
      setRecords(await window.cometflow.extensions.list())
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not load extensions.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [])

  const toggle = async (record: ExtensionRecord): Promise<void> => {
    try {
      const updated = await window.cometflow.extensions.setEnabled(record.id, !record.enabled)
      if (updated) {
        setRecords((previous) => previous.map((item) => (item.id === updated.id ? updated : item)))
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not update extension.')
    }
  }

  const reload = async (): Promise<void> => {
    try {
      setRecords(await window.cometflow.extensions.reload())
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not reload extensions.')
    }
  }

  return (
    <section className="extensions-view" aria-label="Extensions">
      <header className="extensions-view__head">
        <div>
          <h2>Extensions</h2>
          <p className="extension-card__meta">Installed plugins from your plugins folder.</p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" className="btn btn--small" onClick={() => void reload()}>
            <RefreshCw size={14} aria-hidden="true" />
            Reload
          </button>
          <button type="button" className="btn btn--small" onClick={() => void window.cometflow.extensions.openFolder()}>
            <FolderOpen size={14} aria-hidden="true" />
            Open folder
          </button>
        </div>
      </header>

      {error && <p className="extension-card__error" role="alert">{error}</p>}
      {loading && <p>Loading…</p>}

      <div className="extensions-list">
        {records.map((record) => (
          <article key={record.id} className="extension-card">
            <div className="extension-card__head">
              <div>
                <div className="extension-card__title">
                  <Puzzle size={14} aria-hidden="true" /> {record.name}
                </div>
                <div className="extension-card__meta">
                  {record.id} · v{record.version}
                </div>
              </div>
              <label className="extension-toggle">
                <input
                  type="checkbox"
                  checked={record.enabled}
                  onChange={() => void toggle(record)}
                />
                {record.enabled ? 'Enabled' : 'Disabled'}
              </label>
            </div>
            <p className="extension-card__desc">{record.description}</p>
            {record.commands.length > 0 && (
              <p className="extension-card__meta">
                Commands: {record.commands.map((command) => command.title).join(', ')}
              </p>
            )}
            {record.error && <p className="extension-card__error">{record.error}</p>}
          </article>
        ))}
        {!loading && records.length === 0 && <p>No extensions installed.</p>}
      </div>
    </section>
  )
}