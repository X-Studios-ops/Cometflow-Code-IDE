import { useEffect, useState } from 'react'
import { TasksPanel } from './TasksPanel'
import { TemplateDialog } from './TemplateDialog'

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
    <div className="panel tools-panel">
      <header className="tools-panel__head">
        <p className="tools-panel__eyebrow">External helpers</p>
        <h2>Tools</h2>
        <p className="tools-panel__sub">
          Versions detected on this computer. Missing tools show how to install them.
        </p>
      </header>
      <div className="tools-panel__list">
        {tools.map((tool) => (
          <div key={tool.name} className="tools-panel__row">
            <div className="tools-panel__line">
              <strong>{tool.name}</strong>
              {tool.available ? (
                <span className="tools-panel__version">{tool.version ?? 'Installed'}</span>
              ) : (
                <span className="tools-panel__missing">Not installed</span>
              )}
            </div>
            {!tool.available && <p className="tools-panel__hint">{tool.installHint}</p>}
          </div>
        ))}
      </div>
      <TasksPanel folderPath={folderPath} />
      <button type="button" className="btn btn--small" onClick={() => setTemplateOpen(true)}>New project from template</button>
      {templateOpen && <TemplateDialog onClose={() => setTemplateOpen(false)} />}
    </div>
  )
}
