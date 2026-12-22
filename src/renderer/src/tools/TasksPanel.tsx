import { useEffect, useState } from 'react'
import { parseTasksJson } from '@shared/project-tools'
import './tasks-panel.css'
interface TasksPanelProps {
  folderPath: string | null
}

export function TasksPanel({ folderPath }: TasksPanelProps) {
  const [tasks, setTasks] = useState<{ label: string; command: string }[]>([])
  const [output, setOutput] = useState('')
  const [running, setRunning] = useState(false)
  const [exitCode, setExitCode] = useState<number | null>(null)
  const [terminalId, setTerminalId] = useState<string | null>(null)

  const load = async () => {
    if (!folderPath) return
    const collected: { label: string; command: string }[] = []
    for (const relativePath of ['.cometflow/tasks.json', '.vscode/tasks.json']) {
      try {
        const text = (await window.cometflow.project.readFile(relativePath)).content
        collected.push(...parseTasksJson(text))
      } catch {
        // missing file
      }
    }
    setTasks(collected)
  }

  useEffect(() => { void load() }, [folderPath]) // eslint-disable-line react-hooks/exhaustive-deps

  const runTask = async (command: string) => {
    if (running) return
    setOutput('')
    setExitCode(null)
    const result = await window.cometflow.terminal.create()
    if (!result.ok || !result.id) return
    const id = result.id
    setTerminalId(id)
    setRunning(true)
    const off = window.cometflow.terminal.onEvent((event) => {
      if (event.id !== id) return
      if (event.type === 'data') setOutput((value) => value + event.text)
      if (event.type === 'exit') {
        setExitCode(event.exitCode)
        setRunning(false)
      }
    })
    await window.cometflow.terminal.write(id, `${command}\n`)
    void off
  }

  const stopTask = async () => {
    if (terminalId) await window.cometflow.terminal.kill(terminalId)
    setRunning(false)
  }

  return (
    <div className="panel__section tasks-panel">
      <div className='tasks-panel__header'>
      <h3>Tasks</h3>
      <button type="button" onClick={() => void load()}>Refresh</button>
      </div>

     {tasks.length === 0 ? (
  <p className="tasks-panel__empty">No task file found.</p>
) : (
  <div className="tasks-panel__list">
    {tasks.map((task) => (
      <div key={task.label} className="tasks-panel__item">
        <div className="tasks-panel__details">
          <span className="tasks-panel__label">{task.label}</span>
          <code className="tasks-panel__command">{task.command}</code>
        </div>

        <button
          type="button"
          className="tasks-panel__run"
          disabled={running}
          onClick={() => void runTask(task.command)}
        >
          Run
        </button>
      </div>
    ))}
  </div>
)}
<div className="tasks-panel__terminal">
  <div className="tasks-panel__terminal-header">
    <span className="tasks-panel__terminal-title">Task Output</span>
    {running && <span>Running...</span>}
  </div>

  {running && (
    <button
      type="button"
      className="tasks-panel__stop"
      onClick={() => void stopTask()}
    >
      Stop
    </button>
  )}

  <pre className="tasks-panel__output" aria-live="polite">
    {output}
  </pre>

  {exitCode !== null && (
    <p
      className="tasks-panel__exit"
      data-status={exitCode === 0 ? 'success' : 'error'}
    >
      Exit code: {exitCode}
    </p>
  )}
</div>
</div>
  )
}
  