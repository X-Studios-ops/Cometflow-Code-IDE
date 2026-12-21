import { useState } from 'react'
import { TestTube } from 'lucide-react'

export function TestPanel() {
  const [output, setOutput] = useState('')
  const [running, setRunning] = useState(false)

  const runAll = async () => {
    setRunning(true)
    try {
      const result = await window.cometflow.testing.runAll()
      setOutput(result.output)
    } catch (error) {
      setOutput(error instanceof Error ? error.message : String(error))
    } finally {
      setRunning(false)
    }
  }

  return (
    <section className="panel">
      <h2>Testing</h2>
      <button type="button" onClick={() => void runAll()} disabled={running}>
        <TestTube size={14} /> Run all tests
      </button>
      <pre className="test-output">{output}</pre>
    </section>
  )
}