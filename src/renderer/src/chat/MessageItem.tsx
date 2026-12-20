import { useEffect, useRef, useState } from 'react'
import { AlertCircle, Check, Copy } from 'lucide-react'
import type { ChatMessage } from '@shared/contracts'
import { CometMark } from '@renderer/app-shell/Brand'
import { MarkdownContent, type ApplyCodeHandler } from './MarkdownContent'

/** One message in a conversation: a dark user bubble or a Markdown reply. */
export function MessageItem({
  message,
  onApplyCode
}: {
  message: ChatMessage
  onApplyCode?: ApplyCodeHandler
}) {
  const [copied, setCopied] = useState(false)
  const timerRef = useRef<number | null>(null)

  useEffect(
    () => () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current)
    },
    []
  )

  if (message.role === 'user') {
    return (
      <article className="message message--user" aria-label="Your message">
        <div className="message__bubble">{message.content}</div>
      </article>
    )
  }

  const copy = async (): Promise<void> => {
    try {
      await window.cometflow.clipboard.writeText(message.content)
      setCopied(true)
      if (timerRef.current !== null) window.clearTimeout(timerRef.current)
      timerRef.current = window.setTimeout(() => setCopied(false), 1_600)
    } catch {
      // Copying is optional. Keep the reply in place if it fails.
    }
  }

  const isStreaming = message.status === 'streaming'

  return (
    <article className="message message--assistant" aria-label="Cometflow reply">
      <div className="message__avatar">
        <CometMark size={28} />
      </div>

      <div className="message__body">
        <div className="message__meta">
          <span className="message__author">Cometflow</span>
          {message.model && (
            <span className="message__model" title={message.model}>
              {message.model}
            </span>
          )}
          {isStreaming && (
            <span className="message__status message__status--live">
              <span className="status-dot status-dot--online" aria-hidden="true" />
              Writing
            </span>
          )}
          {message.status === 'stopped' && (
            <span className="message__status">Stopped</span>
          )}
        </div>

        {message.content.length > 0 && (
          <div className="message__content">
            <MarkdownContent content={message.content} onApplyCode={isStreaming ? undefined : onApplyCode} />
          </div>
        )}

        {isStreaming && message.content.length === 0 && (
          <div className="message__thinking" role="status" aria-label="The model is preparing a reply">
            <span />
            <span />
            <span />
          </div>
        )}

        {message.status === 'error' && message.error && (
          <div className="message__error" role="alert">
            <AlertCircle size={16} aria-hidden="true" />
            <span>{message.error}</span>
          </div>
        )}

        {!isStreaming && message.content.length > 0 && (
          <div className="message__actions">
            <button
              type="button"
              className="message__copy"
              onClick={() => void copy()}
              aria-label="Copy reply"
            >
              {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
          </div>
        )}
      </div>
    </article>
  )
}
