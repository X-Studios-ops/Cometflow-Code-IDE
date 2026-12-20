import { useEffect, useMemo, useRef, useState } from 'react'
import { CircleCheck, CircleExclamationPoint, FileInput, FilePlus, RefreshCw, X } from 'lucide-react'
import type { SavedFile } from '@shared/contracts'
import type { ApplyPreview } from '@shared/code-apply'
import { userMessageFromError } from '@shared/errors'
import type { ApplyCodeRequest } from './MarkdownContent'
import './chat.css'

interface ApplyCodeDialogProps {
  request: ApplyCodeRequest
  onClose: () => void
  onApplied: (saved: SavedFile) => void
}

type DiffKind = 'add' | 'del' | 'hunk' | 'context'

function diffKind(line: string): DiffKind {
  if (line.startsWith('@@')) return 'hunk'
  if (line.startsWith('+++') || line.startsWith('---')) return 'context'
  if (line.startsWith('+')) return 'add'
  if (line.startsWith('-')) return 'del'
  return 'context'
}

/**
 * Diff preview and confirmation for applying an AI code block to a file.
 * The file is written only after the user presses "Apply to file" here.
 */
export function ApplyCodeDialog({ request, onClose, onApplied }: ApplyCodeDialogProps) {
  const [preview, setPreview] = useState<ApplyPreview | null>(null)
  const [loading, setLoading] = useState(true)
  const [applying, setApplying] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const cancelRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    window.cometflow.project
      .previewWrite(request.path, request.content)
      .then((result) => {
        if (!cancelled) setPreview(result)
      })
      .catch((caught: unknown) => {
        if (!cancelled) setError(userMessageFromError(caught))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [request.path, request.content])

  useEffect(() => {
    cancelRef.current?.focus()
  }, [])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && !applying) {
        event.preventDefault()
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [applying, onClose])

  const diffLines = useMemo(() => {
    const text = preview?.diff ?? ''
    return text.length === 0 ? [] : text.split('\n')
  }, [preview])

  const identical = preview !== null && preview.diff.length === 0
  const canApply = preview !== null && !identical && !applying && !loading

  const apply = async (): Promise<void> => {
    if (!canApply) return
    setApplying(true)
    setError(null)
    try {
      const saved = await window.cometflow.project.applyWrite(request.path, request.content)
      onApplied(saved)
    } catch (caught) {
      setError(userMessageFromError(caught))
      setApplying(false)
    }
  }

  return (
    <div className="apply-dialog" role="presentation">
      <div
        className="apply-dialog__panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="apply-dialog-title"
        aria-describedby="apply-dialog-summary"
      >
        <header className="apply-dialog__head">
          <div className="apply-dialog__heading">
            <p className="apply-dialog__eyebrow">
              <FileInput size={13} aria-hidden="true" />
              Apply to file
            </p>
            <h2 className="apply-dialog__title" id="apply-dialog-title">
              {request.path}
            </h2>
            <p className="apply-dialog__summary" id="apply-dialog-summary">
              {loading && 'Reading the current file and building the diff…'}
              {!loading && preview && identical && 'The file already has this exact content. Nothing will be written.'}
              {!loading && preview && !identical && (
                <>
                  {preview.exists ? 'Changes to the existing file. ' : 'This creates a new file. '}
                  <span className="apply-dialog__stat apply-dialog__stat--add">+{preview.additions}</span>{' '}
                  <span className="apply-dialog__stat apply-dialog__stat--del">−{preview.deletions}</span>
                  {' '}lines. Nothing is written until you confirm.
                  {preview.truncated && ' The diff shown here is cut short.'}
                </>
              )}
              {!loading && !preview && !error && 'The diff could not be built.'}
            </p>
          </div>
          <button
            type="button"
            className="apply-dialog__close"
            onClick={onClose}
            disabled={applying}
            aria-label="Close preview"
            title="Close"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </header>

        <div className="apply-dialog__body">
          {loading && (
            <div className="apply-dialog__state" role="status">
              <RefreshCw size={16} aria-hidden="true" className="apply-dialog__spin" />
              <span>Building the diff preview…</span>
            </div>
          )}

          {!loading && preview && identical && (
            <div className="apply-dialog__state apply-dialog__state--ok">
              <CircleCheck size={16} aria-hidden="true" />
              <span>No changes to apply.</span>
            </div>
          )}

          {!loading && preview && !identical && (
            <>
              {!preview.exists && (
                <p className="apply-dialog__newfile">
                  <FilePlus size={14} aria-hidden="true" />
                  New file: <code>{preview.path}</code>
                </p>
              )}
              <pre className="apply-diff" aria-label="Diff preview" tabIndex={0}>
                {diffLines.map((line, index) => {
                  const kind = diffKind(line)
                  return (
                    <span key={index} className={`apply-diff__line apply-diff__line--${kind}`}>
                      {line.length === 0 ? ' ' : line}
                      {'\n'}
                    </span>
                  )
                })}
              </pre>
            </>
          )}

          {error && (
            <div className="apply-dialog__state apply-dialog__state--error" role="alert">
              <CircleExclamationPoint size={16} aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}
        </div>

        <footer className="apply-dialog__foot">
          <p className="apply-dialog__note">
            {preview?.exists === false
              ? 'The new file is written inside the open folder.'
              : 'The existing file is replaced on disk.'}
          </p>
          <div className="apply-dialog__buttons">
            <button
              type="button"
              className="btn btn--small"
              onClick={onClose}
              disabled={applying}
              ref={cancelRef}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn btn--primary btn--small"
              onClick={() => void apply()}
              disabled={!canApply}
            >
              {applying ? (
                <>
                  <RefreshCw size={13} aria-hidden="true" className="apply-dialog__spin" />
                  Writing…
                </>
              ) : (
                <>
                  <FileInput size={13} aria-hidden="true" />
                  Apply to file
                </>
              )}
            </button>
          </div>
        </footer>
      </div>
    </div>
  )
}
