import { useState } from 'react'
import { classifySql, validateJson, validateYaml } from '@shared/web-tools'
import * as yaml from 'js-yaml'
import './data-panel.css'
export function DataPanel() {
  const [text, setText] = useState('')
  const [format, setFormat] = useState('json')
  const [message, setMessage] = useState('')
  const [dbPath, setDbPath] = useState('')
  const [sql, setSql] = useState('')
  const [sqlResult, setSqlResult] = useState('')

  const validate = () => {
    const result = format === 'json' ? validateJson(text) : validateYaml(text)
    setMessage(result.ok ? 'Valid' : `${result.error ?? 'Invalid'}${result.line ? ` (line ${result.line})` : ''}`)
  }

  const pretty = () => {
    try {
      if (format === 'json') setText(JSON.stringify(JSON.parse(text), null, 2))
      else setText(yaml.dump(yaml.load(text)))
      setMessage('Formatted')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error))
    }
  }

  const minify = () => {
    try {
      if (format === 'json') setText(JSON.stringify(JSON.parse(text)))
      else setText(JSON.stringify(yaml.load(text)))
      setMessage('Minified')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error))
    }
  }

  const openDb = async () => {
    const result = await window.cometflow.sqlite.open(dbPath)
    setMessage(result.ok ? 'Database opened' : (result.message ?? 'Could not open database'))
  }

  const runSql = async () => {
    if (classifySql(sql) === 'write' && !window.confirm('This statement can change the database. Run it?')) return
    const result = await window.cometflow.sqlite.query(sql)
    if (result.message) { setSqlResult(result.message); return }
    setSqlResult(JSON.stringify(result.rows ?? result.changes ?? null, null, 2))
  }

  return (
    <section className="data-panel">
      <h2>Data tools</h2>
      <div className="panel__toolbar">
        <select value={format} onChange={(e) => setFormat(e.target.value)}>
          <option value="json">JSON</option>
          <option value="yaml">YAML</option>
        </select>
        <button type="button" onClick={validate}>Validate</button>
        <button type="button" onClick={pretty}>Format</button>
        <button type="button" onClick={minify}>Minify</button>
      </div>
      <textarea value={text} onChange={(e) => setText(e.target.value)} />
      <p>{message}</p>
      <h3>SQLite</h3>
      <div className="panel__toolbar">
        <input value={dbPath} onChange={(e) => setDbPath(e.target.value)} placeholder="path/to/file.db" />
        <button type="button" onClick={() => void openDb()}>Open</button>
      </div>
      <textarea value={sql} onChange={(e) => setSql(e.target.value)} placeholder="SELECT * FROM table" />
      <button type="button" onClick={() => void runSql()}>Run query</button>
      <pre className="test-output">{sqlResult}</pre>
      <p className="field__help">Write queries run only after confirmation in a later build.</p>
    </section>
  )
}