import { useState } from 'react'
import { AGENT_ROLES } from '@shared/multi-agent'

export function MultiAgentPanel() {
  const [task, setTask] = useState('')
  const [timeline, setTimeline] = useState<string[]>([])

  const run = async () => {
    setTimeline(AGENT_ROLES.map((role) => `${role}: queued`))
    for (const role of AGENT_ROLES) {
      setTimeline((items) => items.map((item) => item.startsWith(role) ? `${role}: done` : item))
      await new Promise((resolve) => window.setTimeout(resolve, 100))
    }
    setTimeline((items) => [...items, `Task finished: ${task}`])
  }

  return (
    <div className="panel">
      <h2>Multi-agent</h2>
      <input value={task} onChange={(e) => setTask(e.target.value)} placeholder="Task" />
      <button type="button" onClick={() => void run()}>Run</button>
      <ul>{timeline.map((item, index) => <li key={index}>{item}</li>)}</ul>
    </div>
  )
}