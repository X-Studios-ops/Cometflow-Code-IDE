import { type ReactNode } from 'react'
import './loading-state.css'

export interface LoadingStateProps {
  label: string
  hint?: string
  children?: ReactNode
}

/** Shared inline loading state: spinner plus one line of copy. */
export function LoadingState({ label, hint }: LoadingStateProps) {
  return (
    <div className="loading-state" role="status" aria-live="polite">
      <span className="loading-state__spinner" aria-hidden="true" />
      <div className="loading-state__text">
        <p className="loading-state__label">{label}</p>
        {hint && <p className="loading-state__hint">{hint}</p>}
      </div>
    </div>
  )
}

export const LOADING_COPY = {
  models: 'Loading installed models…',
  repo: 'Refreshing repository status…',
  agent: 'Starting agent task…',
  terminal: 'Spawning terminal…',
  search: 'Running search…'
} as const
