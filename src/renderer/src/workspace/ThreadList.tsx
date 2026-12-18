import { Trash2 } from 'lucide-react'
import type { ChatThread } from '@shared/contracts'
import './workspace.css'

interface ThreadListProps {
  threads: ChatThread[]
  activeThreadId: string | null
  streamingThreadId: string | null
  onSelectThread: (id: string) => void
  onDeleteThread: (id: string) => void
}

/** The list of saved local conversations in the sidebar. */
export function ThreadList({
  threads,
  activeThreadId,
  streamingThreadId,
  onSelectThread,
  onDeleteThread
}: ThreadListProps) {
  if (threads.length === 0) {
    return <p className="thread-list__empty">Your conversations will appear here.</p>
  }

  const requestDelete = (thread: ChatThread): void => {
    const confirmed = window.confirm(`Delete "${thread.title}"? This cannot be undone.`)
    if (confirmed) onDeleteThread(thread.id)
  }

  return (
    <ul className="thread-list">
      {threads.map((thread) => {
        const active = thread.id === activeThreadId
        const streaming = thread.id === streamingThreadId

        return (
          <li key={thread.id} className={`thread-item${active ? ' thread-item--active' : ''}`}>
            <button
              type="button"
              className="thread-item__select"
              onClick={() => onSelectThread(thread.id)}
              aria-current={active ? 'true' : undefined}
              title={thread.title}
            >
              {streaming && <span className="thread-item__live" aria-hidden="true" />}
              <span className="thread-item__title">{thread.title}</span>
              {streaming && <span className="sr-only">Reply in progress</span>}
            </button>
            <button
              type="button"
              className="thread-item__delete"
              onClick={() => requestDelete(thread)}
              aria-label={`Delete chat: ${thread.title}`}
              title="Delete chat"
            >
              <Trash2 size={15} aria-hidden="true" />
            </button>
          </li>
        )
      })}
    </ul>
  )
}
