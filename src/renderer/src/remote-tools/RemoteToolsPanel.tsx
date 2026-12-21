import { useState } from 'react'

export function RemoteToolsPanel() {
  const [hosts, setHosts] = useState<string[]>([])
  const [host, setHost] = useState('')
  const [status, setStatus] = useState('idle')

  return (
    <div className="panel">
      <h2>Remote tools</h2>
      <input value={host} onChange={(e) => setHost(e.target.value)} placeholder="user@host" />
      <button type="button" onClick={() => { if (host) { setHosts((items) => [...items, host]); setHost('') } }}>Add host</button>
      <button type="button" onClick={() => setStatus('unreachable')}>Connect</button>
      <p>Status: {status}</p>
      <ul>{hosts.map((item) => <li key={item}>{item}</li>)}</ul>
      {status === 'unreachable' && <p>Host is not reachable.</p>}
    </div>
  )
}