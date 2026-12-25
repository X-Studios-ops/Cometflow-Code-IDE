import { useCallback, useEffect, useState } from 'react'
import { Plug, Plus, RefreshCw, Trash2 } from 'lucide-react'
import { PanelEmptyState, PanelHeader } from '@renderer/ui'
import type { McpServerStatus } from '@shared/mcp'
import { userMessageFromError } from '@shared/errors'
import '@renderer/ui/design-system.css'

interface McpServer {
  name: string
  transport: 'stdio' | 'http'
  command?: string
  args?: string[]
  url?: string
}

interface McpPanelProps {
  folderPath: string | null
}

const CONFIG_PATH = '.cometflow/mcp.json'

const STATE_LABEL: Record<McpServerStatus['state'], string> = {
  connecting: 'Connecting…',
  ready: 'Ready',
  error: 'Error'
}

export function McpPanel({ folderPath }: McpPanelProps) {
  const [servers, setServers] = useState<McpServer[]>([])
  const [statuses, setStatuses] = useState<McpServerStatus[]>([])
  const [busy, setBusy] = useState(false)
  const [name, setName] = useState('')
  const [transport, setTransport] = useState<'stdio' | 'http'>('stdio')
  const [command, setCommand] = useState('')
  const [args, setArgs] = useState('')
  const [url, setUrl] = useState('')
  const [error, setError] = useState<string | null>(null)

  const connect = useCallback(
    async (mode: 'list' | 'refresh'): Promise<void> => {
      if (!folderPath) return
      setBusy(true)
      try {
        const next = await window.cometflow.mcp[mode]()
        setStatuses(next)
        setError(null)
      } catch (caught) {
        setStatuses([])
        setError(userMessageFromError(caught))
      } finally {
        setBusy(false)
      }
    },
    [folderPath]
  )

  useEffect(() => {
    if (!folderPath) {
      setServers([])
      setStatuses([])
      setError(null)
      return
    }
    let cancelled = false
    void (async () => {
      try {
        const opened = await window.cometflow.project.readFile(CONFIG_PATH)
        const parsed = JSON.parse(opened.content) as { servers?: McpServer[] }
        if (!cancelled) setServers(parsed.servers ?? [])
      } catch {
        if (!cancelled) setServers([])
      }
    })()
    void connect('list')
    return () => {
      cancelled = true
    }
  }, [folderPath, connect])

  const persist = async (next: McpServer[]): Promise<void> => {
    if (!folderPath) return
    await window.cometflow.project.createFolder('', '.cometflow').catch(() => undefined)
    await window.cometflow.project.applyWrite(CONFIG_PATH, JSON.stringify({ servers: next }, null, 2))
    setServers(next)
  }

  const addServer = async (): Promise<void> => {
    if (!folderPath) return
    if (name.trim().length === 0) {
      setError('Enter a server name.')
      return
    }
    if (transport === 'stdio' && command.trim().length === 0) {
      setError('Enter a stdio command.')
      return
    }
    if (transport === 'http' && url.trim().length === 0) {
      setError('Enter an HTTP URL.')
      return
    }
    setError(null)
    const server: McpServer = {
      name: name.trim(),
      transport,
      ...(transport === 'stdio'
        ? { command: command.trim(), args: args.split(/\s+/).filter(Boolean) }
        : { url: url.trim() })
    }
    try {
      await persist([...servers, server])
      setName('')
      setCommand('')
      setArgs('')
      setUrl('')
      await connect('refresh')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught))
    }
  }

  const removeServer = async (index: number): Promise<void> => {
    try {
      await persist(servers.filter((_, i) => i !== index))
      await connect('refresh')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught))
    }
  }

  if (!folderPath) {
    return (
      <div className="ds-panel">
        <PanelHeader title="MCP tools" subtitle="Connect MCP servers." />
        <PanelEmptyState title="No folder open" description="Open a folder to configure MCP servers." />
      </div>
    )
  }

  const statusByName = new Map(statuses.map((status) => [status.name, status]))

  return (
    <div className="ds-panel" aria-label="MCP tools">
      <PanelHeader title="MCP tools" subtitle="Add stdio or HTTP MCP servers and see their tools." />
      {error && <p className="ds-notice ds-notice--error" role="alert">{error}</p>}
      <section className="ds-card">
        <div className="ds-toolbar">
          <input className="ds-input" placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} aria-label="Server name" />
          <select className="ds-select" value={transport} onChange={(e) => setTransport(e.target.value as 'stdio' | 'http')} aria-label="Transport">
            <option value="stdio">stdio</option>
            <option value="http">http</option>
          </select>
        </div>
        {transport === 'stdio' ? (
          <div className="ds-toolbar">
            <input className="ds-input" placeholder="Command" value={command} onChange={(e) => setCommand(e.target.value)} aria-label="Command" />
            <input className="ds-input" placeholder="Args (space separated)" value={args} onChange={(e) => setArgs(e.target.value)} aria-label="Args" />
          </div>
        ) : (
          <div className="ds-toolbar">
            <input className="ds-input" placeholder="URL" value={url} onChange={(e) => setUrl(e.target.value)} aria-label="URL" />
          </div>
        )}
        <div className="ds-toolbar">
          <button type="button" className="ds-btn ds-btn--primary ds-btn--sm" onClick={() => void addServer()}>
            <Plus size={13} aria-hidden="true" /> Add server
          </button>
        </div>
      </section>
      <section className="ds-card">
        <header className="ds-panel-header__actions">
          <Plug size={14} aria-hidden="true" />
          <strong>Servers</strong>
          <button
            type="button"
            className="ds-btn ds-btn--ghost ds-btn--sm"
            onClick={() => void connect('refresh')}
            disabled={busy}
            aria-label="Refresh and reconnect MCP servers"
          >
            <RefreshCw size={13} aria-hidden="true" /> {busy ? 'Connecting…' : 'Refresh / Reconnect'}
          </button>
        </header>
        {servers.length === 0 ? (
          <p className="ds-empty__hint">No MCP servers configured.</p>
        ) : (
          <ul className="ds-list">
            {servers.map((server, index) => {
              const status = statusByName.get(server.name)
              const state: McpServerStatus['state'] = busy && !status ? 'connecting' : status?.state ?? 'connecting'
              return (
                <li key={index} className="ds-list__item">
                  <div className="mcp-server">
                    <div className="mcp-server__head">
                      <span>{server.name} ({server.transport})</span>
                      <span className={`mcp-server__state mcp-server__state--${state}`} role="status">
                        {STATE_LABEL[state]}
                      </span>
                      <button type="button" className="ds-btn ds-btn--ghost ds-btn--sm" onClick={() => void removeServer(index)}>
                        <Trash2 size={13} aria-hidden="true" /> Remove
                      </button>
                    </div>
                    {status?.error && (
                      <p className="ds-notice ds-notice--error" role="alert">{status.error}</p>
                    )}
                    {status && status.tools.length > 0 && (
                      <ul className="mcp-tools" aria-label={`Tools from ${server.name}`}>
                        {status.tools.map((tool) => (
                          <li key={tool.name} className="mcp-tools__item">
                            <code>{tool.name}</code>
                            {tool.description && <span> — {tool.description}</span>}
                          </li>
                        ))}
                      </ul>
                    )}
                    {status && status.state === 'ready' && status.tools.length === 0 && (
                      <p className="ds-empty__hint">Connected. This server lists no tools.</p>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </div>
  )
}
