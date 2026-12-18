import { useEffect, useRef, useState, type FormEvent } from 'react'
import { RotateCcw, X } from 'lucide-react'
import type { AppSettings } from '@shared/contracts'
import { userMessageFromError } from '@shared/errors'
import {
  createDefaultSettings,
  DEFAULT_OLLAMA_URL,
  isLoopbackUrl,
  MAX_SYSTEM_PROMPT_LENGTH,
  normalizeOllamaUrl
} from '@shared/settings'
import './settings.css'

interface SettingsDialogProps {
  initialSettings: AppSettings
  dataPath?: string
  onSave: (next: AppSettings) => Promise<void>
  onClose: () => void
}

/** A native modal dialog for connection, conversation, and privacy settings. */
export function SettingsDialog({
  initialSettings,
  dataPath,
  onSave,
  onClose
}: SettingsDialogProps) {
  const [draft, setDraft] = useState<AppSettings>(initialSettings)
  const [urlTouched, setUrlTouched] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const dialogRef = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (!dialog.open) dialog.showModal()
    return () => {
      if (dialog.open) dialog.close()
    }
  }, [])

  const normalizedUrl = normalizeOllamaUrl(draft.ollamaUrl)
  const urlError =
    urlTouched && !normalizedUrl ? 'Enter a valid http:// or https:// address.' : null
  const remoteWarning =
    normalizedUrl && !isLoopbackUrl(normalizedUrl)
      ? 'This address is not on this computer. Chats will be sent to that server.'
      : null

  const updateDraft = <Key extends keyof AppSettings>(
    key: Key,
    value: AppSettings[Key]
  ): void => {
    setDraft((previous) => ({ ...previous, [key]: value }))
  }

  const closeIfIdle = (): void => {
    if (!saving) onClose()
  }

  const restoreDefaults = (): void => {
    setDraft({
      ...createDefaultSettings(),
      selectedModel: draft.selectedModel
    })
    setUrlTouched(false)
    setSaveError(null)
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()
    setUrlTouched(true)
    if (!normalizedUrl) return

    setSaving(true)
    setSaveError(null)

    try {
      await onSave({
        ...draft,
        ollamaUrl: normalizedUrl,
        systemPrompt: draft.systemPrompt.slice(0, MAX_SYSTEM_PROMPT_LENGTH),
        temperature: Math.round(Math.min(2, Math.max(0, draft.temperature)) * 100) / 100
      })
      onClose()
    } catch (caught) {
      setSaveError(userMessageFromError(caught))
      setSaving(false)
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="settings-modal"
      aria-labelledby="settings-title"
      onCancel={(event) => {
        event.preventDefault()
        closeIfIdle()
      }}
      onClick={(event) => {
        if (event.target === dialogRef.current) closeIfIdle()
      }}
    >
      <div className="settings-panel">
        <form className="settings-form" onSubmit={(event) => void handleSubmit(event)} noValidate>
          <header className="settings-header">
            <div>
              <h2 id="settings-title" className="settings-header__title">
                Settings
              </h2>
              <p className="settings-header__copy">Kept on this device. Nothing is sent anywhere else.</p>
            </div>
            <button
              type="button"
              className="icon-button"
              onClick={closeIfIdle}
              disabled={saving}
              aria-label="Close settings"
              title="Close settings"
            >
              <X size={18} aria-hidden="true" />
            </button>
          </header>

          <div className="settings-body">
            <section className="settings-section" aria-labelledby="settings-connection-title">
              <h3 id="settings-connection-title" className="settings-section__title">
                Ollama connection
              </h3>
              <div className="field">
                <label className="field__label" htmlFor="settings-ollama-url">
                  Server address
                </label>
                <input
                  id="settings-ollama-url"
                  className={`text-input${urlError ? ' text-input--invalid' : ''}`}
                  type="url"
                  value={draft.ollamaUrl}
                  onChange={(event) => updateDraft('ollamaUrl', event.target.value)}
                  onBlur={() => setUrlTouched(true)}
                  placeholder={DEFAULT_OLLAMA_URL}
                  spellCheck={false}
                  autoComplete="off"
                  aria-invalid={urlError ? true : undefined}
                  aria-describedby="settings-ollama-url-help"
                  disabled={saving}
                />
                <p
                  id="settings-ollama-url-help"
                  className={`field__help${urlError ? ' field__help--error' : ''}`}
                  role={urlError ? 'alert' : undefined}
                >
                  {urlError ??
                    'Cometflow asks this server for installed models and sends chats to it.'}
                </p>
                {remoteWarning && (
                  <p className="settings-callout">
                    <span className="status-dot status-dot--offline" aria-hidden="true" />
                    <span>{remoteWarning}</span>
                  </p>
                )}
              </div>
            </section>

            <section className="settings-section" aria-labelledby="settings-conversation-title">
              <h3 id="settings-conversation-title" className="settings-section__title">
                Conversation
              </h3>

              <div className="field">
                <label className="field__label" htmlFor="settings-system-prompt">
                  System prompt
                </label>
                <textarea
                  id="settings-system-prompt"
                  className="text-area"
                  value={draft.systemPrompt}
                  onChange={(event) => updateDraft('systemPrompt', event.target.value)}
                  rows={4}
                  maxLength={MAX_SYSTEM_PROMPT_LENGTH}
                  spellCheck
                  disabled={saving}
                />
                <p className="field__help">
                  The first instruction in every new reply. Leave it empty to send no system
                  prompt.
                </p>
              </div>

              <div className="field">
                <div className="field__label-row">
                  <label className="field__label" htmlFor="settings-temperature">
                    Temperature
                  </label>
                  <output className="field__value" htmlFor="settings-temperature">
                    {draft.temperature.toFixed(2)}
                  </output>
                </div>
                <input
                  id="settings-temperature"
                  className="range"
                  type="range"
                  min={0}
                  max={2}
                  step={0.05}
                  value={draft.temperature}
                  onChange={(event) => updateDraft('temperature', Number(event.target.value))}
                  disabled={saving}
                />
                <div className="field__range-labels" aria-hidden="true">
                  <span>Focused</span>
                  <span>Varied</span>
                </div>
                <p className="field__help">
                  Lower values give steadier answers. Higher values give more variety.
                </p>
              </div>

              <div className="setting-row">
                <div>
                  <span id="settings-send-enter-label" className="field__label">
                    Send with Enter
                  </span>
                  <p className="field__help">
                    When off, use Ctrl+Enter to send and Enter for a new line.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={draft.sendOnEnter}
                  aria-labelledby="settings-send-enter-label"
                  className={`switch${draft.sendOnEnter ? ' switch--on' : ''}`}
                  onClick={() => updateDraft('sendOnEnter', !draft.sendOnEnter)}
                  disabled={saving}
                >
                  <span className="switch__thumb" />
                </button>
              </div>
            </section>

            <section className="settings-section" aria-labelledby="settings-privacy-title">
              <h3 id="settings-privacy-title" className="settings-section__title">
                Privacy
              </h3>
              <p className="settings-privacy">
                Cometflow has no accounts, telemetry, or cloud sync. Settings and chat history
                are saved as JSON files on this computer.
              </p>
              {dataPath && (
                <div className="settings-path">
                  <span className="settings-path__label">Data folder</span>
                  <code>{dataPath}</code>
                </div>
              )}
            </section>
          </div>

          <footer className="settings-footer">
            <button
              type="button"
              className="btn btn--ghost"
              onClick={restoreDefaults}
              disabled={saving}
              title="Reset the fields on this page. Your selected model stays the same."
            >
              <RotateCcw size={15} aria-hidden="true" />
              Restore defaults
            </button>

            <div className="settings-footer__actions">
              {saveError && (
                <p className="settings-error" role="alert">
                  {saveError}
                </p>
              )}
              <button type="button" className="btn btn--ghost" onClick={closeIfIdle} disabled={saving}>
                Cancel
              </button>
              <button
                type="submit"
                className="btn btn--primary"
                disabled={saving || !normalizedUrl}
              >
                {saving ? 'Saving…' : 'Save changes'}
              </button>
            </div>
          </footer>
        </form>
      </div>
    </dialog>
  )
}
