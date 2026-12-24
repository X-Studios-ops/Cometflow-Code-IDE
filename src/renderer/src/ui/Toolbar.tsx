import { type ReactNode } from 'react'
import './design-system.css'

export interface ToolbarProps {
  children: ReactNode
}

export function Toolbar({ children }: ToolbarProps) {
  return <div className="ds-toolbar">{children}</div>
}
