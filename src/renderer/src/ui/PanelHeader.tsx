import { type ReactNode } from 'react'
import './design-system.css'

export interface PanelHeaderProps {
  title: string
  subtitle?: string
  actions?: ReactNode
}

export function PanelHeader({ title, subtitle, actions }: PanelHeaderProps) {
  return (
    <header className="ds-panel-header">
      <div className="ds-panel-header__text">
        <h2 className="ds-panel-header__title">{title}</h2>
        {subtitle && <p className="ds-panel-header__subtitle">{subtitle}</p>}
      </div>
      {actions && <div className="ds-panel-header__actions">{actions}</div>}
    </header>
  )
}
