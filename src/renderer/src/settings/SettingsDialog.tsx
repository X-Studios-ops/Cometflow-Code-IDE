import { useEffect, useRef, useState, type FormEvent } from 'react'
import { RotateCcw, X } from 'lucide-react'
import type { ApiKeyProvider, ApiKeyView, AppSettings, DeployProvider, DeployTokenView } from '@shared/contracts'
import {
  MAX_AUTOCOMPLETE_MAX_CHARS,
  MIN_AUTOCOMPLETE_MAX_CHARS
} from '@shared/autocomplete'
import { userMessageFromError } from '@shared/errors'
import {
  PERMISSION_ACTION_LABELS,
  PERMISSION_POLICIES,
  type PermissionAction,
  type PermissionPolicy
} from '@shared/permission-gate'
import {
  clampEditorFontSize,
  clampEditorTabSize,
  createDefaultSettings,
  DEFAULT_OLLAMA_URL,
  isLoopbackUrl,
  MAX_EDITOR_FONT_SIZE,
  MAX_EDITOR_TAB_SIZE,
  MIN_EDITOR_TAB_SIZE,
  MAX_SYSTEM_PROMPT_LENGTH,
  MIN_EDITOR_FONT_SIZE,
  normalizeOllamaUrl
} from '@shared/settings'
import './settings.css'

