import { useEffect, useState } from 'react'

export function ToolsPanel() {
  const [tools, setTools] = useState<{ name: string; available: boolean; version: string | null; installHint: string }[]>([])

  useEffect(() => {
    void window.cometflow.tools.detect().then(setTools)
  }, [])

  return (
    <div className="panel">
      <h2>Tools</h2>
      {tools.map((tool) => (
        <div key={tool.name} className="panel__row">
          <strong>{tool.name}</strong>
          <span>{tool.available ? tool.version : 'Not installed'}</span>
          {!tool.available && <p>{tool.installHint}</p>}
        </div>
      ))}
    </div>
  )
}