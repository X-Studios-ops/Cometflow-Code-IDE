import { useEffect, useState } from 'react'
import { TasksPanel } from './TasksPanel'
import { TemplateDialog } from './TemplateDialog'
import './tools-panel.css'

interface ToolsPanelProps {
  folderPath: string | null
}

export function ToolsPanel({ folderPath }: ToolsPanelProps) {
  const [tools, setTools] = useState<{ name: string; available: boolean; version: string | null; installHint: string }[]>([])
  const [templateOpen, setTemplateOpen] = useState(false)

  useEffect(() => {
    void window.cometflow.tools.detect().then(setTools)
  }, [])

  return (
    <div className="tools-panel">
      <h2>Tools</h2>
      {tools.map((tool) => (
        <div key={tool.name} className="panel__row">
          <strong>{tool.name}</strong>
          <span>{tool.available ? tool.version : 'Not installed'}</span>
          {!tool.available && <p>{tool.installHint}</p>}
        </div>
      ))}
      <TasksPanel folderPath={folderPath} />
      <button type="button" onClick={() => setTemplateOpen(true)}>New project from template</button>
      {templateOpen && <TemplateDialog onClose={() => setTemplateOpen(false)} />}
    </div>
  )
}