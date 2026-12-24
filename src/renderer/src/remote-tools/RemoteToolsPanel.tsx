import { useState } from 'react'
import { Server } from 'lucide-react'
import {
  Badge,
  Button,
  EmptyState,
  Notice,
  PanelHeader,
  StatusPill,
  TextInput,
  Toolbar
} from '@renderer/ui'

type ConnState = 'idle' | 'connecting' | 'connected' | 'unreachable' | 'disconnected'

export function RemoteToolsPanel() {
  const [hosts, setHosts] = useState<string[]>([])
  const [host, setHost] = useState('')
  const [status, setStatus] = useState<ConnState>('idle')
  const [activeHost, setActiveHost] = useState<string | null>(null)
  const [showAdd, setShowAdd] = useState(false)

  const addHost = () => {
    if (!host.trim()) return
    setHosts((items) => (items.includes(host.trim()) ? items : [...items, host.trim()]))
    setHost('')
    setShowAdd(false)
  }

  const connect = (target: string) => {
    setActiveHost(target)
    setStatus('connecting')
    setStatus('unreachable')
  }

  const disconnect = () => {
    setStatus('disconnected')
    setActiveHost(null)
  }

  const tone = status === 'connected' ? 'ok' : status === 'unreachable' ? 'error' : status === 'connecting' ? 'warn' : 'idle'

  return (
    <div className="ds-panel">
      <PanelHeader
        title="Remote tools"
        subtitle="Saved hosts and connection status."
        actions={
          <Toolbar>
            <Button variant="secondary" size="sm" onClick={() => setShowAdd((value) => !value)}>
              Add host
            </Button>
          </Toolbar>
        }
      />
      {showAdd && (
        <div className="ds-card">
          <Toolbar>
            <TextInput value={host} onChange={(e) => setHost(e.target.value)} placeholder="user@host" style={{ flex: 1 }} />
            <Button size="sm" onClick={addHost}>Save</Button>
            <Button variant="ghost" size="sm" onClick={() => setShowAdd(false)}>Cancel</Button>
          </Toolbar>
        </div>
      )}
      <Toolbar>
        <StatusPill tone={tone}>{status}</StatusPill>
        {activeHost && <Badge tone="idle">{activeHost}</Badge>}
      </Toolbar>
      {status === 'unreachable' && <Notice tone="error">Host is not reachable.</Notice>}
      {hosts.length === 0 ? (
        <EmptyState icon={<Server size={20} />} title="No hosts saved" hint="Add a host to connect." actionLabel="Add host" onAction={() => setShowAdd(true)} />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
          {hosts.map((item) => (
            <div key={item} className="ds-card" style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: 'var(--text-sm)' }}>{item}</span>
              <Toolbar>
                <Button size="sm" onClick={() => connect(item)} disabled={status === 'connecting'}>Connect</Button>
                <Button variant="secondary" size="sm" onClick={disconnect} disabled={!activeHost}>Disconnect</Button>
              </Toolbar>
            </div>
          ))}
        </div>
      )}
      <p style={{ color: 'var(--muted)', fontSize: 'var(--text-sm)', margin: 0 }}>
        Status: {status}
      </p>
    </div>
  )
}
