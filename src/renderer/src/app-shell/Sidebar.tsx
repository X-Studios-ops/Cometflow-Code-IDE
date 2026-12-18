import type { ReactNode } from 'react'
import { Plus, Settings2 } from 'lucide-react'
import type { ChatThread } from '@shared/contracts'
import { ThreadList } from '@renderer/workspace/ThreadList'
import { CometMark } from './Brand'
import './app.css'

interface SidebarProps {
  threads: ChatThread[]
  activeThreadId: string | null
  streamingThreadId: string | null
  onSelectThread: (id: string) => void
  onDeleteThread: (id: string) => void
  onNewChat: () => void
  onOpenSettings: () => void
  modelPicker: ReactNode
}

/** The left rail: brand, new chat, model picker, local chats, and settings. */
export function Sidebar({
  threads,
  activeThreadId,
  streamingThreadId,
  onSelectThread,
  onDeleteThread,
  onNewChat,
  onOpenSettings,
  modelPicker
}: SidebarProps) {
  return (
    <aside className="sidebar" aria-label="Workspace">
      <div className="sidebar__brand">
        <CometMark size={36} />
        <span className="sidebar__brand-name">Cometflow</span>
        <span className="sidebar__brand-edition">IDE</span>
      </div>

      <button type="button" className="sidebar__new-chat" onClick={onNewChat}>
        <Plus size={18} strokeWidth={2.5} aria-hidden="true" />
        <span>New chat</span>
      </button>

      <section className="sidebar__section" aria-labelledby="sidebar-model-label">
        <h2 id="sidebar-model-label" className="sidebar__label">
          Model
        </h2>
        {modelPicker}
      </section>

      <section
        className="sidebar__section sidebar__section--chats"
        aria-labelledby="sidebar-chats-label"
      >
        <h2 id="sidebar-chats-label" className="sidebar__label">
          Chats
        </h2>
        <div className="sidebar__threads">
          <ThreadList
            threads={threads}
            activeThreadId={activeThreadId}
            streamingThreadId={streamingThreadId}
            onSelectThread={onSelectThread}
            onDeleteThread={onDeleteThread}
          />
        </div>
      </section>

      <div className="sidebar__footer">
        <button type="button" className="sidebar__settings" onClick={onOpenSettings}>
          <Settings2 size={17} aria-hidden="true" />
          <span>Settings</span>
        </button>
        <p className="sidebar__credit">Built by X Studios Ops</p>
      </div>
    </aside>
  )
}
