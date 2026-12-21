import { useEffect, useState } from 'react'
import { validateWorkflow } from '@shared/workflows'

export function WorkflowPanel({ folderPath }: { folderPath: string | null }) {
  const [name, setName] = useState('default')
  const [workflows, setWorkflows] = useState<string[]>([])
  const [message, setMessage] = useState('')

  const load = async () => {
    if (!folderPath) return
    try {
      const entries = await window.cometflow.project.list('.cometflow/workflows', false) as { name: string }[]
      setWorkflows(entries.filter((entry) => entry.name.endsWith('.json')).map((entry) => entry.name))
    } catch {
      setWorkflows([])
    }
  }

  useEffect(() => { void load() }, [folderPath]) // eslint-disable-line react-hooks/exhaustive-deps

  const save = async () => {
    if (!folderPath) return
    const workflow = { name, steps: [{ id: 'step-1', kind: 'shell' as const, command: 'echo hello' }] }
    const error = validateWorkflow(workflow)
    if (error) { setMessage(error); return }
    await window.cometflow.project.writeFile(`.cometflow/workflows/${name}.json`, JSON.stringify(workflow, null, 2))
    setMessage('Saved.')
    await load()
  }

  return (
    <div className="panel">
      <h2>Workflow</h2>
      <input value={name} onChange={(e) => setName(e.target.value)} />
      <button type="button" onClick={() => void save()}>Save workflow</button>
      <button type="button" onClick={() => void load()}>Refresh</button>
      {message && <p>{message}</p>}
      <ul>{workflows.map((file) => <li key={file}>{file}</li>)}</ul>
    </div>
  )
}