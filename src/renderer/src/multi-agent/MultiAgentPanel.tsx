import { useState } from 'react'
import { runOrchestrator } from '@shared/multi-agent-orchestrator'

async function callModel(prompt: string): Promise<{ text: string; tokens: number }> {
  return new Promise((resolve, reject) => {
    const requestId = crypto.randomUUID()
    let text = ''
    const off = window.cometflow.chat.onEvent((event: { requestId: string; type: string; content?: string; message?: string }) => {
      if (event.requestId !== requestId) return
      if (event.type === 'delta') text += event.content ?? ''
      if (event.type === 'done') {
        off()
        resolve({ text, tokens: Math.max(1, Math.ceil(text.length / 4)) })
      }
      if (event.type === 'error') {
        off()
        reject(new Error(event.message ?? 'model error'))
      }
    })
    void window.cometflow.chat.start({ requestId, messages: [{ role: 'user', content: prompt }], model: '' })
  })
}

export function MultiAgentPanel() {
  const [task, setTask] = useState('')
  const [timeline, setTimeline] = useState<string[]>([])
  const [reason, setReason] = useState('')

  const run = async () => {
    setTimeline([])
    setReason('')
    const result = await runOrchestrator(task, { call: async (role, prompt) => {
      const output = await callModel(`${role}: ${prompt}`)
      setTimeline((items) => [...items, `${role}: ${output.text}`])
      return output
    } }, { usedTokens: 0, maxTokens: 1000, steps: 0, maxSteps: 10 }, () => true)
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