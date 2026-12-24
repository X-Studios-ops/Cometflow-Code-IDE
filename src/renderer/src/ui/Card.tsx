import { type ReactNode } from 'react'
import './design-system.css'

export interface CardProps {
  children: ReactNode
  className?: string
}

export function Card({ children, className }: CardProps) {
  return <div className={['ds-card', className ?? ''].filter(Boolean).join(' ')}>{children}</div>
}
