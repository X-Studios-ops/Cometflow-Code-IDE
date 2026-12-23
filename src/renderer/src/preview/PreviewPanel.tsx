import { useCallback, useEffect, useRef, useState } from 'react'
import { createReloadScheduler, detectDevServerCommand, formatPreviewUrl } from '@shared/web-tools'
import { clearPreviewTarget, isPreviewTargetMissing, restorePreviewTarget, savePreviewTarget } from '@shared/editor'
import type { PreviewTarget } from '@shared/contracts'
import { MarkdownPreview } from '../editor/MarkdownPreview'
import './PreviewPanel.css'

const MARKDOWN_PREVIEW_MAX_BYTES = 1_000_000

function isMarkdownFile(path: string): boolean {
  const lower = path.toLowerCase()
  return lower.endsWith('.md') || lower.endsWith('.markdown')
}

export interface PreviewPanelProps {
  folderPath?: string | null
  markdownPath?: string | null
  filePath?: string | null
  markdownContent?: string | null
  markdownTooLarge?: boolean
  markdownMissing?: boolean
  markdownError?: string | null
  markdownLoading?: boolean
}

export { formatPreviewUrl } from '@shared/web-tools'
export { sanitizePreviewTarget, normalizePreviewTarget, parsePreviewTarget, isPreviewTargetMissing, isPreviewTargetStale, shouldClearPreviewTarget, isStalePreviewTarget, savePreviewTarget, clearPreviewTarget, restorePreviewTarget } from '@shared/editor'
export type { PreviewTarget } from '@shared/contracts'

interface ConsoleEntry {
  id: number
  level: number
  message: string
}

type Status = 'idle' | 'starting' | 'running' | 'exited' | 'failed'

