import { useState } from 'react'
import { substituteVariables } from '@shared/web-tools'

export function ApiPanel() {
  const [method, setMethod] = useState('GET')
  const [url, setUrl] = useState('')
  const [headers, setHeaders] = useState('')
  const [body, setBody] = useState('')
  const [response, setResponse] = useState('')
  const [status, setStatus] = useState('')
  const [time, setTime] = useState<number | null>(null)
  const [vars] = useState<Record<string, string>>({})

  const send = async () => {
    const start = Date.now()
    try {
      const parsedHeaders = headers.split(/\r?\n/).reduce<Record<string, string>>((acc, line) => {
        const [key, ...rest] = line.split(':')
        if (key && rest.length) acc[key.trim()] = rest.join(':').trim()
        return acc
      }, {})
      const finalUrl = substituteVariables(url, vars)
      const finalBody = substituteVariables(body, vars)
      const result = await fetch(finalUrl, { method, headers: parsedHeaders, body: method === 'GET' ? undefined : finalBody })
      const text = await result.text()
      setTime(Date.now() - start)
      setStatus(`${result.status} ${result.statusText}`)
      try { setResponse(JSON.stringify(JSON.parse(text), null, 2)) } catch { setResponse(text) }
    } catch (error) {
      setResponse(error instanceof Error ? error.message : String(error))
    }
  }

  return (
    <section className="panel">
      <h2>API client</h2>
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
      <p className="field__help">Secrets should stay in local settings, not committed env files.</p>
    </section>
  )
}