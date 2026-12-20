import { X } from 'lucide-react'
import type { EditorTab } from '@shared/contracts'
import { isTabDirty } from '@shared/editor'
import { baseName } from '@shared/project'
import { FileTypeIcon } from './fileIcons'
import './editor.css'

interface TabBarProps {
  tabs: EditorTab[]
  activePath: string | null
  onSelect: (path: string) => void
  onClose: (path: string) => void
}

/** The row of open files above the editor, with a dirty dot per unsaved tab. */
export function TabBar({ tabs, activePath, onSelect, onClose }: TabBarProps) {
  if (tabs.length === 0) return null

  return (
    <div className="tab-bar" role="tablist" aria-label="Open files">
      {tabs.map((tab) => {
        const active = tab.path === activePath
        const dirty = isTabDirty(tab)
        const name = baseName(tab.path)

        return (
          <div
            key={tab.path}
            className={`tab${active ? ' tab--active' : ''}${dirty ? ' tab--dirty' : ''}`}
          >
            <button
              type="button"
              role="tab"
              aria-selected={active}
              className="tab__select"
              title={tab.path}
              onClick={() => onSelect(tab.path)}
            >
              <FileTypeIcon name={name} size={14} />
              <span className="tab__name">{name}</span>
              {dirty && (
                <span
                  className="tab__dirty"
                  title="Unsaved changes"
                  aria-label="Unsaved changes"
                />
              )}
            </button>
            <button
              type="button"
              className="tab__close"
              aria-label={`Close ${name}${dirty ? ' (unsaved changes)' : ''}`}
              title={dirty ? 'Close tab (unsaved changes)' : 'Close tab'}
              onClick={() => onClose(tab.path)}
            >
              <X size={13} aria-hidden="true" />
            </button>
          </div>
        )
      })}
    </div>
  )
}
