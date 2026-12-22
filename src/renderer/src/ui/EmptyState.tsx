import { type ReactNode } from 'react'
import './empty-state.css'

export interface EmptyStateAction {
  label: string
  onClick: () => void
}

export interface PanelEmptyStateProps {
  title: string
  description: string
  actionLabel?: string
  onAction?: () => void
  icon?: ReactNode
  secondaryActionLabel?: string
  onSecondaryAction?: () => void
}

/** One shared empty/error state: one sentence plus one primary action. */
export function PanelEmptyState({
  title,
  description,
  actionLabel,
  onAction,
  icon,
  secondaryActionLabel,
  onSecondaryAction
}: PanelEmptyStateProps) {
  const showPrimary = Boolean(actionLabel && onAction)
  const showSecondary = Boolean(secondaryActionLabel && onSecondaryAction)

  return (
    <div className="empty-state-panel" role="status">
      {icon && (
        <span className="empty-state-panel__icon" aria-hidden="true">
          {icon}
        </span>
      )}
      <p className="empty-state-panel__title">{title}</p>
      <p className="empty-state-panel__copy">{description}</p>
      {(showPrimary || showSecondary) && (
        <div className="empty-state-panel__actions">
          {showPrimary && (
            <button
              type="button"
              className="btn btn--primary btn--small empty-state-panel__action"
              onClick={onAction}
            >
              {actionLabel}
            </button>
          )}
          {showSecondary && (
            <button
              type="button"
              className="btn btn--small empty-state-panel__action"
              onClick={onSecondaryAction}
            >
              {secondaryActionLabel}
            </button>
          )}
        </div>
      )}
    </div>
  )
}
