import { useState } from 'react'
import { TestTube } from 'lucide-react'
import './test-panel.css'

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
    <section className="test-panel">
   <header className='test-panel__header'>
     <h2>Testing</h2>
    </header>  
      <button className ='test-panel__run' type="button" onClick={() => void runAll()} disabled={running}>
        <TestTube size={14} /> 
            {running ? 'Running tests...' : 'Run all tests'}
      </button>
      <pre className="test-panel__output"
        aria-live="polite"
      aria-label="Test output"
      >{output}
      </pre>
    </section>
  )
}