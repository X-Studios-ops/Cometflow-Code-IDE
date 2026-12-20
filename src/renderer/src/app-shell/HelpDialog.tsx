import { useEffect, useRef, useState } from 'react'
import { BookOpen, ExternalLink, FileText, RefreshCw, X } from 'lucide-react'
import type { UpdateCheckResult } from '@shared/contracts'
import { userMessageFromError } from '@shared/errors'
import './app.css'

interface HelpDialogProps {
  open: boolean
  onShowWelcome: () => void
  onClose: () => void
}

/** Help menu with welcome, log file, and update actions. */
export function HelpDialog({ open, onShowWelcome, onClose }: HelpDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [update, setUpdate] = useState<UpdateCheckResult | null>(null)
  const [checking, setChecking] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])

  const openLog = async (): Promise<void> => {
    try {
      await window.cometflow.app.openLogFile()
    } catch (caught) {
      setError(userMessageFromError(caught))
    }
  }

  const checkUpdates = async (): Promise<void> => {
    setChecking(true)
    setError(null)
    try {
      const result = await window.cometflow.app.checkForUpdates()
      setUpdate(result)
      if (result.hasUpdate && result.releaseUrl) {
        await window.cometflow.app.openExternal(result.releaseUrl)
      }
    } catch (caught) {
      setError(userMessageFromError(caught))
    } finally {
      setChecking(false)
    }
  }

  if (!open) return null

  return (
    <dialog
      ref={dialogRef}
      className="help-modal"
      aria-labelledby="help-title"
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
    >
      <div className="help-panel">
        <header className="help-header">
          <h2 id="help-title" className="help-title">
            Help
          </h2>
          <button type="button" className="icon-button" aria-label="Close help" onClick={onClose}>
            <X size={18} aria-hidden="true" />
          </button>
        </header>

        <div className="help-actions">
          <button type="button" className="help-action" onClick={onShowWelcome}>
            <BookOpen size={16} aria-hidden="true" />
            <span>Show welcome</span>
          </button>
          <button type="button" className="help-action" onClick={() => void openLog()}>
            <FileText size={16} aria-hidden="true" />
            <span>Open log file</span>
          </button>
          <button type="button" className="help-action" onClick={() => void checkUpdates()} disabled={checking}>
            <RefreshCw size={16} className={checking ? 'models-spin' : ''} aria-hidden="true" />
            <span>{checking ? 'Checking…' : 'Check for updates'}</span>
          </button>
        </div>

        {update && (
          <p className="help-status" role="status">
            {update.message}
            {update.releaseUrl && !update.hasUpdate && (
              <>
                {' '}
                <button
                  type="button"
                  className="link-button"
                  onClick={() => void window.cometflow.app.openExternal(update.releaseUrl!)}
                >
                  <ExternalLink size={13} aria-hidden="true" />
                  Release page
                </button>
              </>
            )}
          </p>
        )}

        {error && (
          <p className="help-status help-status--error" role="alert">
            {error}
          </p>
        )}

        <p className="help-copy">
          Cometflow IDE is local-first. Updates are never downloaded automatically; this only opens the release page.
        </p>
      </div>
    </dialog>
  )
}
