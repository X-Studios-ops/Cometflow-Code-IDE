import { Files, MessageSquare } from 'lucide-react'
import { CometMark } from './Brand'
import './app.css'

export type WorkspaceMode = 'chat' | 'code'

interface ActivityBarProps {
  mode: WorkspaceMode
  onChange: (mode: WorkspaceMode) => void
}

/** The far-left rail: app mark and the switch between Chat and Code. */
export function ActivityBar({ mode, onChange }: ActivityBarProps) {
  const itemClass = (target: WorkspaceMode): string =>
    `activity-bar__item${mode === target ? ' activity-bar__item--active' : ''}`

  return (
    <nav className="activity-bar" aria-label="Workspace views">
      <div className="activity-bar__brand">
        <CometMark size={32} />
      </div>

      <button
        type="button"
        className={itemClass('code')}
        onClick={() => onChange('code')}
        aria-current={mode === 'code' ? 'page' : undefined}
        title="Code: open a folder and edit files"
      >
        <Files size={20} aria-hidden="true" />
        <span className="activity-bar__label">Code</span>
      </button>

      <button
        type="button"
        className={itemClass('chat')}
        onClick={() => onChange('chat')}
        aria-current={mode === 'chat' ? 'page' : undefined}
        title="Chat: talk to your local Ollama models"
      >
        <MessageSquare size={20} aria-hidden="true" />
        <span className="activity-bar__label">Chat</span>
      </button>
    </nav>
  )
}
