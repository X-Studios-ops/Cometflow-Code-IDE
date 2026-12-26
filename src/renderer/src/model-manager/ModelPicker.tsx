import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Check,
  ChevronDown,
  Copy,
  ExternalLink,
  RefreshCw
} from 'lucide-react'
import type { ApiKeyProvider, CloudModelOption, LocalModel, ModelCatalogStatus } from '@shared/contracts'
import { formatBytes } from '@shared/models'
import { FREE_BUILT_IN_MODELS, tierBadgeClass } from '@shared/built-in-models'
import { ModelLabel } from './ModelLabel'
import './model-picker.css'

const OLLAMA_DOWNLOAD_URL = 'https://ollama.com/download'
const PULL_EXAMPLE = 'ollama pull qwen2.5-coder:7b'

interface ModelPickerProps {
  catalog: ModelCatalogStatus | null
  checking: boolean
  selectedModel: string | null
  disabled: boolean
  onSelect: (name: string) => void
  onRefresh: () => void
}

function hostFromUrl(raw: string): string {
  try {
    return new URL(raw).host
  } catch {
    return raw
  }
}

function modelMeta(model: LocalModel): string {
  return [formatBytes(model.sizeBytes), model.parameterSize, model.quantization]
    .filter((part): part is string => Boolean(part))
    .join(' · ')
}

function CopyableCommand({ command }: { command: string }) {
  const [copied, setCopied] = useState(false)

  const copy = async (): Promise<void> => {
    try {
      await window.cometflow.clipboard.writeText(command)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1_600)
    } catch {
      // Copying is a convenience. Leave the command visible if it fails.
    }
  }

  return (
    <div className="command-copy">
      <code>{command}</code>
      <button type="button" onClick={() => void copy()} aria-label="Copy command" title="Copy command">
        {copied ? <Check size={14} /> : <Copy size={14} />}
      </button>
    </div>
  )
}

/**
 * The sidebar model picker: shows Ollama status, lists installed local models,
 * and lets the user choose the model used for the next reply.
 */