export function PreviewPanel({ folderPath = null, markdownPath = null, filePath = null, markdownContent: initialMarkdownContent = null, markdownTooLarge: initialTooLarge = false, markdownMissing: initialMissing = false, markdownError: initialError = null, markdownLoading: initialLoading = false }: PreviewPanelProps = {}) {
  const [command, setCommand] = useState('')
  const [hasIndex, setHasIndex] = useState(false)
  const [url, setUrl] = useState('')
  const [urlDraft, setUrlDraft] = useState<string | null>(null)
  const [output, setOutput] = useState('')
  const [status, setStatus] = useState<Status>('idle')
  const [viewport, setViewport] = useState('desktop')
  const [screenshotPath, setScreenshotPath] = useState('')
  const [consoleEntries, setConsoleEntries] = useState<ConsoleEntry[]>([])
  const [consoleOpen, setConsoleOpen] = useState(false)
  const [savedTarget, setSavedTarget] = useState<PreviewTarget | null>(null)
  const [markdownFiles, setMarkdownFiles] = useState<string[]>([])
  const [markdownSelected, setMarkdownSelected] = useState<string | null>(null)
  const [markdownContent, setMarkdownContent] = useState<string | null>(initialMarkdownContent)
  const [markdownLoading, setMarkdownLoading] = useState(initialLoading)
  const [markdownMissing, setMarkdownMissing] = useState(initialMissing)
  const [markdownTooLarge, setMarkdownTooLarge] = useState(initialTooLarge)
  const [markdownError, setMarkdownError] = useState<string | null>(initialError)

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const webviewRef = useRef<any>(null)
  const eventOffRef = useRef<(() => void) | null>(null)
  const schedulerRef = useRef<ReturnType<typeof createReloadScheduler> | null>(null)
  const consoleIdRef = useRef(1)

  const loadMarkdown = async (path: string) => {
    setMarkdownLoading(true)
    setMarkdownMissing(false)
    setMarkdownTooLarge(false)
    setMarkdownError(null)
    setMarkdownContent(null)
    setMarkdownSelected(path)
    try {
      const result = await window.cometflow?.project?.readFile?.(path) as { content?: string; size?: number } | undefined
      const content = result?.content ?? ''
      const size = typeof result?.size === 'number' ? result.size : new TextEncoder().encode(content).length
      if (size > MARKDOWN_PREVIEW_MAX_BYTES) {
        setMarkdownTooLarge(true)
        return
      }
      setMarkdownContent(content)
    } catch {
      setMarkdownMissing(true)
      setMarkdownError('This file is no longer available.')
    } finally {
      setMarkdownLoading(false)
    }
  }

  const clearMarkdown = useCallback(() => {
    setMarkdownSelected(null)
    setMarkdownContent(null)
    setMarkdownLoading(false)
    setMarkdownMissing(false)
    setMarkdownTooLarge(false)
    setMarkdownError(null)
  }, [])

  const refreshMarkdownFiles = useCallback(async () => {
    if (!folderPath) {
      setMarkdownFiles([])
      return
    }
    try {
      const result = await window.cometflow?.project?.searchFiles?.(false) as { files?: string[] } | string[] | undefined
      const files = Array.isArray(result) ? result : (result?.files ?? [])
      setMarkdownFiles(files.filter((file) => isMarkdownFile(file)))
    } catch {
      setMarkdownFiles([])
    }
  }, [folderPath])

  const commandRef = useRef('')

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
        clearMarkdown()
        setUrl(payload.url)
        setStatus('running')
        void (async () => {
          try {
            const session = await window.cometflow.editorSession.load()
            const saved = savePreviewTarget(session, {
              url: payload.url,
              external: false,
              command: commandRef.current || null
            })
            await window.cometflow.editorSession.save(saved)
            setSavedTarget(saved.previewTarget ?? null)
          } catch {
            // Ignore persistence failures.
          }
        })()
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
      commandRef.current = detected
      setHasIndex(index)

      setOutput('')
      setStatus('idle')

      // Restore the last preview target for this workspace, if any.
      try {
        const session = await window.cometflow.editorSession.load()
        if (cancelled) return
        const target = restorePreviewTarget(session)
        if (target) {
          let exists = true
          if (!target.external && !target.command) {
            try {
              await window.cometflow.project.readFile(target.url.replace(/^file:\/\//, ''))
            } catch {
              exists = false
            }
          }
          if (isPreviewTargetMissing(target, exists)) {
            try {
              await window.cometflow.editorSession.save(clearPreviewTarget(session))
            } catch {
              // Ignore persistence failures.
            }
            if (!cancelled) setSavedTarget(null)
          } else if (!cancelled) {
            setSavedTarget(target)
          }
        }
      } catch {
        // A missing session simply starts with no saved target.
      }
    })()

    return () => {
      cancelled = true
      scheduler.cancel()
      eventOffRef.current?.()
      eventOffRef.current = null
      void window.cometflow.preview.stop()
    }
  }, [clearMarkdown])

  useEffect(() => {
    void refreshMarkdownFiles()
  }, [folderPath, refreshMarkdownFiles])

  useEffect(() => {
    const initial = markdownPath ?? filePath
    if (initial && isMarkdownFile(initial)) {
      void loadMarkdown(initial)
    } else {
      clearMarkdown()
    }
  }, [folderPath, markdownPath, filePath, clearMarkdown])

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

  const markdownActive = markdownSelected !== null || markdownContent !== null || markdownLoading || markdownTooLarge || markdownMissing || markdownError !== null

  const widthClass = viewport === 'mobile' ? 'preview-panel__frame--mobile' : viewport === 'tablet' ? 'preview-panel__frame--tablet' : ''
  const isElectron = typeof navigator !== 'undefined' && /Electron/i.test(navigator.userAgent)

  const errorCount = consoleEntries.filter((entry) => entry.level >= 2).length

  const handleStop = async () => {
    await window.cometflow.preview.stop()
    setStatus('idle')
    setUrl('')
    try {
      const session = await window.cometflow.editorSession.load()
      await window.cometflow.editorSession.save(clearPreviewTarget(session))
    } catch {
      // Ignore persistence failures.
    }
    setSavedTarget(null)
  }

  const handleReopen = async () => {
    if (!savedTarget) return
    clearMarkdown()
    const command = savedTarget.command ?? ''
    commandRef.current = command
    setCommand(command)
    setStatus('starting')
    setOutput('')
    try {
      await window.cometflow.preview.start(command)
    } catch (error) {
      setStatus('failed')
      setOutput(String(error))
    }
  }

  const handleStartPreview = async () => {
    clearMarkdown()
    const command = commandRef.current
    setStatus('starting')
    setOutput('')
    try {
      await window.cometflow.preview.start(command)
    } catch (error) {
      setStatus('failed')
      setOutput(String(error))
    }
  }

  const handleReload = () => {
    const view = webviewRef.current
    if (view?.reload) view.reload()
    else if (view?.contentWindow) view.contentWindow.location.reload()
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
          ? formatPreviewUrl(url) || url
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
            value={urlDraft ?? formatPreviewUrl(url)}
            title={url}
            onChange={(event) => setUrlDraft(event.target.value)}
            onFocus={() => setUrlDraft(url)}
            onBlur={() => {
              if (urlDraft !== null && urlDraft.trim() !== '') setUrl(urlDraft)
              setUrlDraft(null)
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                if (urlDraft !== null && urlDraft.trim() !== '') setUrl(urlDraft)
                setUrlDraft(null)
                ;(event.target as HTMLInputElement).blur()
              }
            }}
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
      </div>

      {command && (
        <div className="preview-panel__toolbar">
          <span className="preview-panel__status">Command: {command}</span>
          {hasIndex && <span className="preview-panel__status">index.html found</span>}
        </div>
      )}

      {status === 'idle' && !url && !markdownActive && (
        <div className="preview-panel__empty">
          <div className="empty-state-panel">
            <p className="empty-state-panel__title">No preview yet</p>
            {markdownFiles.length > 0 && (
              <div className="preview-panel__markdown-picker">
                <select
                  aria-label="Markdown file"
                  value={markdownSelected ?? ''}
                  onChange={(event) => {
                    const value = event.target.value
                    if (value) void loadMarkdown(value)
                  }}
                >
                  <option value="">Choose a Markdown file…</option>
                  {markdownFiles.map((file) => (
                    <option key={file} value={file}>{file}</option>
                  ))}
                </select>
                <button type="button" className="preview-panel__button" onClick={() => void refreshMarkdownFiles()}>
                  Refresh
                </button>
              </div>
            )}
            {savedTarget && (
              <div className="preview-panel__reopen">
                <button type="button" className="preview-panel__button" onClick={() => void handleReopen()}>
                  Reopen last preview
                </button>
                <span className="preview-panel__status" title={savedTarget.url}>
                  {formatPreviewUrl(savedTarget.url)}
                </span>
              </div>
            )}
            {!savedTarget && (command || hasIndex) && (
              <button type="button" className="preview-panel__button" onClick={() => void handleStartPreview()}>
                Start preview
              </button>
            )}
            <p className="empty-state-panel__copy">
              Open a folder with a dev server script (npm run dev / start / preview / serve) and Preview starts it for you. Or open a folder with an index.html and Preview serves it on a local port with no terminal and no npm.
            </p>
          </div>
        </div>
      )}

      {status === 'idle' && !url && markdownActive && (
        <div className="preview-panel__frame-wrap">
          <div className="preview-panel__markdown">
            {markdownLoading && <p className="preview-panel__status">Loading Markdown…</p>}
            {markdownTooLarge && (
              <p className="preview-panel__notice">This Markdown file is too large to preview (over 1 MB).</p>
            )}
            {markdownMissing && (
              <p className="preview-panel__notice">{markdownError ?? 'This file is no longer available.'}</p>
            )}
            {markdownContent !== null && !markdownTooLarge && !markdownMissing && (
              <MarkdownPreview content={markdownContent} openLinksExternally />
            )}
          </div>
        </div>
      )}

      {(status !== 'idle' || url) && (
        <div className="preview-panel__frame-wrap">
          {url ? (
            isElectron ? (
              <webview
                ref={webviewRef}
                src={url}
                className={`preview-panel__frame ${widthClass}`}
              />
            ) : (
              <iframe
                ref={webviewRef}
                src={url}
                title="Preview"
                className={`preview-panel__frame ${widthClass}`}
              />
            )
          ) : (
            <div className="preview-panel__status">Starting…</div>
          )}
        </div>
      )}

      {output && <pre className="preview-panel__output">{output}</pre>}

      {screenshotPath && <p className="preview-panel__status">Screenshot saved: {screenshotPath}</p>}

      <div className="preview-panel__console">
        <div
          className="preview-panel__console-header"
          role="button"
          tabIndex={0}
          onClick={() => setConsoleOpen((value) => !value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') setConsoleOpen((value) => !value)
          }}
        >
          <span>Console ({consoleEntries.length})</span>
          <span>Errors: {errorCount}</span>
        </div>
        {consoleOpen && (
          <div className="preview-panel__console-body">
            <button type="button" className="preview-panel__button" onClick={() => setConsoleEntries([])}>
              Clear
            </button>
            {consoleEntries.map((entry) => (
              <div
                key={entry.id}
                className={`preview-panel__console-line ${entry.level >= 2 ? 'preview-panel__console-line--error' : ''}`}
              >
                {entry.message}
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  )
}
