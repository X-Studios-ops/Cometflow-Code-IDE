import { useEffect, useRef, useState } from 'react'
import { createReloadScheduler, detectDevServerCommand } from '@shared/web-tools'
import './PreviewPanel.css'

interface ConsoleEntry {
  id: number
  level: number
  message: string
}

type Status = 'idle' | 'starting' | 'running' | 'exited' | 'failed'

export function PreviewPanel() {
  const [command, setCommand] = useState('')
  const [hasIndex, setHasIndex] = useState(false)
  const [url, setUrl] = useState('')
  const [output, setOutput] = useState('')
  const [status, setStatus] = useState<Status>('idle')
  const [viewport, setViewport] = useState('desktop')
  const [screenshotPath, setScreenshotPath] = useState('')
  const [consoleEntries, setConsoleEntries] = useState<ConsoleEntry[]>([])
  const [consoleOpen, setConsoleOpen] = useState(false)

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const webviewRef = useRef<any>(null)
  const eventOffRef = useRef<(() => void) | null>(null)
  const schedulerRef = useRef<ReturnType<typeof createReloadScheduler> | null>(null)
  const consoleIdRef = useRef(1)

  useEffect(() => {
    let cancelled = false
    const scheduler = createReloadScheduler(() => {
      webviewRef.current?.reload?.()
    }, 300)
    schedulerRef.current = scheduler

    const off = window.cometflow.preview.onEvent((event) => {
      const payload = event as { type?: string; text?: string; url?: string; code?: number; message?: string; path?: string }
      if (payload.type === 'output' && payload.text) {
        setOutput((prev) => prev + payload.text)
      }
      if (payload.type === 'url' && payload.url) {
        setUrl(payload.url)
        setStatus('running')
      }
      if (payload.type === 'started') {
        setStatus('starting')
      }
      if (payload.type === 'exit') {
        setStatus('exited')
        setOutput((prev) => `${prev}\nExited with code ${payload.code ?? 0}\n`)
      }
      if (payload.type === 'error' && payload.message) {
        setStatus('failed')
        setOutput((prev) => `${prev}\n${payload.message}\n`)
      }
      if (payload.type === 'change') {
        scheduler.schedule()
      }
    })
    eventOffRef.current = off

    void (async () => {
      let detected = ''
      try {
        const result = await window.cometflow.project.readFile('package.json') as { content?: string }
        const found = detectDevServerCommand(result.content ?? '')
        if (found) detected = found.command
      } catch {
        // Ignore missing package.json.
      }
      let index = false
      try {
        await window.cometflow.project.readFile('index.html')
        index = true
      } catch {
        // Ignore missing index.html.
      }
      if (cancelled) return
      setCommand(detected)
      setHasIndex(index)

      setOutput('')
      if (detected) {
        setStatus('starting')
        try {
          await window.cometflow.preview.start(detected)
        } catch (error) {
          setStatus('failed')
          setOutput(String(error))
        }
      } else if (index) {
        setStatus('starting')
        try {
          await window.cometflow.preview.start('', undefined)
        } catch (error) {
          setStatus('failed')
          setOutput(String(error))
        }
      } else {
            setStatus('idle')
      }
    })()

    return () => {
      cancelled = true
      scheduler.cancel()
      eventOffRef.current?.()
      eventOffRef.current = null
      void window.cometflow.preview.stop()
    }
  }, [])

  useEffect(() => {
    const view = webviewRef.current
    if (!view?.addEventListener) return
    const consoleHandler = (event: unknown) => {
      const payload = event as { level?: unknown; message?: unknown }
      setConsoleEntries((prev) => [
        ...prev,
        { id: consoleIdRef.current++, level: Number(payload.level ?? 0), message: String(payload.message ?? '') }
      ])
    }
    const failHandler = (event: unknown) => {
      const payload = event as { validatedURL?: unknown; errorDescription?: unknown }
      setConsoleEntries((prev) => [
        ...prev,
        { id: consoleIdRef.current++, level: 2, message: `Failed to load ${String(payload.validatedURL ?? '')}: ${String(payload.errorDescription ?? '')}`.trim() }
      ])
    }
    view.addEventListener('console-message', consoleHandler)
    view.addEventListener('did-fail-load', failHandler)
    return () => {
      view.removeEventListener?.('console-message', consoleHandler)
      view.removeEventListener?.('did-fail-load', failHandler)
    }
  }, [url])

  const widthClass = viewport === 'mobile' ? 'preview-panel__frame--mobile' : viewport === 'tablet' ? 'preview-panel__frame--tablet' : ''

  const errorCount = consoleEntries.filter((entry) => entry.level >= 2).length

  const handleStop = async () => {
    await window.cometflow.preview.stop()
    setStatus('idle')
    setUrl('')
  }

  const handleReload = () => {
    webviewRef.current?.reload?.()
  }

  const handleCopy = async () => {
    if (!url) return
    try {
      await navigator.clipboard.writeText(url)
    } catch {
      // Ignore clipboard failures.
    }
  }

  const handleOpenExternal = () => {
    if (!url) return
    void window.cometflow.app.openExternal(url)
  }

  const handleCapture = async () => {
    const view = webviewRef.current
    if (!view?.capturePage) return
    const image = await view.capturePage()
    const png = image.toPNG()
    let binary = ''
    for (const byte of png) binary += String.fromCharCode(byte)
    const base64 = btoa(binary)
    const result = await window.cometflow.preview.screenshot(base64, undefined)
    setScreenshotPath(result.path)
  }

  const statusText =
    status === 'idle'
      ? 'No preview running.'
      : status === 'starting'
        ? 'Starting…'
        : status === 'running'
          ? url
          : status === 'exited'
            ? 'Exited.'
            : 'Failed to start.'

  return (
    <section className="preview-panel">
      <div className="preview-panel__header">
        <h2 className="preview-panel__title">Preview</h2>
        <span className="preview-panel__status">{statusText}</span>
      </div>

      <div className="preview-panel__toolbar">
        <div className="preview-panel__urlbar">
          <input
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            placeholder="http://localhost:…"
            aria-label="Preview URL"
          />
          <button type="button" className="preview-panel__button" onClick={() => void handleCopy()} disabled={!url}>
            Copy
          </button>
          <button type="button" className="preview-panel__button" onClick={handleReload} disabled={!url}>
            Reload
          </button>
          <button type="button" className="preview-panel__button preview-panel__button--danger" onClick={() => void handleStop()} disabled={!url && status !== 'starting'}>
            Stop
          </button>
          <button type="button" className="preview-panel__button" onClick={handleOpenExternal} disabled={!url}>
            Open in browser
          </button>
          <button type="button" className="preview-panel__button" onClick={() => void handleCapture()} disabled={!url}>
            Capture screenshot
          </button>
        </div>
        <div className="preview-panel__viewport">
          <button type="button" className="preview-panel__button" onClick={() => setViewport('desktop')}>
            Desktop
          </button>
          <button type="button" className="preview-panel__button" onClick={() => setViewport('tablet')}>
            Tablet
          </button>
          <button type="button" className="preview-panel__button" onClick={() => setViewport('mobile')}>
            Mobile
          </button>
        </div>
   