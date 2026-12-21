import { useCallback, useEffect, useRef, type KeyboardEvent } from 'react'
import { ArrowUp, Info, Square } from 'lucide-react'
import { ModelLabel } from '@renderer/model-manager/ModelLabel'
import { parseContextMentions } from '@shared/ai-coding'
import './chat.css'

const MAX_TEXTAREA_HEIGHT = 180

interface ComposerProps {
  draft: string
  onDraftChange: (value: string) => void
  onSend: () => void
  onStop: () => void
  canSend: boolean
  blockedReason: string | null
  streaming: boolean
  modelName: string | null
  modelReady: boolean
  sendOnEnter: boolean
  focusToken: number
}

/** The message box. Enter sends by default; Shift+Enter adds a new line. */
export function Composer({
  draft,
  onDraftChange,
  onSend,
  onStop,
  canSend,
  blockedReason,
  streaming,
  modelName,
  modelReady,
  sendOnEnter,
  focusToken
}: ComposerProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const hasText = draft.trim().length > 0

  const resize = useCallback(() => {
    const element = textareaRef.current
    if (!element) return

    element.style.height = '0px'
    const nextHeight = Math.min(element.scrollHeight, MAX_TEXTAREA_HEIGHT)
    element.style.height = `${nextHeight}px`
    element.style.overflowY = element.scrollHeight > MAX_TEXTAREA_HEIGHT ? 'auto' : 'hidden'
  }, [])

  useEffect(() => {
    resize()
  }, [draft, resize])

  useEffect(() => {
    const element = textareaRef.current
    if (!element) return

    element.focus()
    const end = element.value.length
    element.setSelectionRange(end, end)
  }, [focusToken])

  const submit = (): void => {
    if (!canSend || streaming || !hasText) return
    onSend()
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>): void => {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
    if (event.shiftKey) return

    const wantsSend = sendOnEnter
      ? !event.ctrlKey && !event.metaKey && !event.altKey
      : event.ctrlKey || event.metaKey

    if (!wantsSend) return
    event.preventDefault()
    submit()
  }

  const actionLabel = streaming ? 'Stop generating' : 'Send message'
  const actionDisabled = !streaming && (!canSend || !hasText)

  return (
    <div className="composer-wrap">
      <div className="composer">
        {blockedReason && !streaming && (
          <div className="composer__notice" role="status">
            <Info size={15} aria-hidden="true" />
            <span>{blockedReason}</span>
          </div>
        )}

        {parseContextMentions(draft).length > 0 && (
          <div className="composer__mentions" role="list">
            {parseContextMentions(draft).map((mention, index) => (
              <span key={`${mention.type}-${index}`} className="composer__mention-chip" role="listitem">
                @{mention.type}{mention.value ? `:${mention.value}` : ''}
              </span>
            ))}
          </div>
        )}

        <textarea
          ref={textareaRef}
          className="composer__input"
          value={draft}
          onChange={(event) => onDraftChange(event.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Ask about code, plan a change, or paste an error…"
          aria-label="Message"
          rows={1}
          spellCheck
        />

        <div className="composer__footer">
          <span
            className={`composer__model${modelReady ? ' composer__model--ready' : ''}`}
            title={modelName ?? 'No model selected'}
          >
            <span
              className={`status-dot ${modelReady ? 'status-dot--online' : 'status-dot--offline'}`}
              aria-hidden="true"
            />
            {modelName ? <ModelLabel name={modelName} /> : <span>No model selected</span>}
          </span>

          <button
            type="button"
            className={`composer__action${streaming ? ' composer__action--stop' : ''}`}
            onClick={streaming ? onStop : submit}
            disabled={actionDisabled}
            aria-label={actionLabel}
            title={actionLabel}
          >
            {streaming ? (
              <Square size={14} fill="currentColor" aria-hidden="true" />
            ) : (
              <ArrowUp size={19} strokeWidth={2.4} aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      <p className="composer__hint">
        {sendOnEnter
          ? 'Enter to send · Shift+Enter for a new line'
          : 'Ctrl+Enter to send · Enter for a new line'}
      </p>
    </div>
  )
}
