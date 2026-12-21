import { useCallback, useState } from 'react'
import type { AICodingTaskType } from '@shared/contracts'
import './ai-coding.css'

const TASKS: { value: AICodingTaskType; label: string }[] = [
  { value: 'explain', label: 'Explain code' },
  { value: 'fix', label: 'Fix code' },
  { value: 'refactor', label: 'Refactor code' },
  { value: 'generate-from-comment', label: 'Generate from comment' },
  { value: 'generate-docs', label: 'Generate docs' },
  { value: 'suggest-imports', label: 'Suggest imports' },
  { value: 'explain-diagnostic', label: 'Explain diagnostic' }
]

interface Props {
  openFilePath: string | null
}

export function AICodingPanel({ openFilePath }: Props) {
  const [task, setTask] = useState<AICodingTaskType>('explain')
  const [selection, setSelection] = useState('')
  const [diagnostic, setDiagnostic] = useState('')
  const [output, setOutput] = useState('')
  const [streaming, setStreaming] = useState(false)
  const [requestId, setRequestId] = useState<string | null>(null)

  const run = useCallback(async () => {
    const model = (await window.cometflow.settings.get()).selectedModel
    if (!model) {
      setOutput('Select a model first.')
      return
    }
    const id = crypto.randomUUID()
    setRequestId(id)
    setOutput('')
    setStreaming(true)
    const off = window.cometflow.aiCoding.onEvent((event) => {
      if (event.requestId !== id) return
      if (event.type === 'delta') setOutput((value) => value + event.content)
      if (event.type === 'done' || event.type === 'error') {
        if (event.type === 'error') setOutput((value) => value + '\n\n' + event.message)
        setStreaming(false)
        off()
      }
    })
    try {
      await window.cometflow.aiCoding.run({
        requestId: id,
        task,
        model,
        filePath: openFilePath,
        selection,
        diagnostic: diagnostic || null,
        context: null
      })
    } catch (error) {
      setOutput(String(error))
      setStreaming(false)
      off()
    }
  }, [task, selection, diagnostic, openFilePath])

  const cancel = useCallback(() => {
    if (requestId) void window.cometflow.aiCoding.cancel(requestId)
  }, [requestId])

  return (
    <div className="ai-coding-panel">
      <h2>AI coding</h2>
      <label>
        Task
        <select value={task} onChange={(event) => setTask(event.target.value as AICodingTaskType)}>
          {TASKS.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </select>
      </label>
      <label>
        Selection
        <textarea value={selection} onChange={(event) => setSelection(event.target.value)} rows={8} />
      </label>
      {task === 'explain-diagnostic' && (
        <label>
          Diagnostic
          <textarea value={diagnostic} onChange={(event) => setDiagnostic(event.target.value)} rows={3} />
        </label>
      )}
      <div className="ai-coding-panel__actions">
        <button type="button" onClick={() => void run()} disabled={streaming}>
          Run
        </button>
        <button type="button" onClick={cancel} disabled={!streaming}>
          Cancel
        </button>
      </div>
      <pre className="ai-coding-panel__output">{output}</pre>
    </div>
  )
}