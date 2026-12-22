import { useEffect, useRef, useState } from 'react'
import { detectDevServerCommand } from '@shared/web-tools'
import './preview-panel.css'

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
  const [screenshotPath, setScreenshotPath] = useState('')

  useEffect(() => {
    const view = webviewRef.current as (EventTarget & { addEventListener?: (type: string, listener: (event: unknown) => void) => void; removeEventListener?: (type: string, listener: (event: unknown) => void) => void }) | null
    if (!view?.addEventListener) return
    const handler = (event: unknown) => {
      const message = (event as { message?: string }).message
      if (message) setOutput((prev) => `${prev}\n${message}`)
    }
    view.addEventListener('console-message', handler)
    return () => view.removeEventListener?.('console-message', handler)
  }, [url])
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
    <section className="preview-panel">
      <div className="preview-panel__header">
            <h2>Preview</h2>
      </div>
      <div className="preview-panel__toolbar">
        <input  className='preview-panel__command' value={command} onChange={(e) => setCommand(e.target.value)} placeholder="npm run dev"   aria-label="Development server command" />
        <button type="button" onClick={() => void start()}>Start</button>
        <button type="button" onClick={() => void window.cometflow.preview.stop()}>Stop</button>
        <button type="button" onClick={() => (webviewRef.current as { reload?: () => void } | null)?.reload?.()}>Reload</button>
        <button type="button" onClick={async () => {
          const view = webviewRef.current as { capturePage?: () => Promise<{ toPNG: () => Uint8Array }> } | null
          if (!view?.capturePage) return
          const image = await view.capturePage() as { toPNG: () => Uint8Array }
          const png = image.toPNG()
          let binary = ''
          for (const byte of png) binary += String.fromCharCode(byte)
          const base64 = btoa(binary)
          const result = await window.cometflow.preview.screenshot(base64, undefined)
          setScreenshotPath(result.path)
        }}>Capture</button>
      </div>
     <div className="preview-panel__viewport" aria-label="Preview viewport size">
  <button
    type="button"
    aria-pressed={viewport === 'desktop'}
    onClick={() => setViewport('desktop')}
  >
    Desktop
  </button>

  <button
    type="button"
    aria-pressed={viewport === 'tablet'}
    onClick={() => setViewport('tablet')}
  >
    Tablet
  </button>

  <button
    type="button"
    aria-pressed={viewport === 'mobile'}
    onClick={() => setViewport('mobile')}
  >
    Mobile
  </button>
</div>
     <div className="preview-panel__info">
  <p className="preview-panel__url">
    {url || 'No preview URL yet.'}
  </p>

  {screenshotPath && (
    <p className="preview-panel__screenshot">
      Screenshot saved: {screenshotPath}
    </p>
  )}
</div>

<div className="preview-panel__canvas">
  {url ? (
    <webview
      ref={webviewRef}
      src={url}
      className="preview-panel__webview"
      style={{ width, height: 420 }}
    />
  ) : (
    <div className="preview-panel__empty">
      Start the development server to see your application here.
    </div>
  )}
</div>

<pre className="preview-panel__console" aria-label="Preview console output">
  {output}
</pre>
</section>
  )
}