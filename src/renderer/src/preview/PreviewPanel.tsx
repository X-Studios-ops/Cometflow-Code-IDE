import React, { useCallback, useEffect, useRef, useState } from 'react'
import { formatPreviewUrl } from '@shared/web-tools'
import type { PreviewTarget } from '@shared/contracts'
import {
  sanitizePreviewTarget,
  isPreviewTargetMissing,
  savePreviewTarget,
  clearPreviewTarget,
  restorePreviewTarget
} from './previewTarget'
import './PreviewPanel.css'

interface PreviewEvent {
  type: string
  message?: string
  url?: string
  command?: string
  external?: boolean
}

interface Props {
  editorSession: { previewTarget?: PreviewTarget | null } | null
  onSaveSession: (session: { previewTarget: PreviewTarget | null }) => void
  workspaceRoot: string | null
  existsOnDisk?: (path: string) => boolean
}

export default function PreviewPanel({ editorSession, onSaveSession, workspaceRoot, existsOnDisk }: Props) {
  const [url, setUrl] = useState('')
  const [running, setRunning] = useState(false)
  const [consoleOpen, setConsoleOpen] = useState(false)
  const [consoleLines, setConsoleLines] = useState<string[]>([])
  const [output, setOutput] = useState('')
  const [viewport, setViewport] = useState<'desktop' | 'tablet' | 'mobile'>('desktop')
  const [savedTarget, setSavedTarget] = useState<PreviewTarget | null>(null)
  const [external, setExternal] = useState(false)
  const startedRef = useRef(false)

  // Restore saved target on mount / session change, but do not auto-start.
  useEffect(() => {
    const restored = restorePreviewTarget(editorSession as any)
    if (!restored) {
      setSavedTarget(null)
      return
    }
    const missing = isPreviewTargetMissing(restored, existsOnDisk ? existsOnDisk(restored.url) : true)
    if (missing) {
      setSavedTarget(null)
      onSaveSession({ previewTarget: null })
      return
    }
    setSavedTarget(restored)
  }, [])

  useEffect(() => {
    const off = (window as any).cometflow?.preview?.onEvent?.((event: PreviewEvent) => {
      if (event.type === 'started') {
        setRunning(true)
        if (event.url) setUrl(event.url)
        const target = sanitizePreviewTarget({
          url: event.url ?? url,
          external: event.external ?? external,
          command: event.command ?? null
        })
        if (target) {
          setSavedTarget(target)
          onSaveSession({ previewTarget: target })
        }
      } else if (event.type === 'stopped') {
        setRunning(false)
      } else if (event.type === 'output' && event.message) {
        setConsoleLines((lines) => [...lines, event.message as string])
      }
    })
    return () => { if (typeof off === 'function') off() }
  }, [url, external, onSaveSession])

  const startPreview = useCallback(async (targetUrl?: string, isExternal?: boolean, command?: string | null) => {
    const finalUrl = targetUrl ?? url
    const finalExternal = isExternal ?? external
    const api = (window as any).cometflow?.preview
    if (!api) return
    try {
      const result = await api.start(command ?? '', workspaceRoot ?? undefined)
      if (result?.ok) {
        setRunning(true)
        const target = sanitizePreviewTarget({ url: finalUrl, external: finalExternal, command: command ?? null })
        if (target) {
          setSavedTarget(target)
          onSaveSession({ previewTarget: target })
        }
      }
    } catch (error) {
      setConsoleLines((lines) => [...lines, String(error)])
    }
  }, [url, external, workspaceRoot, onSaveSession])

  const reopenLast = useCallback(() => {
    if (!savedTarget) return
    setUrl(savedTarget.url)
    setExternal(savedTarget.external)
    startPreview(savedTarget.url, savedTarget.external, savedTarget.command)
  }, [savedTarget, startPreview])

  const stopPreview = useCallback(async () => {
    const api = (window as any).cometflow?.preview
    if (api) await api.stop()
    setRunning(false)
    setSavedTarget(null)
    onSaveSession({ previewTarget: null })
  }, [onSaveSession])

  // Clear saved target if it no longer exists on disk (checked on url change).
  useEffect(() => {
    if (!savedTarget || savedTarget.external || savedTarget.command) return
    if (existsOnDisk && !existsOnDisk(savedTarget.url)) {
      setSavedTarget(null)
      onSaveSession({ previewTarget: null })
    }
  }, [savedTarget, existsOnDisk, onSaveSession])

  const label = savedTarget ? formatPreviewUrl(savedTarget.url) : (url ? formatPreviewUrl(url) : '')

  return (
    <div className="preview-panel">
      <header className="preview-panel__header">
        <h2 className="preview-panel__title">Preview</h2>
        <span className="preview-panel__status">{running ? 'Running' : 'Stopped'}</span>
      </header>
      <div className="preview-panel__toolbar">
        <div className="preview-panel__urlbar">
          <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="http://localhost:3000" />
          <button className="preview-panel__button" onClick={() => startPreview()}>Start</button>
          <button className="preview-panel__button preview-panel__button--danger" onClick={stopPreview}>Stop</button>
        </div>
        <div className="preview-panel__viewport">
          <button className="preview-panel__button" onClick={() => setViewport('desktop')}>Desktop</button>
          <button className="preview-panel__button" onClick={() => setViewport('tablet')}>Tablet</button>
          <button className="preview-panel__button" onClick={() => setViewport('mobile')}>Mobile</button>
        </div>
      </div>
      <div className="preview-panel__frame-wrap">
        {running ? (
          <iframe className={`preview-panel__frame preview-panel__frame--${viewport}`} src={url} title="preview" />
        ) : (
          <div className="preview-panel__empty">
            {savedTarget && (
              <div className="preview-panel__reopen">
                <span>Reopen last preview</span>
                <button className="preview-panel__button" onClick={reopenLast}>{label || 'Start preview'}</button>
              </div>
            )}
            {!savedTarget && (
              <button className="preview-panel__button" onClick={() => startPreview()}>Start preview</button>
            )}
          </div>
        )}
      </div>
      <div className="preview-panel__console">
        <div className="preview-panel__console-header" onClick={() => setConsoleOpen((v) => !v)}>
          Console {consoleOpen ? '▲' : '▼'}
        </div>
        {consoleOpen && (
          <div className="preview-panel__console-body">
            {consoleLines.map((line, i) => (
              <div key={i} className="preview-panel__console-line">{line}</div>
            ))}
          </div>
        )}
      </div>
      {output && <pre className="preview-panel__output">{output}</pre>}
    </div>
  )
}
