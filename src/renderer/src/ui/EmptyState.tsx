import { type ReactNode } from 'react'
import './empty-state.css'
import './design-system.css'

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

export interface EmptyStateProps {
  icon?: ReactNode
  title: string
  hint?: string
  actionLabel?: string
  onAction?: () => void
}

/** Design-system empty state: icon, title, hint, optional action. */
export function EmptyState({ icon, title, hint, actionLabel, onAction }: EmptyStateProps) {
  return (
    <div className="ds-empty" role="status">
      {icon && <span className="ds-empty__icon" aria-hidden="true">{icon}</span>}
      <p className="ds-empty__title">{title}</p>
      {hint && <p className="ds-empty__hint">{hint}</p>}
      {actionLabel && onAction && (
        <div className="ds-empty__actions">
          <button type="button" className="ds-btn ds-btn--primary ds-btn--sm" onClick={onAction}>
            {actionLabel}
          </button>
        </div>
      )}
    </div>
  )
}
