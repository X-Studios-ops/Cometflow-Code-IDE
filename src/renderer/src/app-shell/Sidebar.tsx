import type { ReactNode } from 'react'
import { HelpCircle, Plus, Settings2, X } from 'lucide-react'
import type { ChatThread } from '@shared/contracts'
import { ThreadList } from '@renderer/workspace/ThreadList'
import './app.css'

interface SidebarProps {
  open?: boolean
  onClose?: () => void
  threads: ChatThread[]
  activeThreadId: string | null
  streamingThreadId: string | null
  onSelectThread: (id: string) => void
  onDeleteThread: (id: string) => void
  onNewChat: () => void
  onOpenSettings: () => void
  onOpenHelp: () => void
  modelPicker: ReactNode
}

/** The left rail: brand, new chat, model picker, local chats, and settings. */
export function Sidebar({
  open = false,
  onClose,
  threads,
  activeThreadId,
  streamingThreadId,
  onSelectThread,
  onDeleteThread,
  onNewChat,
  onOpenSettings,
  onOpenHelp,
  modelPicker
}: SidebarProps) {
  return (
    <aside className={`sidebar${open ? ' sidebar--open' : ''}`} aria-label="Workspace">
      {onClose && (
        <button
          type="button"
          className="sidebar__close"
          onClick={onClose}
          aria-label="Close chats"
          title="Close"
        >
          <X size={16} aria-hidden="true" />
        </button>
      )}
      <button type="button" className="sidebar__new-chat" onClick={onNewChat} title="New chat">
        <Plus size={18} strokeWidth={2.5} aria-hidden="true" />
        <span className="sidebar__new-chat__label">New chat</span>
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
        <button type="button" className="sidebar__settings" onClick={onOpenHelp} title="Help">
          <HelpCircle size={17} aria-hidden="true" />
          <span className="sidebar__settings__label">Help</span>
        </button>
        <button type="button" className="sidebar__settings" onClick={onOpenSettings} title="Settings">
          <Settings2 size={17} aria-hidden="true" />
          <span className="sidebar__settings__label">Settings</span>
        </button>
        <p className="sidebar__credit">Built by X Studios Ops</p>
      </div>
    </aside>
  )
}
