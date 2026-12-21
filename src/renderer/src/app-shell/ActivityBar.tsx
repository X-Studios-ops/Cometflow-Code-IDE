import { Bot, Bug, Clock, Cpu, Database, Files, GitBranch, Globe, Monitor, MessageSquare, Network, Package, Puzzle, Rocket, Shield, Table, TestTube, Wand2, Wrench } from 'lucide-react'
import { CometMark } from './Brand'
import './app.css'

export type WorkspaceMode = 'chat' | 'code' | 'git' | 'github' | 'packages' | 'models' | 'agent' | 'extensions' | 'deploy' | 'ai' | 'codebase' | 'debug' | 'testing' | 'preview' | 'api' | 'data' | 'tools' | 'security' | 'timemachine' | 'visualizer' | 'workflow' | 'multiagent' | 'remotetools'

interface ActivityBarProps {
  mode: WorkspaceMode
  onChange: (mode: WorkspaceMode) => void
}

/** The far-left rail: app mark and the switch between Code, Source, and Chat. */
export function ActivityBar({ mode, onChange }: ActivityBarProps) {
  const itemClass = (target: WorkspaceMode): string =>
    `activity-bar__item${mode === target ? ' activity-bar__item--active' : ''}`

  return (
    <nav className="activity-bar" aria-label="Workspace views">
      <div className="activity-bar__brand">
        <CometMark size={32} />
      </div>

      <button
        type="button"
        className={itemClass('code')}
        onClick={() => onChange('code')}
        aria-current={mode === 'code' ? 'page' : undefined}
        title="Code: open a folder and edit files"
      >
        <Files size={20} aria-hidden="true" />
        <span className="activity-bar__label">Code</span>
      </button>

      <button
        type="button"
        className={itemClass('git')}
        onClick={() => onChange('git')}
        aria-current={mode === 'git' ? 'page' : undefined}
        title="GitHub Source Control &amp; Sync"
      >
        <GitBranch size={20} aria-hidden="true" />
        <span className="activity-bar__label">Source</span>
      </button>

      <button
        type="button"
        className={itemClass('github')}
        onClick={() => onChange('github')}
        aria-current={mode === 'github' ? 'page' : undefined}
        title="GitHub: pull requests, issues and actions"
      >
        <GitBranch size={20} aria-hidden="true" />
        <span className="activity-bar__label">GitHub</span>
      </button>

      <button
        type="button"
        className={itemClass('packages')}
        onClick={() => onChange('packages')}
        aria-current={mode === 'packages' ? 'page' : undefined}
        title="Packages: install and manage Python and Node packages"
      >
        <Package size={20} aria-hidden="true" />
        <span className="activity-bar__label">Packages</span>
      </button>

      <button
        type="button"
        className={itemClass('models')}
        onClick={() => onChange('models')}
        aria-current={mode === 'models' ? 'page' : undefined}
        title="Models: detect Ollama and pull free local models"
      >
        <Cpu size={20} aria-hidden="true" />
        <span className="activity-bar__label">Models</span>
      </button>

      <button
        type="button"
        className={itemClass('chat')}
        onClick={() => onChange('chat')}
        aria-current={mode === 'chat' ? 'page' : undefined}
        title="Chat: talk to your local Ollama models"
      >
        <MessageSquare size={20} aria-hidden="true" />
        <span className="activity-bar__label">Chat</span>
      </button>

      <button
        type="button"
        className={itemClass('agent')}
        onClick={() => onChange('agent')}
        aria-current={mode === 'agent' ? 'page' : undefined}
        title="Agent: propose multi-file changes for review"
      >
        <Bot size={20} aria-hidden="true" />
        <span className="activity-bar__label">Agent</span>
      </button>

      <button
        type="button"
        className={itemClass('deploy')}
        onClick={() => onChange('deploy')}
        aria-current={mode === 'deploy' ? 'page' : undefined}
        title="Deploy: publish a folder to Vercel or Cloudflare Pages"
      >
        <Rocket size={20} aria-hidden="true" />
        <span className="activity-bar__label">Deploy</span>
      </button>

      <button
        type="button"
        className={itemClass('ai')}
        onClick={() => onChange('ai')}
        aria-current={mode === 'ai' ? 'page' : undefined}
        title="AI coding: explain, fix, refactor with diff preview"
      >
        <Wand2 size={20} aria-hidden="true" />
        <span className="activity-bar__label">AI</span>
      </button>

      <button
        type="button"
        className={itemClass('debug')}
        onClick={() => onChange('debug')}
        aria-current={mode === 'debug' ? 'page' : undefined}
        title="Debug: run and debug programs"
      >
        <Bug size={20} aria-hidden="true" />
        <span className="activity-bar__label">Debug</span>
      </button>

      <button
        type="button"
        className={itemClass('testing')}
        onClick={() => onChange('testing')}
        aria-current={mode === 'testing' ? 'page' : undefined}
        title="Testing: discover and run tests"
      >
        <TestTube size={20} aria-hidden="true" />
        <span className="activity-bar__label">Test</span>
      </button>

      <button
        type="button"
        className={itemClass('preview')}
        onClick={() => onChange('preview')}
        aria-current={mode === 'preview' ? 'page' : undefined}
        title="Preview: run and view the dev server"
      >
        <Monitor size={20} aria-hidden="true" />
        <span className="activity-bar__label">Preview</span>
      </button>

      <button
        type="button"
        className={itemClass('api')}
        onClick={() => onChange('api')}
        aria-current={mode === 'api' ? 'page' : undefined}
        title="API: send HTTP requests"
      >
        <Globe size={20} aria-hidden="true" />
        <span className="activity-bar__label">API</span>
      </button>

      <button
        type="button"
        className={itemClass('data')}
        onClick={() => onChange('data')}
        aria-current={mode === 'data' ? 'page' : undefined}
        title="Data: JSON, YAML and SQLite"
      >
        <Table size={20} aria-hidden="true" />
        <span className="activity-bar__label">Data</span>
      </button>

      <button
        type="button"
        className={itemClass('security')}
        onClick={() => onChange('security')}
        aria-current={mode === 'security' ? 'page' : undefined}
        title="Security: scan and audit"
      >
        <Shield size={20} aria-hidden="true" />
        <span className="activity-bar__label">Sec</span>
      </button>

      <button
        type="button"
        className={itemClass('tools')}
        onClick={() => onChange('tools')}
        aria-current={mode === 'tools' ? 'page' : undefined}
        title="Tools: docker, wsl, ssh and sftp"
      >
        <Wrench size={20} aria-hidden="true" />
        <span className="activity-bar__label">Tools</span>
      </button>

      <button
        type="button"
        className={itemClass('codebase')}
        onClick={() => onChange('codebase')}
        aria-current={mode === 'codebase' ? 'page' : undefined}
        title="Codebase intelligence"
      >
        <Database size={20} aria-hidden="true" />
        <span className="activity-bar__label">Index</span>
      </button>

      <button
        type="button"
        className={itemClass('timemachine')}
        onClick={() => onChange('timemachine')}
        aria-current={mode === 'timemachine' ? 'page' : undefined}
        title="Time Machine: checkpoints and restore"
      >
        <Clock size={20} aria-hidden="true" />
        <span className="activity-bar__label">Time</span>
      </button>

      <button
        type="button"
        className={itemClass('visualizer')}
        onClick={() => onChange('visualizer')}
        aria-current={mode === 'visualizer' ? 'page' : undefined}
        title="Visualizer: project graph"
      >
        <Network size={20} aria-hidden="true" />
        <span className="activity-bar__label">Graph</span>
      </button>

      <button
        type="button"
        className={itemClass('workflow')}
        onClick={() => onChange('workflow')}
        aria-current={mode === 'workflow' ? 'page' : undefined}
        title="Workflow: build and run workflows"
      >
        <GitBranch size={20} aria-hidden="true" />
        <span className="activity-bar__label">Flow</span>
      </button>

      <button
        type="button"
        className={itemClass('multiagent')}
        onClick={() => onChange('multiagent')}
        aria-current={mode === 'multiagent' ? 'page' : undefined}
        title="Multi-agent collaboration"
      >
        <Bot size={20} aria-hidden="true" />
        <span className="activity-bar__label">Multi</span>
      </button>

      <button
        type="button"
        className={itemClass('remotetools')}
        onClick={() => onChange('remotetools')}
        aria-current={mode === 'remotetools' ? 'page' : undefined}
        title="Remote tools"
      >
        <Globe size={20} aria-hidden="true" />
        <span className="activity-bar__label">Remote</span>
      </button>

      <button
        type="button"
        className={itemClass('extensions')}
        onClick={() => onChange('extensions')}
        aria-current={mode === 'extensions' ? 'page' : undefined}
        title="Extensions: manage installed plugins"
      >
        <Puzzle size={20} aria-hidden="true" />
        <span className="activity-bar__label">Exts</span>
      </button>
    </nav>
  )
}
