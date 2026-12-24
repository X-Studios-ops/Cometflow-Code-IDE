import { type ReactNode } from 'react'
import './design-system.css'

export interface TabItem {
  id: string
  label: string
  content?: ReactNode
}

export interface TabsProps {
  tabs: TabItem[]
  active: string
  onChange: (id: string) => void
}

export function Tabs({ tabs, active, onChange }: TabsProps) {
  const activeTab = tabs.find((tab) => tab.id === active)
  return (
    <div>
      <div className="ds-tabs" role="tablist">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={tab.id === active}
            className={`ds-tab${tab.id === active ? ' ds-tab--active' : ''}`}
            onClick={() => onChange(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>
      {activeTab?.content && <div role="tabpanel">{activeTab.content}</div>}
    </div>
  )
}
