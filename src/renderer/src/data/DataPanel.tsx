import { useState } from 'react'
import { FolderOpen } from 'lucide-react'
import { classifySql, validateJson, validateYaml } from '@shared/web-tools'
import * as yaml from 'js-yaml'
import {
  Badge,
  Button,
  EmptyState,
  Notice,
  PanelHeader,
  Tabs,
  TextArea,
  TextInput,
  Toolbar
} from '@renderer/ui'

export function DataPanel() {
  const [text, setText] = useState('')
  const [format, setFormat] = useState('json')
  const [message, setMessage] = useState('')
  const [messageTone, setMessageTone] = useState<'ok' | 'error' | 'idle'>('idle')
  const [dbPath, setDbPath] = useState('')
  const [sql, setSql] = useState('')
  const [sqlResult, setSqlResult] = useState('')
  const [sqlRows, setSqlRows] = useState<Record<string, unknown>[] | null>(null)
  const [sqlError, setSqlError] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState('json')

  const validate = () => {
    const result = format === 'json' ? validateJson(text) : validateYaml(text)
    if (result.ok) {
      setMessage('Valid')
      setMessageTone('ok')
    } else {
      setMessage(`${result.error ?? 'Invalid'}${result.line ? ` (line ${result.line})` : ''}`)
      setMessageTone('error')
    }
  }

  const pretty = () => {
    try {
      if (format === 'json') setText(JSON.stringify(JSON.parse(text), null, 2))
      else setText(yaml.dump(yaml.load(text)))
      setMessage('Formatted')
      setMessageTone('ok')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error))
      setMessageTone('error')
    }
  }

  const minify = () => {
    try {
      if (format === 'json') setText(JSON.stringify(JSON.parse(text)))
      else setText(JSON.stringify(yaml.load(text)))
      setMessage('Minified')
      setMessageTone('ok')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error))
      setMessageTone('error')
    }
  }

  const openDb = async () => {
    const result = await window.cometflow.sqlite.open(dbPath)
    if (result.ok) {
      setMessage('Database opened')
      setMessageTone('ok')
    } else {
      setMessage(result.message ?? 'Could not open database')
      setMessageTone('error')
    }
  }

  const runSql = async () => {
    setSqlError(null)
    setSqlRows(null)
    if (classifySql(sql) === 'write' && !window.confirm('This statement can change the database. Run it?')) return
    const result = await window.cometflow.sqlite.query(sql)
    if (result.message) {
      setSqlError(result.message)
      setSqlResult(result.message)
      return
    }
    const rows = (result.rows ?? []) as Record<string, unknown>[]
    setSqlRows(rows)
    setSqlResult(JSON.stringify(result.rows ?? result.changes ?? null, null, 2))
  }

  const columns = sqlRows && sqlRows.length > 0 ? Object.keys(sqlRows[0] as object) : []

  const jsonContent = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
      <Toolbar>
        <select className="ds-select" style={{ width: 120 }} value={format} onChange={(e) => setFormat(e.target.value)}>
          <option value="json">JSON</option>
          <option value="yaml">YAML</option>
        </select>
        <Button variant="secondary" size="sm" onClick={validate}>Validate</Button>
        <Button variant="secondary" size="sm" onClick={pretty}>Format</Button>
        <Button variant="secondary" size="sm" onClick={minify}>Minify</Button>
      </Toolbar>
      <TextArea value={text} onChange={(e) => setText(e.target.value)} rows={12} mono />
      {message && (
        <Notice tone={messageTone === 'error' ? 'error' : 'ok'}>
          {messageTone === 'ok' ? <Badge tone="ok">OK</Badge> : <Badge tone="error">Error</Badge>} {message}
        </Notice>
      )}
    </div>
  )

  const sqliteContent = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
      <Toolbar>
        <TextInput value={dbPath} onChange={(e) => setDbPath(e.target.value)} placeholder="path/to/file.db" />
        <Button variant="secondary" onClick={() => void openDb()}>
          <FolderOpen size={14} /> Open
        </Button>
      </Toolbar>
      <TextArea value={sql} onChange={(e) => setSql(e.target.value)} rows={6} mono placeholder="SELECT * FROM table" />
      <Toolbar>
        <Button onClick={() => void runSql()}>Run query</Button>
      </Toolbar>
      {sqlError && <Notice tone="error">{sqlError}</Notice>}
      {!sqlError && sqlRows === null && !sqlResult && (
        <EmptyState title="No results yet" hint="Run a query to see rows here." />
      )}
      {sqlRows && sqlRows.length === 0 && !sqlError && (
        <EmptyState title="No rows" hint="The query returned no rows." />
      )}
      {sqlRows && sqlRows.length > 0 && (
        <div style={{ overflowX: 'auto' }}>
          <table className="ds-table">
            <thead>
              <tr>
                {columns.map((column) => (
                  <th key={column}>{column}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sqlRows.map((row, index) => (
                <tr key={index}>
                  {columns.map((column) => (
                    <td key={column}>{String((row as Record<string, unknown>)[column] ?? '')}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {sqlResult && !sqlRows && !sqlError && (
        <pre className="ds-textarea--mono" style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{sqlResult}</pre>
      )}
      <p style={{ color: 'var(--muted)', fontSize: 'var(--text-sm)', margin: 0 }}>
        Write queries run only after confirmation.
      </p>
    </div>
  )

  return (
    <div className="ds-panel">
      <PanelHeader title="Data tools" subtitle="Validate, format and query data." />
      <Tabs
        tabs={[
          { id: 'json', label: 'JSON / YAML', content: jsonContent },
          { id: 'sqlite', label: 'SQLite', content: sqliteContent }
        ]}
        active={activeTab}
        onChange={setActiveTab}
      />
    </div>
  )
}
