import { useEffect, useState } from 'react'
import { TasksPanel } from './TasksPanel'
import { TemplateDialog } from './TemplateDialog'
import { PackageSearch } from 'lucide-react'
import {
  Badge,
  Button,
  Card,
  EmptyState,
  PanelHeader
} from '@renderer/ui'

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
    <div className="ds-panel tools-panel panel">
      <PanelHeader
        title="Tools"
        subtitle="Versions detected on this computer. Missing tools show how to install them."
        actions={
          <Button size="sm" onClick={() => setTemplateOpen(true)}>New project from template</Button>
        }
      />
      {tools.length === 0 ? (
        <EmptyState icon={<PackageSearch size={20} />} title="No tool list" hint="Tool detection did not return any tools." />
      ) : (
        tools.map((tool) => (
          <Card key={tool.name} className="tools-panel__row">
            <div className="tools-panel__line">
              <strong>{tool.name}</strong>
              {tool.available ? (
                <Badge tone="ok">{tool.version ?? 'Installed'}</Badge>
              ) : (
                <Badge tone="error">Not installed</Badge>
              )}
            </div>
            {!tool.available && <p className="tools-panel__hint">{tool.installHint}</p>}
          </Card>
        ))
      )}
      <TasksPanel folderPath={folderPath} />
      {templateOpen && <TemplateDialog onClose={() => setTemplateOpen(false)} />}
    </div>
  )
}
