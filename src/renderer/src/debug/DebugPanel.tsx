import { useState } from 'react'
import { Play, Pause, Square, StepForward } from 'lucide-react'
import {
  Button,
  Notice,
  PanelHeader
} from '@renderer/ui'
import { PanelEmptyState } from '@renderer/ui/EmptyState'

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
    <div className="ds-panel debug-panel panel">
      <PanelHeader
        title="Debug"
        subtitle="Start, pause, continue, or stop the debugger for Node or TypeScript."
      />
      {status === 'idle' && (
        <PanelEmptyState
          title="Nothing is running"
          description="Start the debugger on a Node or TypeScript program to step through it."
          actionLabel="Start debugging"
          onAction={() => void run()}
        />
      )}
      {message && <Notice tone="info">{message}</Notice>}
      {status !== 'idle' && (
        <div className="ds-toolbar">
          <Button onClick={() => void run()}><Play size={14} /> Start</Button>
          <Button variant="secondary" onClick={() => void window.cometflow.debug.pause().then(() => setStatus('paused'))}><Pause size={14} /> Pause</Button>
          <Button variant="secondary" onClick={() => void window.cometflow.debug.continue().then(() => setStatus('running'))}><StepForward size={14} /> Continue</Button>
          <Button variant="danger" onClick={() => void window.cometflow.debug.stop().then(() => setStatus('idle'))}><Square size={14} /> Stop</Button>
        </div>
      )}
      <p className="field__help">Python: python3 -m pip install debugpy. Start stays unavailable until it is installed and a backend is wired.</p>
    </div>
  )
}
