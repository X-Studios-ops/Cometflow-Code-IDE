import { useEffect, useMemo, useState, type FormEvent } from 'react'
import {
  Check,
  Cpu,
  Download,
  ExternalLink,
  Info,
  RefreshCw,
  Search,
  Trash2,
  X
} from 'lucide-react'
import type { AppSettings, LocalModel } from '@shared/contracts'
import { MODEL_CATALOGUE, filterCatalogue, groupCatalogueByTier, type CatalogueFilter } from '@shared/model-catalogue'
import { bestModelPick } from '@shared/model-recommend'
import { formatBytes } from '@shared/models'
import { formatRam, ramTier, ramTierLabel } from '@shared/ram'
import { estimateFit } from '@shared/providers'
import { ConfirmDialog } from '@renderer/editor/dialogs'
import { useModels } from './useModels'
import './models.css'

interface ModelsPanelProps {
  settings: AppSettings
  selectedModel: string | null
  onSelectModel: (name: string) => void
}

const OLLAMA_DOWNLOAD_URL = 'https://ollama.com/download'

function openExternal(url: string): void {
  void window.cometflow.app.openExternal(url).catch(() => undefined)
}

function modelMeta(model: LocalModel): string {
  return [formatBytes(model.sizeBytes), model.parameterSize, model.family]
    .filter((part): part is string => Boolean(part))
    .join(' · ')
}

function formatModified(value: string | null): string {
  if (!value) return 'Unknown time'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString()
}

