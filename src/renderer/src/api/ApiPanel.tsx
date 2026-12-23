import { useEffect, useState } from 'react'
import { userMessageFromError } from '@shared/errors'
import { capHistory, detectLiteralToken, formatWebSocketFrame, maskSecret, parseApiCollections, substituteVariables } from '@shared/web-tools'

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

  return (
    <section className="panel">
      <h2>API client</h2>
      <div className="panel__toolbar">
        <button type="button" onClick={() => setTab('http')}>HTTP</button>
        <button type="button" onClick={() => setTab('websocket')}>WebSocket</button>
      </div>

      {tab === 'http' ? (
        <>
          <div className="panel__toolbar">
            <select value={activeProfile} onChange={(e) => setActiveProfile(e.target.value)}>
              <option value="">No profile</option>
              {profiles.map((profile) => <option key={profile.name} value={profile.name}>{profile.name}</option>)}
            </select>
            <button type="button" onClick={() => void addProfile()}>Add profile</button>
            <input value={newKey} onChange={(e) => setNewKey(e.target.value)} placeholder="Variable" />
            <input value={newValue} onChange={(e) => setNewValue(e.target.value)} placeholder="Value" />
            <label><input type="checkbox" checked={newSecret} onChange={(e) => setNewSecret(e.target.checked)} /> Secret</label>
            <button type="button" onClick={() => {
              if (!activeProfile || !newKey) return
              void setProfileValue(activeProfile, newKey, newValue, newSecret)
              setNewKey('')
              setNewValue('')
              setNewSecret(false)
            }}>Add variable</button>
            <button type="button" onClick={() => void saveRequest()}>Save request</button>
          </div>
          <div className="panel__toolbar">
            <select value={method} onChange={(e) => setMethod(e.target.value)}>
              {['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
            <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://api.example.com/{{path}}" />
            <button type="button" onClick={() => void send()}>Send</button>
          </div>
          <textarea value={headers} onChange={(e) => setHeaders(e.target.value)} placeholder="Header: value" />
          <textarea value={body} onChange={(e) => setBody(e.target.value)} placeholder='{"key":"value"}' />
          <p>Status: {status} {time !== null ? `(${time} ms)` : ''}</p>
          <pre className="test-output">{response}</pre>

          <h3>Collections</h3>
          {collections.map((collection, ci) => (
            <div key={ci}>
              <strong>{collection.name}</strong>
              {collection.folders.map((folder, fi) => (
                <div key={fi}>
                  <em>{folder.name}</em>
                  {folder.requests.map((request, ri) => (
                    <div key={request.id} className="panel__toolbar">
                      <button type="button" onClick={() => loadRequest(request)}>{request.method} {request.url}</button>
                      <button type="button" onClick={() => void deleteRequest(ci, fi, ri)}>Delete</button>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          ))}

          <h3>Profiles</h3>
          {profiles.map((profile) => (
            <div key={profile.name}>
              <strong>{profile.name}</strong>
              {Object.entries(profile.values).map(([key, value]) => (
                <span key={key}> {key}={profile.secrets.includes(key) ? maskSecret(value) : value}</span>
              ))}
            </div>
          ))}

          <h3>History</h3>
          {history.map((entry, index) => (
            <button key={index} type="button" onClick={() => { setMethod(entry.method); setUrl(entry.url) }}>
              {entry.method} {entry.url} - {entry.status} ({entry.time} ms)
            </button>
          ))}
          <button type="button" onClick={async () => {
            const settings = await window.cometflow.settings.get()
            await window.cometflow.settings.save({ ...settings, apiHistory: [] })
            setHistory([])
          }}>Clear history</button>
        </>
      ) : (
        <>
          <div className="panel__toolbar">
            <input value={wsUrl} onChange={(e) => setWsUrl(e.target.value)} placeholder="wss://example.com/socket" />
            <button type="button" onClick={() => void connectWs()} disabled={wsSocketId !== null}>Connect</button>
            <button type="button" onClick={() => void disconnectWs()}>Disconnect</button>
          </div>
          <WsSender onSend={(message) => void sendWs(message)} />
          <pre className="test-output">{wsFrames.join('\n')}</pre>
        </>
      )}

      <p className="field__help">Secrets are masked and stored in local settings, not workspace files.</p>
    </section>
  )
}

function WsSender({ onSend }: { onSend: (message: string) => void }) {
  const [message, setMessage] = useState('')
  return (
    <div className="panel__toolbar">
      <input value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Message" />
      <button type="button" onClick={() => { onSend(message); setMessage('') }}>Send</button>
    </div>
  )
}