interface SettingsDialogProps {
  initialSettings: AppSettings
  dataPath?: string
  onSave: (next: AppSettings) => Promise<void>
  onClose: () => void
}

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
  const [apiKeyStatuses, setApiKeyStatuses] = useState<ApiKeyView[]>([])
  const [keyInputs, setKeyInputs] = useState<Record<ApiKeyProvider, string>>({
    gemini: '',
    openai: '',
    anthropic: '',
    openrouter: ''
  })
  const [showKeys, setShowKeys] = useState<Record<ApiKeyProvider, boolean>>({
    gemini: false,
    openai: false,
    anthropic: false,
    openrouter: false
  })
  const [apiKeyBusy, setApiKeyBusy] = useState<ApiKeyProvider | null>(null)
  const [apiKeyMessage, setApiKeyMessage] = useState<string | null>(null)
  const [deployStatuses, setDeployStatuses] = useState<DeployTokenView[]>([])
  const [deployInputs, setDeployInputs] = useState<Record<DeployProvider, string>>({
    vercel: '',
    cloudflare: ''
  })
  const [deployBusy, setDeployBusy] = useState<DeployProvider | null>(null)
  const [deployMessage, setDeployMessage] = useState<string | null>(null)
  const [showDeployTokens, setShowDeployTokens] = useState<Record<DeployProvider, boolean>>({
    vercel: false,
    cloudflare: false
  })
  const dialogRef = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (!dialog.open) dialog.showModal()
    return () => {
      if (dialog.open) dialog.close()
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    void window.cometflow.apiKeys.get().then((statuses) => {
      if (!cancelled) setApiKeyStatuses(statuses)
    }).catch(() => undefined)
    void window.cometflow.deploy.get().then((statuses) => {
      if (!cancelled) setDeployStatuses(statuses)
    }).catch(() => undefined)
    return () => {
      cancelled = true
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

  const providerLabel = (provider: ApiKeyProvider): string => {
    switch (provider) {
      case 'gemini':
        return 'Google Gemini'
      case 'openai':
        return 'OpenAI'
      case 'anthropic':
        return 'Anthropic'
      case 'openrouter':
        return 'OpenRouter'
    }
  }

  const providerStatus = (provider: ApiKeyProvider): ApiKeyView | undefined =>
    apiKeyStatuses.find((item) => item.provider === provider)

  const providerHelpUrl = (provider: ApiKeyProvider): string => {
    switch (provider) {
      case 'gemini':
        return 'https://aistudio.google.com/apikey'
      case 'openai':
        return 'https://platform.openai.com/api-keys'
      case 'anthropic':
        return 'https://console.anthropic.com/settings/keys'
      case 'openrouter':
        return 'https://openrouter.ai/keys'
    }
  }

  const statusLabel = (provider: ApiKeyProvider): string => {
    const status = providerStatus(provider)?.status ?? 'not_set'
    switch (status) {
      case 'not_set':
        return 'Not set'
      case 'saved':
        return 'Saved'
      case 'valid':
        return 'Valid'
      case 'invalid':
        return 'Invalid'
    }
  }

  const handleSaveKey = async (provider: ApiKeyProvider): Promise<void> => {
    const key = keyInputs[provider].trim()
    if (key.length === 0) return
    setApiKeyBusy(provider)
    setApiKeyMessage(null)
    try {
      const status = await window.cometflow.apiKeys.save(provider, key)
      setApiKeyStatuses((previous) =>
        previous.map((item) => (item.provider === provider ? status : item))
      )
      setKeyInputs((previous) => ({ ...previous, [provider]: '' }))
    } catch (caught) {
      setApiKeyMessage(userMessageFromError(caught))
    } finally {
      setApiKeyBusy(null)
    }
  }

  const handleRemoveKey = async (provider: ApiKeyProvider): Promise<void> => {
    if (!window.confirm(`Remove the saved ${providerLabel(provider)} API key?`)) return
    setApiKeyBusy(provider)
    setApiKeyMessage(null)
    try {
      const status = await window.cometflow.apiKeys.remove(provider)
      setApiKeyStatuses((previous) =>
        previous.map((item) => (item.provider === provider ? status : item))
      )
    } catch (caught) {
      setApiKeyMessage(userMessageFromError(caught))
    } finally {
      setApiKeyBusy(null)
    }
  }

  const handleVerifyKey = async (provider: ApiKeyProvider): Promise<void> => {
    setApiKeyBusy(provider)
    setApiKeyMessage(null)
    try {
      const status = await window.cometflow.apiKeys.verify(provider)
      setApiKeyStatuses((previous) =>
        previous.map((item) => (item.provider === provider ? status : item))
      )
    } catch (caught) {
      setApiKeyMessage(userMessageFromError(caught))
    } finally {
      setApiKeyBusy(null)
    }
  }

  const deployProviderLabel = (provider: DeployProvider): string =>
    provider === 'vercel' ? 'Vercel' : 'Cloudflare Pages'

  const deployStatus = (provider: DeployProvider): DeployTokenView | undefined =>
    deployStatuses.find((item) => item.provider === provider)

  const deployStatusLabel = (provider: DeployProvider): string => {
    const status = deployStatus(provider)?.status ?? 'not_set'
    switch (status) {
      case 'not_set':
        return 'Not set'
      case 'saved':
        return 'Saved'
      case 'valid':
        return 'Valid'
      case 'invalid':
        return 'Invalid'
    }
  }

  const deployHelpUrl = (provider: DeployProvider): string =>
    provider === 'vercel'
      ? 'https://vercel.com/account/tokens'
      : 'https://dash.cloudflare.com/profile/api-tokens'

  const deployHelpText = (provider: DeployProvider): string =>
    provider === 'vercel'
      ? 'Create a token at vercel.com/account/tokens with permission to deploy.'
      : 'Create an API token at dash.cloudflare.com/profile/api-tokens with Account → Cloudflare Pages → Edit.'

  const handleSaveDeployToken = async (provider: DeployProvider): Promise<void> => {
    const token = deployInputs[provider].trim()
    if (token.length === 0) return
    setDeployBusy(provider)
    setDeployMessage(null)
    try {
      const status = await window.cometflow.deploy.save(provider, token)
      setDeployStatuses((previous) =>
        previous.map((item) => (item.provider === provider ? status : item))
      )
      setDeployInputs((previous) => ({ ...previous, [provider]: '' }))
    } catch (caught) {
      setDeployMessage(userMessageFromError(caught))
    } finally {
      setDeployBusy(null)
    }
  }

  const handleRemoveDeployToken = async (provider: DeployProvider): Promise<void> => {
    if (!window.confirm(`Remove the saved ${deployProviderLabel(provider)} token?`)) return
    setDeployBusy(provider)
    setDeployMessage(null)
    try {
      const status = await window.cometflow.deploy.remove(provider)
      setDeployStatuses((previous) =>
        previous.map((item) => (item.provider === provider ? status : item))
      )
    } catch (caught) {
      setDeployMessage(userMessageFromError(caught))
    } finally {
      setDeployBusy(null)
    }
  }

  const handleVerifyDeployToken = async (provider: DeployProvider): Promise<void> => {
    setDeployBusy(provider)
    setDeployMessage(null)
    try {
      const status = await window.cometflow.deploy.verify(provider)
      setDeployStatuses((previous) =>
        previous.map((item) => (item.provider === provider ? status : item))
      )
    } catch (caught) {
      setDeployMessage(userMessageFromError(caught))
    } finally {
      setDeployBusy(null)
    }
  }

  const restoreDefaults = (): void => {
    if (!window.confirm('Reset all settings to their defaults? Your selected model stays the same.')) {
      return
    }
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
        temperature: Math.round(Math.min(2, Math.max(0, draft.temperature)) * 100) / 100,
        editorFontSize: clampEditorFontSize(draft.editorFontSize),
        editorTabSize: clampEditorTabSize(draft.editorTabSize),
        appTheme: draft.appTheme,
        autocompleteEnabled: draft.lowMemoryMode ? false : draft.autocompleteEnabled,
        lowMemoryMode: draft.lowMemoryMode,
        reducedMotion: draft.reducedMotion,
        activityBarOrder: draft.activityBarOrder,
        activityBarHidden: draft.activityBarHidden,
        routing: draft.routing,
        autocompleteModel: draft.autocompleteModel,
        autocompleteMaxChars: draft.autocompleteMaxChars,
        terminalShell: draft.terminalShell,
        gitAuthorName: draft.gitAuthorName,
        gitAuthorEmail: draft.gitAuthorEmail,
        aiAutoContext: draft.aiAutoContext,
        chatCompression: draft.chatCompression,
        customKeybindings: draft.customKeybindings,
        snippets: draft.snippets,
        agentRetryLimit: draft.agentRetryLimit,
        agentVerificationCommand: draft.agentVerificationCommand,
        agentPermissions: draft.agentPermissions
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

            <section className="settings-section" aria-labelledby="settings-app-theme-title">
              <h3 id="settings-app-theme-title" className="settings-section__title">
                Appearance
              </h3>
              <div className="field">
                <span id="settings-app-theme-label" className="field__label">
                  Application theme
                </span>
                <div
                  className="segmented"
                  role="group"
                  aria-labelledby="settings-app-theme-label"
                >
                  {(['light', 'dark', 'system'] as const).map((option) => (
                    <button
                      key={option}
                      type="button"
                      className={`segmented__option${draft.appTheme === option ? ' segmented__option--active' : ''}`}
                      aria-pressed={draft.appTheme === option}
                      onClick={() => updateDraft('appTheme', option)}
                      disabled={saving}
                    >
                      {option === 'light' ? 'Light' : option === 'dark' ? 'Dark' : 'System'}
                    </button>
                  ))}
                </div>
                <p className="field__help">Applies to the whole app.</p>
              </div>
            </section>

            <section className="settings-section" aria-labelledby="settings-editor-title">
              <h3 id="settings-editor-title" className="settings-section__title">
                Editor
              </h3>

              <div className="field">
                <span id="settings-editor-theme-label" className="field__label">
                  Editor theme
                </span>
                <div
                  className="segmented"
                  role="group"
                  aria-labelledby="settings-editor-theme-label"
                >
                  <button
                    type="button"
                    className={`segmented__option${draft.editorTheme === 'light' ? ' segmented__option--active' : ''}`}
                    aria-pressed={draft.editorTheme === 'light'}
                    onClick={() => updateDraft('editorTheme', 'light')}
                    disabled={saving}
                  >
                    Light
                  </button>
                  <button
                    type="button"
                    className={`segmented__option${draft.editorTheme === 'dark' ? ' segmented__option--active' : ''}`}
                    aria-pressed={draft.editorTheme === 'dark'}
                    onClick={() => updateDraft('editorTheme', 'dark')}
                    disabled={saving}
                  >
                    Dark
                  </button>
                </div>
                <p className="field__help">
                  Changes the code area only. The rest of Cometflow stays light.
                </p>
              </div>

              <div className="field">
                <div className="field__label-row">
                  <label className="field__label" htmlFor="settings-editor-font-size">
                    Font size
                  </label>
                  <output className="field__value" htmlFor="settings-editor-font-size">
                    {draft.editorFontSize}px
                  </output>
                </div>
                <input
                  id="settings-editor-font-size"
                  className="range"
                  type="range"
                  min={MIN_EDITOR_FONT_SIZE}
                  max={MAX_EDITOR_FONT_SIZE}
                  step={1}
                  value={draft.editorFontSize}
                  onChange={(event) => updateDraft('editorFontSize', Number(event.target.value))}
                  disabled={saving}
                />
                <p className="field__help">The same shortcuts also work from the status bar.</p>
              </div>

              <div className="field">
                <div className="field__label-row">
                  <label className="field__label" htmlFor="settings-editor-tab-size">
                    Tab size
                  </label>
                  <output className="field__value" htmlFor="settings-editor-tab-size">
                    {draft.editorTabSize} spaces
                  </output>
                </div>
                <input
                  id="settings-editor-tab-size"
                  className="range"
                  type="range"
                  min={MIN_EDITOR_TAB_SIZE}
                  max={MAX_EDITOR_TAB_SIZE}
                  step={1}
                  value={draft.editorTabSize}
                  onChange={(event) => updateDraft('editorTabSize', Number(event.target.value))}
                  disabled={saving}
                />
              </div>

              <div className="setting-row">
                <div>
                  <span id="settings-word-wrap-label" className="field__label">
                    Word wrap
                  </span>
                  <p className="field__help">
                    Long lines wrap at the edge of the editor instead of scrolling sideways.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={draft.editorWordWrap}
                  aria-labelledby="settings-word-wrap-label"
                  className={`switch${draft.editorWordWrap ? ' switch--on' : ''}`}
                  onClick={() => updateDraft('editorWordWrap', !draft.editorWordWrap)}
                  disabled={saving}
                >
                  <span className="switch__thumb" />
                </button>
              </div>

              <div className="setting-row">
                <div>
                  <span id="settings-minimap-label" className="field__label">
                    Minimap
                  </span>
                  <p className="field__help">
                    Show the small overview of the file on the right edge of the editor.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={draft.editorMinimap}
                  aria-labelledby="settings-minimap-label"
                  className={`switch${draft.editorMinimap ? ' switch--on' : ''}`}
                  onClick={() => updateDraft('editorMinimap', !draft.editorMinimap)}
                  disabled={saving}
                >
                  <span className="switch__thumb" />
                </button>
              </div>

              <div className="setting-row">
                <div>
                  <span id="settings-ignored-label" className="field__label">
                    Show ignored folders
                  </span>
                  <p className="field__help">
                    Also list node_modules, .git, dist, and build in the explorer and quick open.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={draft.showIgnoredFolders}
                  aria-labelledby="settings-ignored-label"
                  className={`switch${draft.showIgnoredFolders ? ' switch--on' : ''}`}
                  onClick={() => updateDraft('showIgnoredFolders', !draft.showIgnoredFolders)}
                  disabled={saving}
                >
                  <span className="switch__thumb" />
                </button>
              </div>
            </section>

            <section className="settings-section" aria-labelledby="settings-autocomplete-title">
              <h3 id="settings-autocomplete-title" className="settings-section__title">
                Inline autocomplete
              </h3>

              <div className="setting-row">
                <div>
                  <span id="settings-autocomplete-enabled-label" className="field__label">
                    Enable autocomplete
                  </span>
                  <p className="field__help">
                    Shows grey ghost text while you type. Uses a local Ollama model only.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={draft.autocompleteEnabled}
                  aria-labelledby="settings-autocomplete-enabled-label"
                  className={`switch${draft.autocompleteEnabled ? ' switch--on' : ''}`}
                  onClick={() => updateDraft('autocompleteEnabled', !draft.autocompleteEnabled)}
                  disabled={saving}
                >
                  <span className="switch__thumb" />
                </button>
              </div>

              <div className="field">
                <label className="field__label" htmlFor="settings-autocomplete-model">
                  Autocomplete model
                </label>
                <input
                  id="settings-autocomplete-model"
                  className="text-input"
                  type="text"
                  value={draft.autocompleteModel ?? ''}
                  onChange={(event) =>
                    updateDraft('autocompleteModel', event.target.value.length > 0 ? event.target.value : null)
                  }
                  placeholder="Leave empty for automatic"
                  spellCheck={false}
                  autoComplete="off"
                  disabled={saving}
                />
                <p className="field__help">
                  Leave empty to use qwen2.5-coder:1.5b, another installed coder model, or your selected model.
                </p>
              </div>

              <div className="field">
                <div className="field__label-row">
                  <label className="field__label" htmlFor="settings-autocomplete-max-chars">
                    Max suggestion length
                  </label>
                  <output className="field__value" htmlFor="settings-autocomplete-max-chars">
                    {draft.autocompleteMaxChars} chars
                  </output>
                </div>
                <input
                  id="settings-autocomplete-max-chars"
                  className="range"
                  type="range"
                  min={MIN_AUTOCOMPLETE_MAX_CHARS}
                  max={MAX_AUTOCOMPLETE_MAX_CHARS}
                  step={8}
                  value={draft.autocompleteMaxChars}
                  onChange={(event) => updateDraft('autocompleteMaxChars', Number(event.target.value))}
                  disabled={saving}
                />
              </div>
            </section>

            <section className="settings-section" aria-labelledby="settings-terminal-title">
              <h3 id="settings-terminal-title" className="settings-section__title">
                Terminal
              </h3>
              <div className="field">
                <label className="field__label" htmlFor="settings-terminal-shell">
                  Default shell
                </label>
                <input
                  id="settings-terminal-shell"
                  className="text-input"
                  type="text"
                  value={draft.terminalShell ?? ''}
                  onChange={(event) => updateDraft('terminalShell', event.target.value.length > 0 ? event.target.value : null)}
                  placeholder="Leave empty for automatic"
                  spellCheck={false}
                  autoComplete="off"
                  disabled={saving}
                />
                <p className="field__help">Path to a shell program. Leave empty to let Cometflow choose.</p>
              </div>
            </section>

            <section className="settings-section" aria-labelledby="settings-git-title">
              <h3 id="settings-git-title" className="settings-section__title">
                Git
              </h3>
              <div className="field">
                <label className="field__label" htmlFor="settings-git-author-name">
                  Author name
                </label>
                <input
                  id="settings-git-author-name"
                  className="text-input"
                  type="text"
                  value={draft.gitAuthorName}
                  onChange={(event) => updateDraft('gitAuthorName', event.target.value)}
                  placeholder="Your name"
                  spellCheck={false}
                  autoComplete="off"
                  disabled={saving}
                />
              </div>
              <div className="field">
                <label className="field__label" htmlFor="settings-git-author-email">
                  Author email
                </label>
                <input
                  id="settings-git-author-email"
                  className="text-input"
                  type="email"
                  value={draft.gitAuthorEmail}
                  onChange={(event) => updateDraft('gitAuthorEmail', event.target.value)}
                  placeholder="you@example.com"
                  spellCheck={false}
                  autoComplete="off"
                  disabled={saving}
                />
                <p className="field__help">Used for commits when set.</p>
              </div>
            </section>

            <section className="settings-section" aria-labelledby="settings-api-keys-title">
              <h3 id="settings-api-keys-title" className="settings-section__title">
                API keys
              </h3>
              <p className="field__help">
                Optional. Keys stay on this device in encrypted storage. The app works without them using Ollama.
              </p>
              {(['gemini', 'openai', 'anthropic', 'openrouter'] as ApiKeyProvider[]).map((provider) => {
                const status = providerStatus(provider)
                const busy = apiKeyBusy === provider
                return (
                  <div className="field" key={provider}>
                    <div className="field__label-row">
                      <span className="field__label">{providerLabel(provider)}</span>
                      <span className="field__value">{statusLabel(provider)}</span>
                    </div>
                    {status?.masked && (
                      <p className="field__help">Saved key: {status.masked}</p>
                    )}
                    <div className="settings-footer__actions">
                      <input
                        className="text-input"
                        type={showKeys[provider] ? 'text' : 'password'}
                        value={keyInputs[provider]}
                        onChange={(event) =>
                          setKeyInputs((previous) => ({ ...previous, [provider]: event.target.value }))
                        }
                        placeholder="Paste an API key"
                        spellCheck={false}
                        autoComplete="off"
                        disabled={busy}
                      />
                      <button
                        type="button"
                        className="btn btn--ghost btn--small"
                        onClick={() => setShowKeys((previous) => ({ ...previous, [provider]: !previous[provider] }))}
                        disabled={busy}
                      >
                        {showKeys[provider] ? 'Hide' : 'Show'}
                      </button>
                      <button
                        type="button"
                        className="btn btn--primary btn--small"
                        onClick={() => void handleSaveKey(provider)}
                        disabled={busy || keyInputs[provider].trim().length === 0}
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        className="btn btn--ghost btn--small"
                        onClick={() => void handleRemoveKey(provider)}
                        disabled={busy || status?.status === 'not_set'}
                      >
                        Remove
                      </button>
                      <button
                        type="button"
                        className="btn btn--ghost btn--small"
                        onClick={() => void handleVerifyKey(provider)}
                        disabled={busy || status?.status === 'not_set'}
                      >
                        {busy ? 'Working…' : 'Verify'}
                      </button>
                      <button
                        type="button"
                        className="link-button"
                        onClick={() => void window.cometflow.app.openExternal(providerHelpUrl(provider))}
                      >
                        How to get a key
                      </button>
                    </div>
                  </div>
                )
              })}
              {apiKeyMessage && <p className="settings-error" role="alert">{apiKeyMessage}</p>}
              <p className="field__help">Keys are verified only when you press Verify. A saved key stays unverified until then.</p>
            </section>

            <section className="settings-section" aria-labelledby="settings-providers-title">
              <h3 id="settings-providers-title" className="settings-section__title">Providers and low-memory mode</h3>
              <label>
                <input type="checkbox" checked={draft.lowMemoryMode} onChange={(event) => updateDraft('lowMemoryMode', event.target.checked)} />
                Low-memory mode (hides heavy models and turns off autocomplete)
              </label>
              <label>
                <input type="checkbox" checked={draft.reducedMotion} onChange={(event) => updateDraft('reducedMotion', event.target.checked)} />
                Reduced motion
              </label>
              <p className="settings-help">Routing (local-first by default; cloud only when selected)</p>
              {(['chat', 'autocomplete', 'explain', 'agent', 'review'] as const).map((task) => (
                <div key={task} className="settings-row">
                  <label>{task}</label>
                  <input
                    value={draft.routing?.[task] ?? ''}
                    onChange={(event) => updateDraft('routing', { ...(draft.routing ?? {}), [task]: event.target.value })}
                    placeholder="model name"
                  />
                </div>
              ))}
            </section>

            <section className="settings-section" aria-labelledby="settings-deploy-title">
              <h3 id="settings-deploy-title" className="settings-section__title">
                Deploy
              </h3>
              <p className="field__help">
                Optional. Tokens stay on this device in encrypted storage. Deploys use your own Vercel or
                Cloudflare account.
              </p>
              {(['vercel', 'cloudflare'] as DeployProvider[]).map((provider) => {
                const status = deployStatus(provider)
                const busy = deployBusy === provider
                return (
                  <div className="field" key={provider}>
                    <div className="field__label-row">
                      <span className="field__label">{deployProviderLabel(provider)}</span>
                      <span className="field__value">{deployStatusLabel(provider)}</span>
                    </div>
                    {status?.masked && <p className="field__help">Saved token: {status.masked}</p>}
                    <p className="field__help">{deployHelpText(provider)}</p>
                    <div className="settings-footer__actions">
                      <input
                        className="text-input"
                        type={showDeployTokens[provider] ? 'text' : 'password'}
                        value={deployInputs[provider]}
                        onChange={(event) =>
                          setDeployInputs((previous) => ({ ...previous, [provider]: event.target.value }))
                        }
                        placeholder="Paste a deploy token"
                        spellCheck={false}
                        autoComplete="off"
                        disabled={busy}
                      />
                      <button
                        type="button"
                        className="btn btn--ghost btn--small"
                        onClick={() =>
                          setShowDeployTokens((previous) => ({
                            ...previous,
                            [provider]: !previous[provider]
                          }))
                        }
                        disabled={busy}
                      >
                        {showDeployTokens[provider] ? 'Hide' : 'Show'}
                      </button>
                      <button
                        type="button"
                        className="btn btn--primary btn--small"
                        onClick={() => void handleSaveDeployToken(provider)}
                        disabled={busy || deployInputs[provider].trim().length === 0}
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        className="btn btn--ghost btn--small"
                        onClick={() => void handleRemoveDeployToken(provider)}
                        disabled={busy || status?.status === 'not_set'}
                      >
                        Remove
                      </button>
                      <button
                        type="button"
                        className="btn btn--ghost btn--small"
                        onClick={() => void handleVerifyDeployToken(provider)}
                        disabled={busy || status?.status === 'not_set'}
                      >
                        {busy ? 'Working…' : 'Verify'}
                      </button>
                      <button
                        type="button"
                        className="link-button"
                        onClick={() => void window.cometflow.app.openExternal(deployHelpUrl(provider))}
                      >
                        Token page
                      </button>
                    </div>
                  </div>
                )
              })}
              {deployMessage && <p className="settings-error" role="alert">{deployMessage}</p>}
            </section>

            <section className="settings-section" aria-labelledby="settings-ai-title">
              <h3 id="settings-ai-title" className="settings-section__title">
                AI coding
              </h3>
              <div className="setting-row">
                <div>
                  <span id="settings-ai-auto-context-label" className="field__label">
                    Automatic context
                  </span>
                  <p className="field__help">
                    Reads relevant files automatically when you chat. Turn it off to send only what you mention.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={draft.aiAutoContext}
                  aria-labelledby="settings-ai-auto-context-label"
                  className={`switch${draft.aiAutoContext ? ' switch--on' : ''}`}
                  onClick={() => updateDraft('aiAutoContext', !draft.aiAutoContext)}
                  disabled={saving}
                >
                  <span className="switch__thumb" />
                </button>
              </div>
              <div className="setting-row">
                <div>
                  <span id="settings-chat-compression-label" className="field__label">
                    Compress old chat context
                  </span>
                  <p className="field__help">
                    Replaces older messages with a short summary when the chat grows.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={draft.chatCompression}
                  aria-labelledby="settings-chat-compression-label"
                  className={`switch${draft.chatCompression ? ' switch--on' : ''}`}
                  onClick={() => updateDraft('chatCompression', !draft.chatCompression)}
                  disabled={saving}
                >
                  <span className="switch__thumb" />
                </button>
              </div>
            </section>

            <section className="settings-section" aria-labelledby="settings-agent-title">
              <h3 id="settings-agent-title" className="settings-section__title">
                Agent
              </h3>
              <div className="field">
                <label className="field__label" htmlFor="settings-agent-retry-limit">
                  Retry limit
                </label>
                <input
                  id="settings-agent-retry-limit"
                  className="text-input"
                  type="number"
                  min={1}
                  max={10}
                  value={draft.agentRetryLimit}
                  onChange={(event) => updateDraft('agentRetryLimit', Number(event.target.value))}
                  disabled={saving}
                />
              </div>
              <div className="field">
                <label className="field__label" htmlFor="settings-agent-verification">
                  Verification command
                </label>
                <input
                  id="settings-agent-verification"
                  className="text-input"
                  type="text"
                  value={draft.agentVerificationCommand ?? ''}
                  onChange={(event) => updateDraft('agentVerificationCommand', event.target.value.length > 0 ? event.target.value : null)}
                  disabled={saving}
                />
              </div>
              {(['fileModification', 'terminalCommand', 'networkRequest', 'dependencyInstall', 'deploy'] as const).map((key) => (
                <div className="setting-row" key={key}>
                  <div>
                    <span className="field__label">{key}</span>
                    <p className="field__help">Ask before this action.</p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={draft.agentPermissions[key]}
                    className={`switch${draft.agentPermissions[key] ? ' switch--on' : ''}`}
                    onClick={() =>
                      updateDraft('agentPermissions', {
                        ...draft.agentPermissions,
                        [key]: !draft.agentPermissions[key]
                      })
                    }
                    disabled={saving}
                  >
                    <span className="switch__thumb" />
                  </button>
                </div>
              ))}
              <p className="field__help">Destructive commands always ask.</p>
              <div className="field">
                <span className="field__label">Permission policy per category</span>
                <p className="field__help">Allow runs the action, Ask shows a confirm dialog, Deny refuses it.</p>
                {(Object.keys(PERMISSION_ACTION_LABELS) as PermissionAction[]).map((action) => (
                  <div className="setting-row" key={action}>
                    <label className="field__label" htmlFor={`settings-policy-${action}`}>
                      {PERMISSION_ACTION_LABELS[action]}
                    </label>
                    <select
                      id={`settings-policy-${action}`}
                      className="text-input"
                      value={draft.permissionPolicies[action]}
                      onChange={(event) =>
                        updateDraft('permissionPolicies', {
                          ...draft.permissionPolicies,
                          [action]: event.target.value as PermissionPolicy
                        })
                      }
                      disabled={saving}
                    >
                      {PERMISSION_POLICIES.map((policy) => (
                        <option key={policy} value={policy}>
                          {policy === 'allow' ? 'Allow' : policy === 'ask' ? 'Ask' : 'Deny'}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            </section>

            <section className="settings-section" aria-labelledby="settings-editor-power-title">
              <h3 id="settings-editor-power-title" className="settings-section__title">
                Editor power
              </h3>
              <p className="field__help">Snippets and keybindings are stored in settings.</p>
              <div className="field">
                <span className="field__label">Snippets</span>
                <ul>
                  {draft.snippets.map((snippet, index) => (
                    <li key={index}>{snippet.prefix}: {snippet.name}</li>
                  ))}
                </ul>
              </div>
              <div className="field">
                <span className="field__label">Custom keybindings</span>
                <ul>
                  {draft.customKeybindings.map((binding, index) => (
                    <li key={index}>{binding.command}: {binding.key}</li>
                  ))}
                </ul>
              </div>
            </section>

            <section className="settings-section" aria-labelledby="settings-keybindings-title">
              <h3 id="settings-keybindings-title" className="settings-section__title">
                Keybindings
              </h3>
              <table className="settings-table">
                <thead>
                  <tr>
                    <th>Command</th>
                    <th>Key</th>
                  </tr>
                </thead>
                <tbody>
                  {draft.customKeybindings.map((binding, index) => (
                    <tr key={index}>
                      <td>{binding.command}</td>
                      <td>
                        <input
                          value={binding.key}
                          onChange={(event) => {
                            const next = [...draft.customKeybindings]
                            next[index] = { ...binding, key: event.target.value }
                            setDraft((previous) => ({ ...previous, customKeybindings: next }))
                          }}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <button
                type="button"
                className="btn btn--small"
                onClick={() => setDraft((previous) => ({ ...previous, customKeybindings: [] }))}
              >
                Reset keybindings
              </button>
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
