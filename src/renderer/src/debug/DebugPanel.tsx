import { useState } from 'react'
import { Play, Pause, Square, StepForward } from 'lucide-react'

export function DebugPanel() {
  const [status, setStatus] = useState('idle')
  const [message, setMessage] = useState('Node and TypeScript use the real Node inspector. Python needs debugpy.')

  const run = async () => {
    try {
      await window.cometflow.debug.start({ language: 'node', program: null })
      setStatus('running')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error))
      setStatus('error')
    }
  }

  return (
    <section className="panel">
      <h2>Debug</h2>
      <p>{message}</p>
      <p>Status: {status}</p>
      <div className="panel__toolbar">
        <button type="button" onClick={() => void run()}><Play size={14} /> Start</button>
        <button type="button" onClick={() => void window.cometflow.debug.pause().then(() => setStatus('paused'))}><Pause size={14} /> Pause</button>
        <button type="button" onClick={() => void window.cometflow.debug.continue().then(() => setStatus('running'))}><StepForward size={14} /> Continue</button>
        <button type="button" onClick={() => void window.cometflow.debug.stop().then(() => setStatus('idle'))}><Square size={14} /> Stop</button>
      </div>
      <p className="field__help">Python: python3 -m pip install debugpy. Start stays unavailable until it is installed and a backend is wired.</p>
    </section>
  )
}