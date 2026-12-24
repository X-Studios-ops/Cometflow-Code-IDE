import { useEffect, useState } from 'react'
import { FolderOpen, Puzzle, RefreshCw } from 'lucide-react'
import type { ExtensionRecord } from '@shared/extensions'
import {
  Button,
  EmptyState,
  Notice,
  PanelHeader,
  StatusPill,
  Switch,
  Toolbar
} from '@renderer/ui'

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
    <div className="ds-panel">
      <PanelHeader
        title="Extensions"
        subtitle="Installed plugins from your plugins folder."
        actions={
          <Toolbar>
            <Button variant="secondary" size="sm" onClick={() => void reload()}>
              <RefreshCw size={14} /> Refresh
            </Button>
            <Button variant="secondary" size="sm" onClick={() => void window.cometflow.extensions.openFolder()}>
              <FolderOpen size={14} /> Open folder
            </Button>
          </Toolbar>
        }
      />
      {error && <Notice tone="error">{error}</Notice>}
      {loading && <p>Loading…</p>}
      {!loading && records.length === 0 && !error && (
        <EmptyState
          icon={<Puzzle size={20} />}
          title="No extensions installed"
          hint="Add a plugin to your plugins folder, then refresh."
          actionLabel="Open folder"
          onAction={() => void window.cometflow.extensions.openFolder()}
        />
      )}
      {error && records.length === 0 && (
        <EmptyState
          icon={<Puzzle size={20} />}
          title="Plugins folder missing"
          hint={error}
          actionLabel="Open folder"
          onAction={() => void window.cometflow.extensions.openFolder()}
        />
      )}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
        {records.map((record) => (
          <div key={record.id} className="ds-card">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 'var(--space-3)' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 650 }}>
                  <Puzzle size={14} /> {record.name}
                </div>
                <span style={{ color: 'var(--muted)', fontSize: 'var(--text-xs)' }}>
                  {record.id} · v{record.version}
                </span>
              </div>
              <Switch
                label={record.enabled ? 'Enabled' : 'Disabled'}
                checked={record.enabled}
                onChange={() => void toggle(record)}
              />
            </div>
            <p style={{ margin: 0, color: 'var(--muted)', fontSize: 'var(--text-base)' }}>{record.description}</p>
            {record.commands.length > 0 && (
              <p style={{ margin: 0, color: 'var(--muted)', fontSize: 'var(--text-sm)' }}>
                Commands: {record.commands.map((command) => command.title).join(', ')}
              </p>
            )}
            {record.error && <Notice tone="error">{record.error}</Notice>}
            <StatusPill tone={record.enabled ? 'ok' : 'idle'}>{record.enabled ? 'Enabled' : 'Disabled'}</StatusPill>
          </div>
        ))}
      </div>
    </div>
  )
}