export function ModelPicker({
  catalog,
  checking,
  selectedModel,
  disabled,
  onSelect,
  onRefresh
}: ModelPickerProps) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const [cloudModels, setCloudModels] = useState<CloudModelOption[]>([])
  const [customProvider, setCustomProvider] = useState<ApiKeyProvider>('openai')
  const [customModelId, setCustomModelId] = useState('')

  const online = catalog?.online ?? false

  useEffect(() => {
    if (disabled) setOpen(false)
  }, [disabled])

  useEffect(() => {
    if (!open) return

    const handlePointerDown = (event: PointerEvent): void => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        setOpen(false)
        triggerRef.current?.focus()
      }
    }

    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])

  const toggle = (): void => {
    if (!open) {
      onRefresh()
      void refreshCloudModels()
    }
    setOpen((value) => !value)
  }

  const refreshCloudModels = useCallback(async (): Promise<void> => {
    try {
      const models = await window.cometflow.cloudModels.list()
      setCloudModels(models)
    } catch {
      setCloudModels([])
    }
  }, [])

  const statusLabel = !catalog
    ? 'Looking for Ollama…'
    : online
      ? `${catalog.providerLabel} connected`
      : `${catalog.providerLabel} offline`

  return (
    <div className="model-picker" ref={rootRef}>
      <div className="model-picker__card">
        <div className="model-picker__status">
          <span
            className={`status-dot ${
              !catalog ? 'status-dot--checking' : online ? 'status-dot--online' : 'status-dot--offline'
            }`}
            aria-hidden="true"
          />
          <span className="model-picker__status-label">{statusLabel}</span>
          {online && catalog?.version && (
            <span className="model-picker__version">v{catalog.version}</span>
          )}
        </div>

        <button
          ref={triggerRef}
          type="button"
          className="model-picker__trigger"
          onClick={toggle}
          disabled={disabled}
          aria-haspopup="dialog"
          aria-expanded={open}
          title={
            disabled
              ? 'Stop the current reply before switching models.'
              : 'Choose an installed local model'
          }
        >
          <span className="model-picker__selected">
            {selectedModel ? <ModelLabel name={selectedModel} /> : 'Choose a model'}
          </span>
          <ChevronDown
            size={16}
            className={`model-picker__chevron${open ? ' model-picker__chevron--open' : ''}`}
            aria-hidden="true"
          />
        </button>
      </div>

      {open && (
        <div className="model-picker__popover" role="dialog" aria-label="Local models">
          {online && catalog ? (
            <>
              <div className="model-picker__popover-head">
                <div>
                  <strong>
                    {catalog.models.length} installed{' '}
                    {catalog.models.length === 1 ? 'model' : 'models'}
                  </strong>
                  <span>Served by Ollama at {hostFromUrl(catalog.baseUrl)}</span>
                </div>
                <button
                  type="button"
                  className="icon-button"
                  onClick={onRefresh}
                  disabled={checking}
                  aria-label="Refresh model list"
                  title="Refresh model list"
                >
                  <RefreshCw size={15} className={checking ? 'spin' : undefined} />
                </button>
              </div>

              {catalog.models.length > 0 ? (
                <ul className="model-picker__list" role="listbox" aria-label="Installed models">
                  {catalog.models.map((model) => {
                    const selected = model.name === selectedModel
                    const meta = modelMeta(model)

                    return (
                      <li key={model.name} role="presentation">
                        <button
                          type="button"
                          role="option"
                          aria-selected={selected}
                          className={`model-option${selected ? ' model-option--selected' : ''}`}
                          onClick={() => {
                            onSelect(model.name)
                            setOpen(false)
                          }}
                        >
                        <span className="model-option__top">
                          <ModelLabel name={model.name} />
                          {selected && <Check size={16} aria-hidden="true" />}
                        </span>
                        <span className="model-option__meta">{meta}</span>
                      </button>
                    </li>
                    )
                  })}
                </ul>
              ) : (
                <div className="model-picker__empty">
                  <p className="model-picker__empty-title">No local models yet</p>
                  <p>Pull a model in a terminal. It will appear here after you refresh.</p>
                  <CopyableCommand command={PULL_EXAMPLE} />
                </div>
              )}
            </>
          ) : catalog ? (
            <div className="model-picker__empty">
              <p className="model-picker__empty-title">Ollama is not answering</p>
              <p>{catalog.error ?? `Cometflow could not reach ${catalog.baseUrl}.`}</p>
              <p>Install Ollama if you have not yet. Start it, then check again.</p>
              <div className="model-picker__empty-actions">
                <button
                  type="button"
                  className="btn btn--primary btn--small"
                  onClick={onRefresh}
                  disabled={checking}
                >
                  <RefreshCw size={14} className={checking ? 'spin' : undefined} />
                  {checking ? 'Checking…' : 'Check again'}
                </button>
                <button
                  type="button"
                  className="btn btn--ghost btn--small"
                  onClick={() => {
                    void window.cometflow.app.openExternal(OLLAMA_DOWNLOAD_URL).catch(() => undefined)
                  }}
                >
                  <ExternalLink size={14} />
                  Get Ollama
                </button>
              </div>
            </div>
          ) : (
            <div className="model-picker__empty">
              <p>Looking for a local Ollama server…</p>
            </div>
          )}

          {cloudModels.length > 0 && (
            <>
              <div className="model-picker__popover-head">
                <div>
                  <strong>Cloud models</strong>
                  <span>From your saved API keys</span>
                </div>
              </div>
              <ul className="model-picker__list" role="listbox" aria-label="Cloud models">
                {cloudModels.map((model) => {
                  const selected = model.id === selectedModel
                  return (
                    <li key={model.id} role="presentation">
                      <button
                        type="button"
                        role="option"
                        aria-selected={selected}
                        className={`model-option${selected ? ' model-option--selected' : ''}`}
                        onClick={() => {
                          onSelect(model.id)
                          setOpen(false)
                        }}
                      >
                        <span className="model-option__top">
                          <ModelLabel name={model.id} />
                          {selected && <Check size={16} aria-hidden="true" />}
                        </span>
                        <span className="model-option__meta">{model.label}</span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            </>
          )}

          {FREE_BUILT_IN_MODELS.length > 0 && (
            <>
              <div className="model-picker__popover-head">
                <div>
                  <strong>Free models</strong>
                  <span>Needs that provider's own free API key. Free tiers have rate limits.</span>
                </div>
              </div>
              <ul className="model-picker__list" role="listbox" aria-label="Free models">
                {FREE_BUILT_IN_MODELS.map((model) => {
                  const id = `${model.provider}::${model.id}`
                  const selected = id === selectedModel
                  return (
                    <li key={id} role="presentation">
                      <button
                        type="button"
                        role="option"
                        aria-selected={selected}
                        className={`model-option${selected ? ' model-option--selected' : ''}`}
                        onClick={() => {
                          onSelect(id)
                          setOpen(false)
                        }}
                      >
                        <span className="model-option__top">
                          <ModelLabel name={id} />
                          <span className={`model-tier-badge ${tierBadgeClass(model.tier)}`}>{model.tier}</span>
                          {selected && <Check size={16} aria-hidden="true" />}
                        </span>
                        <span className="model-option__meta">{model.description}</span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            </>
          )}

          <div className="model-picker__empty">
            <p className="model-picker__empty-title">Use a custom model id</p>
            <div className="model-picker__empty-actions">
              <select
                value={customProvider}
                onChange={(event) => setCustomProvider(event.target.value as ApiKeyProvider)}
                aria-label="Cloud provider"
              >
                <option value="gemini">Google Gemini</option>
                <option value="openai">OpenAI</option>
                <option value="anthropic">Anthropic</option>
                <option value="openrouter">OpenRouter</option>
              </select>
              <input
                type="text"
                value={customModelId}
                onChange={(event) => setCustomModelId(event.target.value)}
                placeholder="model id"
                aria-label="Custom model id"
              />
              <button
                type="button"
                className="btn btn--ghost btn--small"
                onClick={() => {
                  const trimmed = customModelId.trim()
                  if (trimmed.length === 0) return
                  onSelect(`${customProvider}::${trimmed}`)
                  setCustomModelId('')
                  setOpen(false)
                }}
              >
                Use
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
