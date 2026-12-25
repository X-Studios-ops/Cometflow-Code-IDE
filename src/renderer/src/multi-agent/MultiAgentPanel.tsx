import { useState } from 'react'
import { runOrchestrator } from '@shared/multi-agent-orchestrator'
import { Lightbulb } from 'lucide-react'
import {
  Button,
  Card,
  EmptyState,
  Notice,
  PanelHeader,
  TextInput,
  Toolbar
} from '@renderer/ui'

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
  const [running, setRunning] = useState(false)

  const run = async () => {
    if (!task.trim()) return
    setRunning(true)
    setTimeline([])
    setReason('')
    try {
      const result = await runOrchestrator(task, { call: async (role, prompt) => {
        const output = await callModel(`${role}: ${prompt}`)
        setTimeline((items) => [...items, `${role}: ${output.text}`])
        return output
      } }, { usedTokens: 0, maxTokens: 1000, steps: 0, maxSteps: 10 }, () => true)
      if (result.stoppedReason) setReason(result.stoppedReason)
    } catch {
      setReason('Multi-agent run failed.')
    } finally {
      setRunning(false)
    }
  }

  return (
    <div className="ds-panel multi-agent-panel panel">
      <PanelHeader
        title="Multi-agent"
        subtitle="Run a task with a planner, reviewer, and coder, and inspect every step."
      />
      <Toolbar>
        <TextInput
          value={task}
          onChange={(event) => setTask(event.target.value)}
          placeholder="Task"
          aria-label="Task"
        />
        <Button onClick={() => void run()} disabled={running || !task.trim()} loading={running}>
          <Lightbulb size={14} />
          Run
        </Button>
      </Toolbar>
      {reason && <Notice tone="info">{reason}</Notice>}
      {timeline.length === 0 && !reason && (
        <EmptyState
          icon={<Lightbulb size={20} />}
          title="No multi-agent run yet"
          hint="Describe a task and press Run. Each role adds its output to the timeline."
        />
      )}
      {timeline.length > 0 && (
        <Card>
          <h3 style={{ margin: 0 }}>Timeline</h3>
          <ul style={{ margin: 0, paddingLeft: 18 }}>
            {timeline.map((item, index) => (
              <li key={index}>{item}</li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  )
}
