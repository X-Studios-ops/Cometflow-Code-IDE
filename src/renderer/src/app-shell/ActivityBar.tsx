import {
  BookOpen,
  Brain,
  Bug,
  Code2,
  Database,
  GitBranch,
  Globe,
  Package,
  Plug,
  Settings,
  Terminal,
  TestTube
} from 'lucide-react'
import { Tooltip } from '@renderer/ui'

export type ActivityView =
  | 'files'
  | 'search'
  | 'git'
  | 'ai'
  | 'terminal'
  | 'data'
  | 'api'
  | 'extensions'
  | 'remote'
  | 'testing'
  | 'settings'

const ITEMS: { id: ActivityView; label: string; icon: typeof Code2 }[] = [
  { id: 'files', label: 'File Explorer', icon: Code2 },
  { id: 'search', label: 'Search', icon: BookOpen },
  { id: 'git', label: 'Source Control', icon: GitBranch },
  { id: 'ai', label: 'AI Coding', icon: Brain },
  { id: 'terminal', label: 'Terminal', icon: Terminal },
  { id: 'data', label: 'Data Tools', icon: Database },
  { id: 'api', label: 'API Client', icon: Globe },
  { id: 'extensions', label: 'Extensions', icon: Plug },
  { id: 'remote', label: 'Remote Tools', icon: Package },
  { id: 'testing', label: 'Testing', icon: TestTube },
  { id: 'settings', label: 'Settings', icon: Settings }
]

interface Props {
  active: ActivityView
  onSelect: (view: ActivityView) => void
}

export function ActivityBar({ active, onSelect }: Props) {
  return (
    <nav className="activity-bar" aria-label="Activity bar">
      {ITEMS.map((item) => {
        const Icon = item.icon
        return (
          <Tooltip key={item.id} label={item.label}>
            <button
              type="button"
              className={`activity-bar__item${active === item.id ? ' activity-bar__item--active' : ''}`}
              onClick={() => onSelect(item.id)}
              aria-label={item.label}
              aria-current={active === item.id}
            >
              <Icon size={18} />
            </button>
          </Tooltip>
        )
      })}
    </nav>
  )
}