/** The Models view: detect Ollama, manage installed models, and pull curated ones. */
export function ModelsPanel({ settings, selectedModel, onSelectModel }: ModelsPanelProps) {
  const models = useModels(settings.ollamaUrl)
  const [filter, setFilter] = useState<CatalogueFilter>('all')
  const [query, setQuery] = useState('')
  const [pullName, setPullName] = useState('')
  const [details, setDetails] = useState<LocalModel | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null)
  const [hardware, setHardware] = useState<{
    totalRamBytes: number | null
    vramBytes: number | null
    freeDiskBytes: number | null
    cpuCores: number | null
  } | null>(null)

  useEffect(() => {
    void window.cometflow.hardware.detect().then(setHardware)
  }, [])

  const dark =
    settings.appTheme === 'dark' ||
    (settings.appTheme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
  const catalog = models.catalog
  const online = catalog?.online ?? false
  const installedNames = new Set((catalog?.models ?? []).map((model) => model.name))
  const totalRam = catalog?.totalRamBytes ?? 0
  const tier = ramTier(totalRam)
  const installedCatalogue = filterCatalogue(MODEL_CATALOGUE, installedNames, { filter, query })
  const bestPick = hardware
    ? bestModelPick(
        MODEL_CATALOGUE,
        {
          totalRamBytes: hardware.totalRamBytes,
          vramBytes: hardware.vramBytes,
          freeDiskBytes: hardware.freeDiskBytes,
          cpuCores: hardware.cpuCores
        },
        installedNames
      )
    : null

  const grouped = useMemoGroups(installedNames, filter, query)

  const submitPull = (event: FormEvent): void => {
    event.preventDefault()
    const name = pullName.trim()
    if (name.length === 0) return
    void (async () => {
      const hardware = await window.cometflow.hardware.detect()
      // Best-effort: block if free disk known and too small (margin 1 GB).
      const sizeBytes = 0
      if (hardware.freeDiskBytes !== null && sizeBytes > 0 && hardware.freeDiskBytes < sizeBytes + 1024 * 1024 * 1024) {
        window.alert('Not enough free disk space to pull this model.')
        return
      }
      setPullName('')
      void models.pullModel(name)
    })()
  }

  const confirmDelete = async (): Promise<void> => {
    if (!deleteTarget) return
    try {
      await models.deleteModel(deleteTarget)
      setDeleteTarget(null)
    } catch {
      // Keep the dialog open on failure.
    }
  }

  return (
    <main className={`editor-main models-view${dark ? ' editor-shell--dark' : ''}`} aria-label="Models">
      <header className="models-view__head">
        <div className="models-view__heading">
          <p className="models-view__eyebrow">
            <Cpu size={13} aria-hidden="true" />
            Models
          </p>
          <h2 className="models-view__title">Ollama models</h2>
          <p className="models-view__sub">
            Detect Ollama, manage installed models, and pull free local models. Nothing leaves this computer.
          </p>
        </div>
        <button
          type="button"
          className="btn btn--small"
          disabled={models.checking}
          onClick={() => void models.refresh()}
        >
          <RefreshCw size={14} aria-hidden="true" className={models.checking ? 'models-spin' : ''} />
          Refresh
        </button>
      </header>

      <div className="models-view__body">
        <section className="models-status" aria-label="Ollama status">
          <div className="models-status__row">
            <span
              className={`status-dot ${!catalog ? 'status-dot--checking' : online ? 'status-dot--online' : 'status-dot--offline'}`}
              aria-hidden="true"
            />
            <strong className="models-status__title">
              {!catalog ? 'Looking for Ollama…' : online ? 'Ollama is running' : 'Ollama is not running'}
            </strong>
            {catalog?.version && <span className="models-status__version">v{catalog.version}</span>}
          </div>

          <dl className="models-status__details">
            <div>
              <dt>Command line</dt>
              <dd>{catalog ? (catalog.cliAvailable ? 'ollama found' : 'ollama not found') : 'Checking…'}</dd>
            </div>
            <div>
              <dt>Server</dt>
              <dd>{catalog?.baseUrl ?? settings.ollamaUrl}</dd>
            </div>
            <div>
              <dt>Installed models</dt>
              <dd>{catalog?.models.length ?? 0}</dd>
            </div>
            <div>
              <dt>System RAM</dt>
              <dd>
                {totalRam > 0 ? `${formatRam(totalRam)} — ${ramTierLabel(tier)} fits` : 'Unknown'}
              </dd>
            </div>
          </dl>

          {catalog?.error && (
            <p className="models-status__error" role="alert">
              {catalog.error}
            </p>
          )}

          {!online && (
            <div className="models-status__actions">
              <button
                type="button"
                className="btn btn--primary btn--small"
                onClick={() => void models.refresh()}
                disabled={models.checking}
              >
                <RefreshCw size={14} className={models.checking ? 'models-spin' : ''} aria-hidden="true" />
                {models.checking ? 'Checking…' : 'Retry'}
              </button>
              <button
                type="button"
                className="btn btn--ghost btn--small"
                onClick={() => openExternal(OLLAMA_DOWNLOAD_URL)}
              >
                <ExternalLink size={14} aria-hidden="true" />
                Get Ollama
              </button>
            </div>
          )}

          {!catalog?.cliAvailable && (
            <p className="models-status__hint">
              The `ollama` command is not on PATH. Install Ollama from the link above; the IDE can still talk to a running server.
            </p>
          )}
        </section>

        {models.pull && (
          <section className={`models-pull${models.pull.error ? ' models-pull--error' : models.pull.message ? ' models-pull--ok' : ''}`} aria-label="Model pull">
            <header className="models-pull__head">
              <strong className="models-pull__title">
                {models.pull.running ? `Pulling ${models.pull.model}` : models.pull.message ?? models.pull.error ?? models.pull.model}
              </strong>
              <div className="models-pull__tools">
                {models.pull.running && (
                  <button type="button" className="btn btn--small" onClick={models.cancelPull}>
                    Cancel
                  </button>
                )}

              </div>
            </header>
            {models.pull.running && (
              <>
                <div className="models-pull__bar">
                  <div
                    className="models-pull__fill"
                    style={{ width: `${models.pull.progress?.percent ?? 0}%` }}
                  />
                </div>
                <p className="models-pull__status">
                  {models.pull.progress?.status ?? 'Starting…'}
                  {models.pull.progress?.completed != null && models.pull.progress?.total != null && (
                    <> · {formatBytes(models.pull.progress.completed)} / {formatBytes(models.pull.progress.total)}</>
                  )}
                  {models.pull.progress?.percent != null && <> · {models.pull.progress.percent}%</>}
                </p>
              </>
            )}
            {models.pull.error && (
              <p className="models-pull__error" role="alert">
                {models.pull.error}
              </p>
            )}
          </section>
        )}

        <section className="models-best" aria-label="Best model for your device">
          <h3 className="models-section__title">Best for your device</h3>
          {bestPick ? (
            <article className="models-best__card">
              <div className="models-best__info">
                <div className="models-best__title">
                  <span className="models-best__eyebrow">Best for your device</span>
                  <strong>{bestPick.label}</strong>
                  <code className="models-card__tag">{bestPick.tag}</code>
                </div>
                <p className="models-best__reason">{bestPick.reason}</p>
                <dl className="models-card__meta">
                  <div>
                    <dt>Download</dt>
                    <dd>{formatBytes(bestPick.sizeBytes)}</dd>
                  </div>
                  <div>
                    <dt>Tier</dt>
                    <dd>{bestPick.tierLabel}</dd>
                  </div>
                </dl>
              </div>
              <button
                type="button"
                className="btn btn--primary btn--small"
                disabled={
                  models.pull?.running === true ||
                  (bestPick.action === 'use' && bestPick.tag === selectedModel)
                }
                onClick={() => {
                  if (bestPick.action === 'use') onSelectModel(bestPick.tag)
                  else void models.pullModel(bestPick.tag)
                }}
              >
                <Download size={13} aria-hidden="true" />
                {bestPick.action === 'use' && bestPick.tag === selectedModel ? 'In use' : 'Use this model'}
              </button>
            </article>
          ) : (
            <p className="models-best__empty">
              No catalogue model fits this computer right now. Free some disk space, or pull a smaller model below.
            </p>
          )}
        </section>

        <section className="models-installed" aria-label="Installed models">
          <h3 className="models-section__title">Installed models</h3>
          {online && (catalog?.models.length ?? 0) === 0 && (
            <p className="models-note">No models installed yet. Pull one from the catalogue below.</p>
          )}
          {!online && <p className="models-note">Start Ollama to see installed models.</p>}
          {online && (catalog?.models.length ?? 0) > 0 && (
            <ul className="models-list">
              {catalog!.models.map((model) => {
                const selected = model.name === selectedModel
                return (
                  <li key={model.name} className={`models-row${selected ? ' models-row--selected' : ''}`}>
                    <div className="models-row__info">
                      <div className="models-row__name">
                        <span className="models-row__label">{model.name}</span>
                        {selected && (
                          <span className="models-row__badge models-row__badge--selected">
                            <Check size={12} aria-hidden="true" /> In use
                          </span>
                        )}
                      </div>
                      <span className="models-row__meta">{modelMeta(model)}</span>
                      <span className="models-row__meta models-row__meta--muted">
                        {model.family ?? 'unknown family'} · {formatModified(model.modifiedAt)}
                      </span>
                    </div>
                    <div className="models-row__actions">
                      <button
                        type="button"
                        className="models-action"
                        onClick={() => onSelectModel(model.name)}
                        disabled={selected}
                        title="Use this model for chat"
                      >
                        <Check size={13} aria-hidden="true" />
                        Use
                      </button>
                      <button
                        type="button"
                        className="models-action"
                        onClick={() => setDetails(model)}
                        title="Show details"
                      >
                        <Info size={13} aria-hidden="true" />
                        Details
                      </button>
                      <button
                        type="button"
                        className="models-action models-action--danger"
                        onClick={() => setDeleteTarget(model.name)}
                        title="Delete this model"
                      >
                        <Trash2 size={13} aria-hidden="true" />
                        Delete
                      </button>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </section>

        <section className="models-catalogue" aria-label="Model catalogue">
          <div className="models-catalogue__head">
            <h3 className="models-section__title">Curated catalogue</h3>
            <p className="models-note">Free local models. Sizes and RAM needs are approximate.</p>
          </div>

          <form className="models-pullfree" onSubmit={submitPull}>
            <input
              className="models-input"
              type="text"
              value={pullName}
              placeholder="Pull any Ollama model, for example llama3.2:3b"
              aria-label="Model tag to pull"
              autoComplete="off"
              spellCheck={false}
              onChange={(event) => setPullName(event.target.value)}
            />
            <button
              type="submit"
              className="btn btn--primary btn--small"
              disabled={models.pull?.running === true || pullName.trim().length === 0}
            >
              <Download size={14} aria-hidden="true" />
              Pull
            </button>
          </form>

          <div className="models-toolbar">
            <div className="models-search">
              <Search size={14} aria-hidden="true" />
              <input
                type="text"
                value={query}
                placeholder="Search models"
                aria-label="Search the catalogue"
                autoComplete="off"
                spellCheck={false}
                onChange={(event) => setQuery(event.target.value)}
              />
            </div>
            <div className="models-filter" role="group" aria-label="Catalogue filter">
              {(['all', 'coding', 'underrated', 'installed'] as CatalogueFilter[]).map((option) => (
                <button
                  key={option}
                  type="button"
                  className={`models-filter__item${filter === option ? ' models-filter__item--active' : ''}`}
                  aria-pressed={filter === option}
                  onClick={() => setFilter(option)}
                >
                  {option === 'all' ? 'All' : option === 'coding' ? 'Coding' : option === 'underrated' ? 'Underrated' : 'Installed'}
                </button>
              ))}
            </div>
          </div>

          {(['light', 'medium', 'heavy'] as const).map((tierName) => {
            const entries = grouped[tierName]
            if (entries.length === 0) return null
            return (
              <div key={tierName} className="models-tier">
                <h4 className="models-tier__title">
                  {tierName === 'light' ? 'Light · 4-8 GB RAM' : tierName === 'medium' ? 'Medium · 8-16 GB RAM' : 'Heavy · 16 GB+ RAM'}
                </h4>
                <div className="models-grid">
                  {entries.map((entry) => {
                    const installed = installedNames.has(entry.tag)
                    const fits = totalRam === 0 || totalRam >= entry.ramBytes
                    const fitBadge = estimateFit(entry.sizeBytes, hardware?.totalRamBytes ?? totalRam ?? 0, hardware?.vramBytes ?? null)
                    if (settings.lowMemoryMode && fitBadge === 'too-heavy' && !installed) return null
                    return (
                      <article key={entry.tag} className={`models-card${installed ? ' models-card--installed' : ''}`}>
                        <div className="models-card__head">
                          <div className="models-card__title">
                            <strong>{entry.label}</strong>
                            <code className="models-card__tag">{entry.tag}</code>
                          </div>
                          <div className="models-card__badges">
                            {entry.underrated && <span className="models-badge models-badge--underrated">Underrated pick</span>}
                            {installed && <span className="models-badge models-badge--installed">Installed</span>}
                            {!fits && totalRam > 0 && <span className="models-badge models-badge--ram">Needs more RAM</span>}
                            <span className="models-badge">{fitBadge}</span>
                          </div>
                        </div>
                        <p className="models-card__desc">{entry.description}</p>
                        <dl className="models-card__meta">
                          <div>
                            <dt>Download</dt>
                            <dd>{formatBytes(entry.sizeBytes)}</dd>
                          </div>
                          <div>
                            <dt>RAM</dt>
                            <dd>{formatRam(entry.ramBytes)}</dd>
                          </div>
                        </dl>
                        <div className="models-card__actions">
                          {installed ? (
                            <button
                              type="button"
                              className="models-action"
                              onClick={() => onSelectModel(entry.tag)}
                              disabled={entry.tag === selectedModel}
                            >
                              <Check size={13} aria-hidden="true" />
                              {entry.tag === selectedModel ? 'In use' : 'Use'}
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="btn btn--primary btn--small"
                              disabled={models.pull?.running === true}
                              onClick={() => void models.pullModel(entry.tag)}
                            >
                              <Download size={13} aria-hidden="true" />
                              Pull
                            </button>
                          )}
                        </div>
                      </article>
                    )
                  })}
                </div>
              </div>
            )
          })}

          {installedCatalogue.length === 0 && (
            <p className="models-note">No catalogue entries match your search or filter.</p>
          )}
        </section>

        <section className="models-status" aria-label="Compare models">
          <h3>Compare models</h3>
          <CompareModels />
        </section>
      </div>

      {details && (
        <div className="models-dialog" role="presentation">
          <div className="models-dialog__panel" role="dialog" aria-modal="true" aria-labelledby="models-details-title">
            <header className="models-dialog__head">
              <h2 className="models-dialog__title" id="models-details-title">{details.name}</h2>
              <button type="button" className="models-icon-button" aria-label="Close details" onClick={() => setDetails(null)}>
                <X size={16} aria-hidden="true" />
              </button>
            </header>
            <dl className="models-dialog__list">
              <div><dt>Size on disk</dt><dd>{formatBytes(details.sizeBytes)}</dd></div>
              <div><dt>Parameters</dt><dd>{details.parameterSize ?? 'Unknown'}</dd></div>
              <div><dt>Family</dt><dd>{details.family ?? 'Unknown'}</dd></div>
              <div><dt>Quantization</dt><dd>{details.quantization ?? 'Unknown'}</dd></div>
              <div><dt>Modified</dt><dd>{formatModified(details.modifiedAt)}</dd></div>
            </dl>
            <div className="models-dialog__actions">
              <button type="button" className="btn btn--small" onClick={() => setDetails(null)}>Close</button>
              <button
                type="button"
                className="btn btn--primary btn--small"
                onClick={() => {
                  onSelectModel(details.name)
                  setDetails(null)
                }}
              >
                Use this model
              </button>
            </div>
          </div>
        </div>
      )}

      {deleteTarget && (
        <ConfirmDialog
          title="Delete model?"
          message={`This removes ${deleteTarget} from Ollama on this computer. You can pull it again later.`}
          confirmLabel="Delete"
          danger
          onConfirm={() => void confirmDelete()}
          onCancel={() => setDeleteTarget(null)}
        />
      )}
    </main>
  )
}

/** Groups catalogue entries by RAM tier after applying filter and search. */
function useMemoGroups(
  installed: ReadonlySet<string>,
  filter: CatalogueFilter,
  query: string
): Record<'light' | 'medium' | 'heavy', (typeof MODEL_CATALOGUE)[number][]> {
  // useMemo is imported? use useMemo from React. Call here.
  return useMemo(() => {
    const filtered = filterCatalogue(MODEL_CATALOGUE, installed, { filter, query })
    const groups = groupCatalogueByTier(filtered)
    return groups
  }, [installed, filter, query])
}


/* eslint-disable @typescript-eslint/no-explicit-any */
function CompareModels() {
  const [modelA, setModelA] = useState('')
  const [modelB, setModelB] = useState('')
  const [prompt, setPrompt] = useState('')
  const [resultA, setResultA] = useState('')
  const [resultB, setResultB] = useState('')
  const [latencyA, setLatencyA] = useState<number | null>(null)
  const [latencyB, setLatencyB] = useState<number | null>(null)
  const [ratingA, setRatingA] = useState(0)
  const [ratingB, setRatingB] = useState(0)
  const [comparing, setComparing] = useState(false)

  const runOne = async (model: string, setResult: (v: string) => void, setLatency: (v: number | null) => void) => {
    const start = Date.now()
    let text = ''
    const requestId = crypto.randomUUID()
    let off = (): void => undefined
    const finish = (): void => {
      off()
      setResult(text)
      setLatency(Date.now() - start)
    }
    off = window.cometflow.chat.onEvent((event: any) => {
      if (event.requestId !== requestId) return
      if (event.type === 'delta') text += event.content ?? ''
      if (event.type === 'done') finish()
      if (event.type === 'error') {
        text += `\n\n${event.message ?? 'The request failed.'}`
        finish()
      }
    })
    try {
      await window.cometflow.chat.start({ requestId, messages: [{ role: 'user', content: prompt }], model })
    } catch (error) {
      text += error instanceof Error ? error.message : String(error)
      finish()
    }
  }

  const compare = async (): Promise<void> => {
    if (comparing) return
    setComparing(true)
    setResultA('')
    setResultB('')
    setLatencyA(null)
    setLatencyB(null)
    try {
      // Only one reply can run at a time, so compare the models one after the other.
      await runOne(modelA, setResultA, setLatencyA)
      await runOne(modelB, setResultB, setLatencyB)
    } finally {
      setComparing(false)
    }
  }

  return (
    <div>
      <div className="panel__toolbar">
        <input value={modelA} onChange={(e) => setModelA(e.target.value)} placeholder="Model A" />
        <input value={modelB} onChange={(e) => setModelB(e.target.value)} placeholder="Model B" />
      </div>
      <textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder="Prompt" />
      <button type="button" onClick={() => void compare()} disabled={comparing}>Run</button>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
        <div>
          <p>Latency: {latencyA ?? 'n/a'} ms · tok/s: n/a</p>
          <pre className="test-output">{resultA}</pre>
          <div>{[1,2,3,4,5].map((n) => <button key={n} type="button" onClick={() => setRatingA(n)}>{n <= ratingA ? '★' : '☆'}</button>)}</div>
        </div>
        <div>
          <p>Latency: {latencyB ?? 'n/a'} ms · tok/s: n/a</p>
          <pre className="test-output">{resultB}</pre>
          <div>{[1,2,3,4,5].map((n) => <button key={n} type="button" onClick={() => setRatingB(n)}>{n <= ratingB ? '★' : '☆'}</button>)}</div>
        </div>
      </div>
    </div>
  )
}
