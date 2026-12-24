import { type ReactNode } from 'react'
import './design-system.css'

export type NoticeTone = 'info' | 'ok' | 'error'

export interface NoticeProps {
  tone?: NoticeTone
  children: ReactNode
}

export function Notice({ tone = 'info', children }: NoticeProps) {
  const cls = tone === 'error' ? 'ds-notice ds-notice--error' : tone === 'ok' ? 'ds-notice ds-notice--ok' : 'ds-notice'
  return <div className={cls} role="status">{children}</div>
}
