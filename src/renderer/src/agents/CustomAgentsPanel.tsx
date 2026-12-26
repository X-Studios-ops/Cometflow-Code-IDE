import { useEffect, useState } from 'react'
import { Bot, Plus, Trash2 } from 'lucide-react'
import { PanelEmptyState, PanelHeader } from '@renderer/ui'
import '@renderer/ui/design-system.css'

interface CustomAgent {
  name: string
  description: string
  systemPrompt: string
  model: string | null
  allowedTools: string[]
}

interface CustomAgentsPanelProps {
  folderPath: string | null
  settingsModel?: string | null
}

const CONFIG_PATH = '.cometflow/agents.json'

export function CustomAgentsPanel({ folderPath, settingsModel = null }: CustomAgentsPanelProps) {
  const builtInAgents = [
    {
      name: 'Built-in',
      description: 'Default coding agent for the open project.',
      model: settingsModel
    }
  ]
  const [agents, setAgents] = useState<CustomAgent[]>([])
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [systemPrompt, setSystemPrompt] = useState('')
  const [model, setModel] = useState('')
  const [allowedTools, setAllowedTools] = useState('')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!folderPath) {
      setAgents([])
      return
    }
    let cancelled = false
    void (async () => {
      try {
        const opened = await window.cometflow.project.readFile(CONFIG_PATH)
        const parsed = JSON.parse(opened.content) as { agents?: CustomAgent[] }
        if (!cancelled) setAgents(parsed.agents ?? [])
      } catch {
        if (!cancelled) setAgents([])
      }
    })()
    return () => {
      cancelled = true
    }
  }, [folderPath])

  const persist = async (next: CustomAgent[]): Promise<void> => {
    if (!folderPath) return
    await window.cometflow.project.createFolder('', '.cometflow').catch(() => undefined)
    await window.cometflow.project.applyWrite(CONFIG_PATH, JSON.stringify({ agents: next }, null, 2))
    setAgents(next)
  }

  const addAgent = async (): Promise<void> => {
    if (!folderPath) return
    if (name.trim().length === 0) {
      setError('Enter an agent name.')
      return
    }
    if (systemPrompt.trim().length === 0) {
      setError('Enter a system prompt.')
      return
    }
    setError(null)
    const agent: CustomAgent = {
      name: name.trim(),
      description: description.trim(),
      systemPrompt: systemPrompt.trim(),
      model: model.trim().length > 0 ? model.trim() : null,
      allowedTools: allowedTools.split(',').map((s) => s.trim()).filter(Boolean)
    }
    try {
      await persist([...agents, agent])
      setName('')
      setDescription('')
      setSystemPrompt('')
      setModel('')
      setAllowedTools('')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught))
    }
  }

  const removeAgent = async (index: number): Promise<void> => {
    try {
      await persist(agents.filter((_, i) => i !== index))
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught))
    }
  }

  if (!folderPath) {
    return (
      <div className="ds-panel" aria-label="Custom agents">
        <PanelHeader title="Custom agents" subtitle="Define your own agents." />
        <section className="ds-card">
          <header className="ds-panel-header__actions">
            <Bot size={14} aria-hidden="true" />
            <strong>Built-in agents</strong>
          </header>
          <ul className="ds-list">
            {builtInAgents.map((agent) => (
              <li key={agent.name} className="ds-list__item">
                <span>
                  <strong>{agent.name}</strong>
                  {agent.description ? ` — ${agent.description}` : ''}
                  {agent.model ? ` · ${agent.model}` : ''}
                </span>
              </li>
            ))}
          </ul>
        </section>
        <PanelEmptyState title="No folder open" description="Open a folder to define custom agents." />
      </div>
    )
  }

  return (
    <div className="ds-panel" aria-label="Custom agents">
      <PanelHeader title="Custom agents" subtitle="Name, prompt, model, and tools." />
      {error && <p className="ds-notice ds-notice--error" role="alert">{error}</p>}
      <section className="ds-card">
        <div className="ds-toolbar">
          <input className="ds-input" placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} aria-label="Agent name" />
          <input className="ds-input" placeholder="Description" value={description} onChange={(e) => setDescription(e.target.value)} aria-label="Description" />
        </div>
        <textarea className="ds-textarea ds-textarea--mono" placeholder="System prompt" value={systemPrompt} onChange={(e) => setSystemPrompt(e.target.value)} rows={4} aria-label="System prompt" />
        <div className="ds-toolbar">
          <input className="ds-input" placeholder="Model (optional)" value={model} onChange={(e) => setModel(e.target.value)} aria-label="Model" />
          <input className="ds-input" placeholder="Allowed tools (comma separated)" value={allowedTools} onChange={(e) => setAllowedTools(e.target.value)} aria-label="Allowed tools" />
        </div>
        <div className="ds-toolbar">
          <button type="button" className="ds-btn ds-btn--primary ds-btn--sm" onClick={() => void addAgent()}>
            <Plus size={13} aria-hidden="true" /> Add agent
          </button>
        </div>
      </section>
      <section className="ds-card">
        <header className="ds-panel-header__actions">
          <Bot size={14} aria-hidden="true" />
          <strong>Built-in agents</strong>
        </header>
        <ul className="ds-list">
          {builtInAgents.map((agent) => (
            <li key={agent.name} className="ds-list__item">
              <span>
                <strong>{agent.name}</strong>
                {agent.description ? ` — ${agent.description}` : ''}
                {agent.model ? ` · ${agent.model}` : ''}
              </span>
            </li>
          ))}
        </ul>
      </section>
      <section className="ds-card">
        <header className="ds-panel-header__actions">
          <Bot size={14} aria-hidden="true" />
          <strong>Custom agents</strong>
        </header>
        {agents.length === 0 ? (
          <p className="ds-empty__hint">No custom agents yet.</p>
        ) : (
          <ul className="ds-list">
            {agents.map((agent, index) => (
              <li key={index} className="ds-list__item">
                <span>
                  <strong>{agent.name}</strong>
                  {agent.description ? ` — ${agent.description}` : ''}
                  {agent.model ? ` · ${agent.model}` : ''}
                </span>
                <button type="button" className="ds-btn ds-btn--ghost ds-btn--sm" onClick={() => void removeAgent(index)}>
                  <Trash2 size={13} aria-hidden="true" /> Remove
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
