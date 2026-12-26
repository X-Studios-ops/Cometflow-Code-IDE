import { useEffect, useState } from 'react'
import { Check, X } from 'lucide-react'
import { createLineDiff } from '@shared/code-apply'
import '@renderer/ui/design-system.css'

interface InlineEditProps {
  selectedText: string
  hasModel: boolean
  onSubmit: (instruction: string) => Promise<string>
  onAccept: (result: string) => void
  onReject: () => void
  onClose: () => void
  onOpenSettings?: () => void
}

export function InlineEdit({ selectedText, hasModel, onSubmit, onAccept, onReject, onClose, onOpenSettings }: InlineEditProps) {
  const [instruction, setInstruction] = useState('')
  const [result, setResult] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const handler = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [onClose])

  const run = async (): Promise<void> => {
    if (!hasModel) {
      setError('No model is configured. Choose a model in settings first.')
      return
    }
    if (instruction.trim().length === 0) {
      setError('Enter an instruction.')
      return
    }
    setError(null)
    setLoading(true)
    try {
      const output = await onSubmit(instruction.trim())
      setResult(output)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught))
    } finally {
      setLoading(false)
    }
  }

  const diff = result !== null ? createLineDiff('selection', selectedText, result).diff : ''

  return (
    <div className="ds-panel" aria-label="Inline edit">
      <div className="ds-card">
        <p className="ds-empty__hint">Selection: {selectedText.slice(0, 80)}{selectedText.length > 80 ? '…' : ''}</p>
        {!hasModel && <p className="ds-notice ds-notice--error" role="alert">No model is configured. Choose a model in settings first.</p>}
        {error && <p className="ds-notice ds-notice--error" role="alert">{error}</p>}
        <input
          className="ds-input"
          placeholder="Describe the change…"
          value={instruction}
          onChange={(event) => setInstruction(event.target.value)}
          aria-label="Inline edit instruction"
          onKeyDown={(event) => {
            if (event.key === 'Enter') void run()
          }}
        />
        <div className="ds-toolbar">
          <button type="button" className="ds-btn ds-btn--primary ds-btn--sm" onClick={() => void run()} disabled={loading}>
            {loading ? 'Working…' : 'Apply'}
          </button>
          {error && (
            <button type="button" className="ds-btn ds-btn--secondary ds-btn--sm" onClick={() => void run()}>
              Retry
            </button>
          )}
          {!hasModel && onOpenSettings && (
            <button type="button" className="ds-btn ds-btn--secondary ds-btn--sm" onClick={onOpenSettings}>
              Open model settings
            </button>
          )}
          <button type="button" className="ds-btn ds-btn--ghost ds-btn--sm" onClick={onClose}>Cancel</button>
        </div>
        {result !== null && (
          <div className="ds-card">
            <pre className="ds-textarea--mono" aria-label="Inline edit diff">{diff}</pre>
            <div className="ds-toolbar">
              <button type="button" className="ds-btn ds-btn--primary ds-btn--sm" onClick={() => onAccept(result)}>
                <Check size={13} aria-hidden="true" /> Accept
              </button>
              <button type="button" className="ds-btn ds-btn--ghost ds-btn--sm" onClick={() => { setResult(null); onReject() }}>
                <X size={13} aria-hidden="true" /> Reject
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
