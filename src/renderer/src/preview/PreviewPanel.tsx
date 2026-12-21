import { useEffect, useRef, useState } from 'react'
import { detectDevServerCommand } from '@shared/web-tools'

export function PreviewPanel() {
  const [command, setCommand] = useState('')
  useEffect(() => {
    void (async () => {
      try {
        const result = await window.cometflow.project.readFile('package.json') as { content?: string }
        const detected = detectDevServerCommand(result.content ?? '')
        if (detected) setCommand(detected.command)
      } catch {
        // Ignore missing package.json.
      }
    })()
  }, [])
  const [url, setUrl] = useState('')
  const [output, setOutput] = useState('')
  const [viewport, setViewport] = useState('desktop')
  const webviewRef = useRef<HTMLWebViewElement | null>(null)

  const start = async () => {
    setOutput('')
    await window.cometflow.preview.start(command, undefined)
    const off = window.cometflow.preview.onEvent((event) => {
      const payload = event as { type?: string; text?: string; url?: string; code?: number }
      if (payload.type === 'output' && payload.text) setOutput((prev) => prev + payload.text)
      if (payload.type === 'url' && payload.url) setUrl(payload.url)
      if (payload.type === 'exit') setOutput((prev) => prev + `\nExited with code ${payload.code}\n`)
    })
    return off
  }

  const width = viewport === 'mobile' ? 390 : viewport === 'tablet' ? 768 : 1200

  return (
    <section className="panel">
      <h2>Preview</h2>
      <div className="panel__toolbar">
        <input value={command} onChange={(e) => setCommand(e.target.value)} placeholder="npm run dev" />
        <button type="button" onClick={() => void start()}>Start</button>
        <button type="button" onClick={() => void window.cometflow.preview.stop()}>Stop</button>
        <button type="button" onClick={() => (webviewRef.current as { reload?: () => void } | null)?.reload?.()}>Reload</button>
      </div>
      <div className="panel__toolbar">
        <button type="button" onClick={() => setViewport('desktop')}>Desktop</button>
        <button type="button" onClick={() => setViewport('tablet')}>Tablet</button>
        <button type="button" onClick={() => setViewport('mobile')}>Mobile</button>
      </div>
      <p>{url || 'No preview URL yet.'}</p>
      {url && (
        <webview ref={webviewRef} src={url} style={{ width, height: 420, border: '1px solid #ccc' }} />
      )}
      <pre className="test-output">{output}</pre>
    </section>
  )
}