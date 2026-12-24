import { type ReactNode } from 'react'
import './design-system.css'

export type BadgeTone = 'ok' | 'warn' | 'error' | 'idle'

export interface BadgeProps {
  tone?: BadgeTone
  children: ReactNode
}

export function Badge({ tone = 'idle', children }: BadgeProps) {
  return <span className={`ds-badge ds-badge--${tone}`}>{children}</span>
}

export function StatusPill({ tone = 'idle', children }: BadgeProps) {
  return <Badge tone={tone}>{children}</Badge>
}
