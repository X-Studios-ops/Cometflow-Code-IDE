import { useState } from 'react'
import { runOrchestrator } from '@shared/multi-agent-orchestrator'

export function MultiAgentPanel() {
  const [task, setTask] = useState('')
  const [timeline, setTimeline] = useState<string[]>([])
  const [reason, setReason] = useState('')

  const run = async () => {
    setTimeline([])
    setReason('')
    const result = await runOrchestrator(task, { call: async (role) => ({ text: `${role} output`, tokens: 1 }) }, { usedTokens: 0, maxTokens: 100, steps: 0, maxSteps: 10 }, () => true)
    setTimeline(result.timeline.map((item) => `${item.role}: ${item.text}`))
    if (result.stoppedReason) setReason(result.stoppedReason)
  }

  return (
    <div className="panel">
      <h2>Multi-agent</h2>
      <input value={task} onChange={(e) => setTask(e.target.value)} placeholder="Task" />
      <button type="button" onClick={() => void run()}>Run</button>
      <ul>{timeline.map((item, index) => <li key={index}>{item}</li>)}</ul>
      {reason && <p>{reason}</p>}
    </div>
  )
}