import { useEffect, useState } from 'react'
import { userMessageFromError } from '@shared/errors'
import { capHistory, detectLiteralToken, formatWebSocketFrame, maskSecret, parseApiCollections, substituteVariables } from '@shared/web-tools'
import {
  Badge,
  Button,
  EmptyState,
  Notice,
  PanelHeader,
  Select,
  StatusPill,
  Tabs,
  TextArea,
  TextInput,
  Toolbar
} from '@renderer/ui'

interface ApiRequest {
  id: string
  method: string
  url: string
  headers: string
  body: string
}

interface HistoryEntry {
  method: string
  url: string
  status: string
  time: number
  timestamp: number
}

interface Profile {
  name: string
  values: Record<string, string>
  secrets: string[]
}

export function ApiPanel() {
  const [tab, setTab] = useState<'http' | 'websocket'>('http')
  const [method, setMethod] = useState('GET')
  const [url, setUrl] = useState('')
  const [headers, setHeaders] = useState('')
  const [body, setBody] = useState('')
  const [response, setResponse] = useState('')
  const [status, setStatus] = useState('')
  const [time, setTime] = useState<number | null>(null)
  const [collections, setCollections] = useState<{ name: string; folders: { name: string; requests: ApiRequest[] }[] }[]>([])
  const [history, setHistory] = useState<HistoryEntry[]>([])
  const [profiles, setProfiles] = useState<Profile[]>([])
  const [activeProfile, setActiveProfile] = useState('')
  const [newKey, setNewKey] = useState('')
  const [newValue, setNewValue] = useState('')
  const [newSecret, setNewSecret] = useState(false)
  const [wsUrl, setWsUrl] = useState('')
  const [wsFrames, setWsFrames] = useState<string[]>([])
  const [wsSocketId, setWsSocketId] = useState<string | null>(null)
  const [wsMessage, setWsMessage] = useState('')

  const profileVars = (): Record<string, string> => {
    const profile = profiles.find((item) => item.name === activeProfile)
    if (!profile) return {}
    const vars: Record<string, string> = { ...profile.values }
    return vars
  }

  useEffect(() => {
    void (async () => {
      try {
        const result = await window.cometflow.project.readFile('.cometflow/api-collections.json') as { content?: string }
        const parsed = parseApiCollections(result.content ?? '[]')
        setCollections(parsed.map((collection) => ({
          name: collection.name,
          folders: collection.folders.map((folder) => ({
            name: folder.name,
            requests: folder.requests.map((request) => ({
              id: request.id,
              method: request.method,
              url: request.url,
              headers: Object.entries(request.headers).map(([key, value]) => `${key}: ${value}`).join('\n'),
              body: request.body
            }))
          }))
        })))
      } catch { /* ignore */ }
      try {
        const result = await window.cometflow.project.readFile('.cometflow/env-profiles.json') as { content?: string }
        const parsed = JSON.parse(result.content ?? '[]') as Profile[]
        setProfiles(Array.isArray(parsed) ? parsed : [])
      } catch { /* ignore */ }
      try {
        const settings = await window.cometflow.settings.get()
        setHistory(settings.apiHistory ?? [])
      } catch { /* ignore */ }
    })()
  }, [])

  useEffect(() => {
    return window.cometflow.apiClient.onWsEvent((event) => {
      if (event.type === 'open') {
        setWsFrames((prev) => [...prev, formatWebSocketFrame('received', 'connected', Date.now())])
      } else if (event.type === 'message') {
        setWsFrames((prev) => [...prev, formatWebSocketFrame('received', event.data, Date.now())])
      } else if (event.type === 'error') {
        setWsFrames((prev) => [...prev, formatWebSocketFrame('received', event.message, Date.now())])
      } else {
        setWsFrames((prev) => [...prev, formatWebSocketFrame('received', `closed: ${event.code} ${event.reason}`, Date.now())])
        setWsSocketId(null)
      }
    })
  }, [])

  const saveCollections = async (next: typeof collections) => {
    setCollections(next)
    const serializable = next.map((collection) => ({
      name: collection.name,
      folders: collection.folders.map((folder) => ({
        name: folder.name,
        requests: folder.requests.map((request) => ({
          id: request.id,
          method: request.method,
          url: request.url,
          headers: request.headers.split(/\r?\n/).reduce<Record<string, string>>((acc, line) => {
            const [key, ...rest] = line.split(':')
            if (key && rest.length) acc[key.trim()] = rest.join(':').trim()
            return acc
          }, {}),
          body: request.body
        }))
      }))
    }))
    await window.cometflow.project.writeFile('.cometflow/api-collections.json', JSON.stringify(serializable, null, 2)).catch(() => undefined)
  }

  const saveProfiles = async (next: Profile[]) => {
    setProfiles(next)
    const safe = next.map((profile) => ({ name: profile.name, values: Object.fromEntries(Object.entries(profile.values).filter(([key]) => !profile.secrets.includes(key))), secrets: profile.secrets }))
    await window.cometflow.project.writeFile('.cometflow/env-profiles.json', JSON.stringify(safe, null, 2)).catch(() => undefined)
    const settings = await window.cometflow.settings.get()
    const secrets: Record<string, string> = { ...settings.apiSecrets }
    for (const profile of next) {
      for (const key of profile.secrets) {
        secrets[`${profile.name}:${key}`] = profile.values[key] ?? ''
      }
    }
    await window.cometflow.settings.save({ ...settings, apiSecrets: secrets }).catch(() => undefined)
  }

  const send = async () => {
    const allVars = profileVars()
    const finalUrl = substituteVariables(url, allVars)
    const finalHeadersText = substituteVariables(headers, allVars)
    const finalBody = substituteVariables(body, allVars)
    try {
      const parsedHeaders = finalHeadersText.split(/\r?\n/).reduce<Record<string, string>>((acc, line) => {
        const [key, ...rest] = line.split(':')
        if (key && rest.length) acc[key.trim()] = rest.join(':').trim()
        return acc
      }, {})
      const result = await window.cometflow.apiClient.http({
        method,
        url: finalUrl,
        headers: parsedHeaders,
        body: method === 'GET' || method === 'HEAD' ? undefined : finalBody
      })
      setTime(result.timeMs)
      setStatus(`${result.status} ${result.statusText}`)
      try { setResponse(JSON.stringify(JSON.parse(result.body), null, 2)) } catch { setResponse(result.body) }
      const entry: HistoryEntry = { method, url: finalUrl, status: `${result.status} ${result.statusText}`, time: result.timeMs, timestamp: Date.now() }
      const settings = await window.cometflow.settings.get()
      const nextHistory = capHistory([...(settings.apiHistory ?? []), entry], 100)
      setHistory(nextHistory)
      await window.cometflow.settings.save({ ...settings, apiHistory: nextHistory })
    } catch (error) {
      setResponse(userMessageFromError(error))
      setStatus('Error')
    }
  }

  const saveRequest = async () => {
    if (detectLiteralToken(`${url}\n${headers}\n${body}`) && !window.confirm('This request contains a literal token. Save it as a variable instead?')) return
    const name = window.prompt('Request name')
    if (!name) return
    const request: ApiRequest = { id: crypto.randomUUID(), method, url, headers, body }
    const next = [...collections]
    if (next.length === 0) next.push({ name: 'Default', folders: [{ name: 'Root', requests: [request] }] })
    else {
      if (next[0]!.folders.length === 0) next[0]!.folders.push({ name: 'Root', requests: [] })
      next[0]!.folders[0]!.requests.push(request)
    }
    await saveCollections(next)
  }

  const loadRequest = (request: ApiRequest) => {
    setMethod(request.method)
    setUrl(request.url)
    setHeaders(request.headers)
    setBody(request.body)
  }

  const deleteRequest = async (collectionIndex: number, folderIndex: number, requestIndex: number) => {
    const next = collections.map((collection, ci) => ci !== collectionIndex ? collection : {
      ...collection,
      folders: collection.folders.map((folder, fi) => fi !== folderIndex ? folder : {
        ...folder,
        requests: folder.requests.filter((_, ri) => ri !== requestIndex)
      })
    })
    await saveCollections(next)
  }

  const addProfile = async () => {
    const name = window.prompt('Profile name')
    if (!name) return
    const next = [...profiles, { name, values: {}, secrets: [] }]
    await saveProfiles(next)
  }

  const setProfileValue = async (profileName: string, key: string, value: string, secret: boolean) => {
    const next = profiles.map((profile) => {
      if (profile.name !== profileName) return profile
      const values = { ...profile.values, [key]: value }
      const secrets = secret ? Array.from(new Set([...profile.secrets, key])) : profile.secrets.filter((item) => item !== key)
      return { ...profile, values, secrets }
    })
    await saveProfiles(next)
  }

  const connectWs = async () => {
    try {
      const result = await window.cometflow.apiClient.wsConnect(substituteVariables(wsUrl, profileVars()))
      setWsSocketId(result.socketId)
    } catch (error) {
      setWsFrames((prev) => [...prev, formatWebSocketFrame('received', userMessageFromError(error), Date.now())])
    }
  }

  const disconnectWs = async () => {
    if (!wsSocketId) return
    const socketId = wsSocketId
    setWsSocketId(null)
    try {
      await window.cometflow.apiClient.wsClose(socketId)
    } catch (error) {
      setWsFrames((prev) => [...prev, formatWebSocketFrame('received', userMessageFromError(error), Date.now())])
    }
  }

  const sendWs = async (message: string) => {
    if (!wsSocketId) return
    try {
      await window.cometflow.apiClient.wsSend(wsSocketId, substituteVariables(message, profileVars()))
      setWsFrames((prev) => [...prev, formatWebSocketFrame('sent', message, Date.now())])
    } catch (error) {
      setWsFrames((prev) => [...prev, formatWebSocketFrame('received', userMessageFromError(error), Date.now())])
    }
  }

  const statusTone = status.toLowerCase().startsWith('error') ? 'error' : status ? 'ok' : 'idle'

  const httpContent = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
      <Toolbar>
        <Select value={activeProfile} onChange={(e) => setActiveProfile(e.target.value)} style={{ width: 160 }}>
          <option value="">No profile</option>
          {profiles.map((profile) => <option key={profile.name} value={profile.name}>{profile.name}</option>)}
        </Select>
        <Button variant="secondary" size="sm" onClick={() => void addProfile()}>Add profile</Button>
        <TextInput value={newKey} onChange={(e) => setNewKey(e.target.value)} placeholder="Variable" style={{ width: 120 }} />
        <TextInput value={newValue} onChange={(e) => setNewValue(e.target.value)} placeholder="Value" style={{ width: 120 }} />
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <input type="checkbox" checked={newSecret} onChange={(e) => setNewSecret(e.target.checked)} /> Secret
        </label>
        <Button variant="secondary" size="sm" onClick={() => {
          if (!activeProfile || !newKey) return
          void setProfileValue(activeProfile, newKey, newValue, newSecret)
          setNewKey('')
          setNewValue('')
          setNewSecret(false)
        }}>Add variable</Button>
        <Button variant="secondary" size="sm" onClick={() => void saveRequest()}>Save request</Button>
      </Toolbar>
      <Toolbar>
        <Select value={method} onChange={(e) => setMethod(e.target.value)} style={{ width: 100 }}>
          {['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].map((item) => <option key={item} value={item}>{item}</option>)}
        </Select>
        <TextInput value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://api.example.com/{{path}}" style={{ flex: 1 }} />
        <Button onClick={() => void send()}>Send</Button>
      </Toolbar>
      <TextArea value={headers} onChange={(e) => setHeaders(e.target.value)} rows={4} placeholder="Header: value" />
      <TextArea value={body} onChange={(e) => setBody(e.target.value)} rows={4} placeholder='{"key":"value"}' />
      {(status || time !== null) && (
        <Toolbar>
          {status && <StatusPill tone={statusTone === 'error' ? 'error' : 'ok'}>{status}</StatusPill>}
          {time !== null && <Badge tone="idle">{time} ms</Badge>}
        </Toolbar>
      )}
      <TextArea value={response} onChange={(e) => setResponse(e.target.value)} rows={8} mono readOnly />
      <PanelHeader title="Collections" subtitle={`${collections.reduce((a, c) => a + c.folders.reduce((b, f) => b + f.requests.length, 0), 0)} saved`} />
      {collections.length === 0 ? (
        <EmptyState title="No collections" hint="Save a request to build a collection." />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
          {collections.map((collection, ci) => (
            <div key={ci} className="ds-card">
              <strong>{collection.name}</strong>
              {collection.folders.map((folder, fi) => (
                <div key={fi}>
                  <em style={{ color: 'var(--muted)' }}>{folder.name}</em>
                  {folder.requests.map((request, ri) => (
                    <Toolbar key={request.id}>
                      <Button variant="ghost" size="sm" onClick={() => loadRequest(request)}>
                        {request.method} {request.url}
                      </Button>
                      <Button variant="danger" size="sm" onClick={() => void deleteRequest(ci, fi, ri)}>Delete</Button>
                    </Toolbar>
                  ))}
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
      <PanelHeader title="Profiles" subtitle={`${profiles.length} configured`} />
      {profiles.length === 0 ? (
        <EmptyState title="No profiles" hint="Add a profile to store variables and secrets." actionLabel="Add profile" onAction={() => void addProfile()} />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
          {profiles.map((profile) => (
            <div key={profile.name} className="ds-card">
              <strong>{profile.name}</strong>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-2)' }}>
                {Object.entries(profile.values).map(([key, value]) => (
                  <Badge key={key} tone={profile.secrets.includes(key) ? 'warn' : 'idle'}>
                    {key}={profile.secrets.includes(key) ? maskSecret(value) : value}
                  </Badge>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
      <PanelHeader title="History" subtitle={`${history.length} entries`} />
      {history.length === 0 ? (
        <EmptyState title="No history" hint="Send a request to record history." />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
          {history.map((entry, index) => (
            <Button key={index} variant="ghost" size="sm" onClick={() => { setMethod(entry.method); setUrl(entry.url) }}>
              {entry.method} {entry.url} - {entry.status} ({entry.time} ms)
            </Button>
          ))}
          <Button variant="secondary" size="sm" onClick={async () => {
            const settings = await window.cometflow.settings.get()
            await window.cometflow.settings.save({ ...settings, apiHistory: [] })
            setHistory([])
          }}>Clear history</Button>
        </div>
      )}
      <Notice tone="info">Secrets are masked and stored in local settings, not workspace files.</Notice>
    </div>
  )

  const wsContent = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
      <Toolbar>
        <TextInput value={wsUrl} onChange={(e) => setWsUrl(e.target.value)} placeholder="wss://example.com/socket" style={{ flex: 1 }} />
        <Button onClick={() => void connectWs()} disabled={wsSocketId !== null}>Connect</Button>
        <Button variant="secondary" onClick={() => void disconnectWs()}>Disconnect</Button>
        <StatusPill tone={wsSocketId ? 'ok' : 'idle'}>{wsSocketId ? 'Connected' : 'Idle'}</StatusPill>
      </Toolbar>
      <Toolbar>
        <TextInput value={wsMessage} onChange={(e) => setWsMessage(e.target.value)} placeholder="Message" style={{ flex: 1 }} />
        <Button onClick={() => { void sendWs(wsMessage); setWsMessage('') }}>Send</Button>
      </Toolbar>
      {wsFrames.length === 0 ? (
        <EmptyState title="No frames" hint="Connect to a socket to see frames." />
      ) : (
        <pre className="ds-textarea--mono" style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{wsFrames.join('\n')}</pre>
      )}
    </div>
  )

  return (
    <div className="ds-panel">
      <PanelHeader title="API client" subtitle="Test HTTP and WebSocket endpoints." />
      <Tabs
        tabs={[
          { id: 'http', label: 'HTTP', content: httpContent },
          { id: 'websocket', label: 'WebSocket', content: wsContent }
        ]}
        active={tab}
        onChange={(value) => setTab(value as 'http' | 'websocket')}
      />
    </div>
  )
}
