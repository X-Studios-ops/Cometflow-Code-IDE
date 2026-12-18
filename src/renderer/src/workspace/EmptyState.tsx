import { Bug, Code, ListChecks } from 'lucide-react'
import { CometOrbit } from '@renderer/app-shell/Brand'
import './workspace.css'

const STARTERS = [
  {
    title: 'Untangle an error',
    description: 'Paste an error message and get a clear next step.',
    prompt: 'Explain this error and how to fix it:\n\n',
    icon: Bug
  },
  {
    title: 'Plan a feature',
    description: 'Turn a rough idea into a small, clear plan.',
    prompt: 'Help me plan a new feature. Ask me clarifying questions before you suggest steps.',
    icon: ListChecks
  },
  {
    title: 'Review some code',
    description: 'Catch bugs and readability issues before a commit.',
    prompt: 'Review this code for bugs, edge cases, and readability:\n\n',
    icon: Code
  }
]

interface EmptyStateProps {
  onPickPrompt: (prompt: string) => void
}

/** Shown when there is no active conversation. */
export function EmptyState({ onPickPrompt }: EmptyStateProps) {
  return (
    <section className="empty-state" aria-labelledby="empty-state-title">
      <div className="empty-state__intro">
        <CometOrbit />
        <h1 id="empty-state-title" className="empty-state__title">
          Where local models
          <br />
          meet real work.
        </h1>
        <p className="empty-state__copy">
          Chat with a model running on your machine. Switch models whenever you like. The
          conversation stays with you.
        </p>
      </div>

      <div className="empty-state__starters">
        <p className="empty-state__starters-label">Start with a prompt</p>
        <div className="starter-grid">
          {STARTERS.map((starter) => {
            const Icon = starter.icon
            return (
              <button
                key={starter.title}
                type="button"
                className="starter"
                onClick={() => onPickPrompt(starter.prompt)}
              >
                <span className="starter__icon" aria-hidden="true">
                  <Icon size={18} />
                </span>
                <span className="starter__title">{starter.title}</span>
                <span className="starter__description">{starter.description}</span>
              </button>
            )
          })}
        </div>
      </div>
    </section>
  )
}
