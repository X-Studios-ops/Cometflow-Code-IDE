import { useState } from 'react'
import { TestTube } from 'lucide-react'
import {
  Button,
  EmptyState,
  Notice,
  PanelHeader,
  Spinner,
  Toolbar
} from '@renderer/ui'

export function TestPanel() {
  const [output, setOutput] = useState('')
  const [running, setRunning] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const runAll = async () => {
    setRunning(true)
    setError(null)
    try {
      const result = await window.cometflow.testing.runAll()
      setOutput(result.output ?? '')
      if (result.ok === false && !result.output) {
        setError('No test runner found or no folder open.')
      }
    } catch (error) {
      setOutput(error instanceof Error ? error.message : String(error))
      setError(error instanceof Error ? error.message : String(error))
    } finally {
      setRunning(false)
    }
  }

  return (
    <div className="ds-panel">
      <PanelHeader title="Testing" subtitle="Run all tests and inspect results." />
      <Toolbar>
        <Button onClick={() => void runAll()} disabled={running} loading={running}>
          {running ? <Spinner /> : <TestTube size={14} />} Run all tests
        </Button>
      </Toolbar>
      {error && <Notice tone="error">{error}</Notice>}
      {running && <p style={{ color: 'var(--muted)', margin: 0 }}>Running tests…</p>}
      {!running && !output && !error && (
        <EmptyState
          icon={<TestTube size={20} />}
          title="No tests run yet"
          hint="Open a folder with a test runner, then run all tests."
          actionLabel="Run all tests"
          onAction={() => void runAll()}
        />
      )}
      {output && (
        <pre style={{ margin: 0, whiteSpace: 'pre-wrap', fontFamily: 'var(--font-mono)', fontSize: 'var(--text-sm)', background: 'var(--surface)', padding: 'var(--space-3)', borderRadius: 10, border: '1px solid var(--line)' }}>
          {output}
        </pre>
      )}
    </div>
  )
}
