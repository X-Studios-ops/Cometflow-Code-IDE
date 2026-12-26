import {
  Bot,
  Bug,
  Clock,
  Database,
  Files,
  FlaskConical,
  GitBranch,
  GitPullRequest,
  MessageSquare,
  Microchip,
  Monitor,
  Network,
  Package,
  Puzzle,
  Rocket,
  Shield,
  Table,
  WandSparkles,
  Webhook,
  Wifi,
  Wrench,
  Users,
  Workflow as WorkflowIcon,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { CometMark } from './Brand'
import './app.css'

export type WorkspaceMode = 'chat' | 'code' | 'git' | 'github' | 'packages' | 'models' | 'agent' | 'extensions' | 'deploy' | 'ai' | 'codebase' | 'debug' | 'testing' | 'preview' | 'api' | 'data' | 'tools' | 'security' | 'timemachine' | 'visualizer' | 'workflow' | 'multiagent' | 'remotetools'

export interface ActivityBarItem {
  mode: WorkspaceMode
  label: string
  title: string
  ariaLabel: string
  iconId: string
  /** Canonical serialization of the icon's SVG nodes, used to detect duplicate glyphs. */
  paths: string[]
  Icon: LucideIcon
}

export const ACTIVITY_BAR_ITEMS: ActivityBarItem[] = [
  { mode: 'code', label: 'Code', title: 'Code', ariaLabel: 'Code', iconId: 'files', paths: ["path|d=M15 2h-4a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V8","path|d=M16.706 2.706A2.4 2.4 0 0 0 15 2v5a1 1 0 0 0 1 1h5a2.4 2.4 0 0 0-.706-1.706z", "path|d=M5 7a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h8a2 2 0 0 0 1.732-1"], Icon: Files },
  { mode: 'git', label: 'Source', title: 'Source', ariaLabel: 'Source', iconId: 'git-branch', paths: ["path|d=M15 6a9 9 0 0 0-9 9V3","circle|cx=18;cy=6;r=3","circle|cx=6;cy=18;r=3"], Icon: GitBranch },
  { mode: 'github', label: 'GitHub', title: 'GitHub', ariaLabel: 'GitHub', iconId: 'git-pull-request', paths: ["circle|cx=18;cy=18;r=3","circle|cx=6;cy=6;r=3","path|d=M13 6h3a2 2 0 0 1 2 2v7","line|x1=6;x2=6;y1=9;y2=21"], Icon: GitPullRequest },
  { mode: 'packages', label: 'Packages', title: 'Packages', ariaLabel: 'Packages', iconId: 'package', paths: ["path|d=M11 21.73a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73z","path|d=M12 22V12","polyline|points=3.29 7 12 12 20.71 7","path|d=m7.5 4.27 9 5.15"], Icon: Package },
  { mode: 'models', label: 'Models', title: 'Models', ariaLabel: 'Models', iconId: 'microchip', paths: ["path|d=M10 12h4","path|d=M10 17h4","path|d=M10 7h4","path|d=M18 12h2","path|d=M18 18h2","path|d=M18 6h2","path|d=M4 12h2","path|d=M4 18h2","path|d=M4 6h2","rect|height=20;rx=2;width=12;x=6;y=2"], Icon: Microchip },
  { mode: 'chat', label: 'Chat', title: 'Chat', ariaLabel: 'Chat', iconId: 'message-square', paths: ["path|d=M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z"], Icon: MessageSquare },
  { mode: 'agent', label: 'Agent', title: 'Agent', ariaLabel: 'Agent', iconId: 'bot', paths: ["path|d=M12 8V4H8","rect|height=12;rx=2;width=16;x=4;y=8","path|d=M2 14h2","path|d=M20 14h2","path|d=M15 13v2","path|d=M9 13v2"], Icon: Bot },
  { mode: 'deploy', label: 'Deploy', title: 'Deploy', ariaLabel: 'Deploy', iconId: 'rocket', paths: ["path|d=M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5","path|d=M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09","path|d=M9 12a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.4 22.4 0 0 1-4 2z","path|d=M9 12H4s.55-3.03 2-4c1.62-1.08 5 .05 5 .05"], Icon: Rocket },
  { mode: 'ai', label: 'AI', title: 'AI', ariaLabel: 'AI', iconId: 'wand-sparkles', paths: ["path|d=m21.64 3.64-1.28-1.28a1.21 1.21 0 0 0-1.72 0L2.36 18.64a1.21 1.21 0 0 0 0 1.72l1.28 1.28a1.2 1.2 0 0 0 1.72 0L21.64 5.36a1.2 1.2 0 0 0 0-1.72","path|d=m14 7 3 3","path|d=M5 6v4","path|d=M19 14v4","path|d=M10 2v2","path|d=M7 8H3","path|d=M21 16h-4","path|d=M11 3H9"], Icon: WandSparkles },
  { mode: 'debug', label: 'Debug', title: 'Debug', ariaLabel: 'Debug', iconId: 'bug', paths: ["path|d=M12 20v-9","path|d=M14 7a4 4 0 0 1 4 4v3a6 6 0 0 1-12 0v-3a4 4 0 0 1 4-4z","path|d=M14.12 3.88 16 2","path|d=M21 21a4 4 0 0 0-3.81-4","path|d=M21 5a4 4 0 0 1-3.55 3.97","path|d=M22 13h-4","path|d=M3 21a4 4 0 0 1 3.81-4","path|d=M3 5a4 4 0 0 0 3.55 3.97","path|d=M6 13H2","path|d=m8 2 1.88 1.88","path|d=M9 7.13V6a3 3 0 1 1 6 0v1.13"], Icon: Bug },
  { mode: 'testing', label: 'Test', title: 'Test', ariaLabel: 'Test', iconId: 'flask-conical', paths: ["path|d=M14 2v6a2 2 0 0 0 .245.96l5.51 10.08A2 2 0 0 1 18 22H6a2 2 0 0 1-1.755-2.96l5.51-10.08A2 2 0 0 0 10 8V2","path|d=M6.453 15h11.094","path|d=M8.5 2h7"], Icon: FlaskConical },
  { mode: 'preview', label: 'Preview', title: 'Preview', ariaLabel: 'Preview', iconId: 'monitor', paths: ["rect|height=14;rx=2;width=20;x=2;y=3","line|x1=8;x2=16;y1=21;y2=21","line|x1=12;x2=12;y1=17;y2=21"], Icon: Monitor },
  { mode: 'api', label: 'API', title: 'API', ariaLabel: 'API', iconId: 'webhook', paths: ["path|d=M18 16.98h-5.99c-1.1 0-1.95.94-2.48 1.9A4 4 0 0 1 2 17c.01-.7.2-1.4.57-2","path|d=m6 17 3.13-5.78c.53-.97.1-2.18-.5-3.1a4 4 0 1 1 6.89-4.06","path|d=m12 6 3.13 5.73C15.66 12.7 16.9 13 18 13a4 4 0 0 1 0 8"], Icon: Webhook },
  { mode: 'data', label: 'Data', title: 'Data', ariaLabel: 'Data', iconId: 'table', paths: ["path|d=M12 3v18","rect|height=18;rx=2;width=18;x=3;y=3","path|d=M3 9h18","path|d=M3 15h18"], Icon: Table },
  { mode: 'security', label: 'Sec', title: 'Sec', ariaLabel: 'Sec', iconId: 'shield', paths: ["path|d=M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"], Icon: Shield },
  { mode: 'tools', label: 'Tools', title: 'Tools', ariaLabel: 'Tools', iconId: 'wrench', paths: ["path|d=M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.106-3.105c.32-.322.863-.22.983.218a6 6 0 0 1-8.259 7.057l-7.91 7.91a1 1 0 0 1-2.999-3l7.91-7.91a6 6 0 0 1 7.057-8.259c.438.12.54.662.219.984z"], Icon: Wrench },
  { mode: 'codebase', label: 'Index', title: 'Index', ariaLabel: 'Index', iconId: 'database', paths: ["ellipse|cx=12;cy=5;rx=9;ry=3","path|d=M3 5v14a9 3 0 0 0 18 0V5","path|d=M3 12a9 3 0 0 0 18 0"], Icon: Database },
  { mode: 'timemachine', label: 'Time', title: 'Time', ariaLabel: 'Time', iconId: 'clock', paths: ["circle|cx=12;cy=12;r=10","path|d=M12 6v6l4 2"], Icon: Clock },
  { mode: 'visualizer', label: 'Graph', title: 'Graph', ariaLabel: 'Graph', iconId: 'network', paths: ["rect|height=6;rx=1;width=6;x=16;y=16","rect|height=6;rx=1;width=6;x=2;y=16","rect|height=6;rx=1;width=6;x=9;y=2","path|d=M5 16v-3a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v3","path|d=M12 12V8"], Icon: Network },
  { mode: 'workflow', label: 'Flow', title: 'Flow', ariaLabel: 'Flow', iconId: 'workflow', paths: ["rect|height=8;rx=2;width=8;x=3;y=3","path|d=M7 11v4a2 2 0 0 0 2 2h4","rect|height=8;rx=2;width=8;x=13;y=13"], Icon: WorkflowIcon },
  { mode: 'multiagent', label: 'Multi', title: 'Multi', ariaLabel: 'Multi', iconId: 'users', paths: ["path|d=M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2","path|d=M16 3.128a4 4 0 0 1 0 7.744","path|d=M22 21v-2a4 4 0 0 0-3-3.87","circle|cx=9;cy=7;r=4"], Icon: Users },
  { mode: 'remotetools', label: 'Remote', title: 'Remote', ariaLabel: 'Remote', iconId: 'wifi', paths: ["path|d=M12 20h.01","path|d=M2 8.82a15 15 0 0 1 20 0","path|d=M5 12.859a10 10 0 0 1 14 0","path|d=M8.5 16.429a5 5 0 0 1 7 0"], Icon: Wifi },
  { mode: 'extensions', label: 'Exts', title: 'Exts', ariaLabel: 'Exts', iconId: 'puzzle', paths: ["path|d=M15.39 4.39a1 1 0 0 0 1.68-.474 2.5 2.5 0 1 1 3.014 3.015 1 1 0 0 0-.474 1.68l1.683 1.682a2.414 2.414 0 0 1 0 3.414L19.61 15.39a1 1 0 0 1-1.68-.474 2.5 2.5 0 1 0-3.014 3.015 1 1 0 0 1 .474 1.68l-1.683 1.682a2.414 2.414 0 0 1-3.414 0L8.61 19.61a1 1 0 0 0-1.68.474 2.5 2.5 0 1 1-3.014-3.015 1 1 0 0 0 .474-1.68l-1.683-1.682a2.414 2.414 0 0 1 0-3.414L4.39 8.61a1 1 0 0 1 1.68.474 2.5 2.5 0 1 0 3.014-3.015 1 1 0 0 1-.474-1.68l1.683-1.682a2.414 2.414 0 0 1 3.414 0z"], Icon: Puzzle },
]

interface ActivityBarProps {
  mode: WorkspaceMode
  onChange: (mode: WorkspaceMode) => void
}

export function ActivityBar({ mode, onChange }: ActivityBarProps) {
  const itemClass = (target: WorkspaceMode): string =>
    `activity-bar__item${mode === target ? ' activity-bar__item--active' : ''}`

  return (
    <nav className="activity-bar" aria-label="Workspace views">
      <div className="activity-bar__brand">
        <CometMark size={32} />
      </div>
      {ACTIVITY_BAR_ITEMS.map((item) => (
        <button
          key={item.mode}
          type="button"
          className={itemClass(item.mode)}
          onClick={() => onChange(item.mode)}
          aria-current={mode === item.mode ? 'page' : undefined}
          title={item.title}
          aria-label={item.ariaLabel}
        >
          <item.Icon size={20} aria-hidden="true" />
          <span className="activity-bar__label">{item.label}</span>
        </button>
      ))}
    </nav>
  )
}