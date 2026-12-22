import { useMemo, useState, type FormEvent, type ReactElement } from 'react'
import {
  ArrowUp,
  CircleCheck,
  CircleExclamationPoint,
  ExternalLink,
  Package,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X
} from 'lucide-react'
import type { AppSettings } from '@shared/contracts'
import {
  validatePackageName,
  type EcosystemStatus,
  type PackageAction,
  type PackageEcosystem,
  type PackageInfo,
  type PackagesListing
} from '@shared/packages'
import { usePackages, type PackagesController } from './usePackages'
import { PanelEmptyState } from '@renderer/ui/EmptyState'
import './packages.css'

interface PackagesPanelProps {
  folderPath: string | null
  settings: AppSettings
  onOpenFolder?: () => void
}

type EcosystemFilter = 'all' | PackageEcosystem

function openExternal(url: string): void {
  void window.cometflow.app.openExternal(url).catch(() => undefined)
}

function managerTitle(ecosystem: PackageEcosystem): string {
  return ecosystem === 'python' ? 'Python packages · pip' : 'Node packages · package.json'
}

function helpLabel(ecosystem: PackageEcosystem, url: string): string {
  if (ecosystem === 'node') return 'Get Node.js'
  return url.includes('pip') ? 'Get pip' : 'Get Python'
}

/** The Packages view: pip and npm packages for the open folder with install, upgrade, and remove. */
export function PackagesPanel({ folderPath, settings, onOpenFolder }: PackagesPanelProps) {
  const packages = usePackages(folderPath)
  const [filter, setFilter] = useState<EcosystemFilter>('all')
  const [search, setSearch] = useState('')
  const [installEcosystem, setInstallEcosystem] = useState<PackageEcosystem>('python')
  const [installName, setInstallName] = useState('')
  const [formError, setFormError] = useState<string | null>(null)

  const dark = settings.editorTheme === 'dark'
  const listing = packages.listing
  const job = packages.job
  const jobRunning = job?.running === true
  const needle = search.trim().toLowerCase()

  const visible = useCallbackFilter(listing, filter, needle)

  const submitInstall = (event: FormEvent): void => {
    event.preventDefault()
    const name = installName.trim()
    const nameError = validatePackageName(installEcosystem, name)
    if (nameError) {
      setFormError(nameError)
      return
    }
    setFormError(null)
    setInstallName('')
    void packages.runJob({ ecosystem: installEcosystem, action: 'install', name })
  }

  const act = (packageInfo: PackageInfo, action: PackageAction): void => {
    void packages.runJob({ ecosystem: packageInfo.ecosystem, action, name: packageInfo.name })
  }

  const renderEcosystem = (status: EcosystemStatus): ReactElement => {
    const items = visible[status.ecosystem]
    return (
      <section className="pkg-card" aria-label={managerTitle(status.ecosystem)}>
        <header className="pkg-card__head">
          <div>
            <h3 className="pkg-card__title">{managerTitle(status.ecosystem)}</h3>
            <p className="pkg-card__sub">
              {status.available
                ? `${status.packages.length} installed ${status.packages.length === 1 ? 'package' : 'packages'}${needle.length > 0 ? ` · ${items.length} shown` : ''}`
                : 'Not available on this computer'}
            </p>
          </div>
          <span className={`pkg-badge pkg-badge--${status.ecosystem}`}>{status.ecosystem === 'python' ? 'pip' : 'npm'}</span>
        </header>

        {!status.available && (
          <div className="pkg-missing" role="alert">
            <CircleExclamationPoint size={16} aria-hidden="true" />
            <div className="pkg-missing__text">
              <p className="pkg-missing__title">
                {status.ecosystem === 'python' ? 'Python and pip are needed for this list' : 'Node.js and npm are needed for this list'}
              </p>
              <p className="pkg-missing__copy">{status.error}</p>
              {status.helpUrl && (
                <button type="button" className="btn btn--primary btn--small" onClick={() => openExternal(status.helpUrl)}>
                  <ExternalLink size={13} aria-hidden="true" />
                  {helpLabel(status.ecosystem, status.helpUrl)}
                </button>
              )}
            </div>
          </div>
        )}

        {status.available && status.error && (
          <div className="pkg-missing" role="alert">
            <CircleExclamationPoint size={16} aria-hidden="true" />
            <div className="pkg-missing__text">
              <p className="pkg-missing__copy">{status.error}</p>
              {status.helpUrl && (
                <button type="button" className="btn btn--small" onClick={() => openExternal(status.helpUrl)}>
                  <ExternalLink size={13} aria-hidden="true" />
                  {helpLabel(status.ecosystem, status.helpUrl)}
                </button>
              )}
            </div>
          </div>
        )}

        {status.available && status.note && <p className="pkg-note">{status.note}</p>}

        {status.available && !status.error && status.packages.length > 0 && items.length === 0 && (
          <p className="pkg-note">No packages match “{search.trim()}”.</p>
        )}

        {items.length > 0 && (
          <ul className="pkg-list">
            {items.map((item) => (
              <li key={item.name} className="pkg-row">
                <span className="pkg-row__name" title={item.name}>
                  {item.name}
                </span>
                <span className="pkg-row__version" title={`Installed version ${item.version}`}>
                  {item.version}
                </span>
                <div className="pkg-row__actions">
                  <button
                    type="button"
                    className="pkg-action"
                    disabled={jobRunning}
                    title={`Upgrade ${item.name} to the latest version`}
                    onClick={() => act(item, 'upgrade')}
                  >
                    <ArrowUp size={13} aria-hidden="true" />
                    Upgrade
                  </button>
                  <button
                    type="button"
                    className="pkg-action pkg-action--danger"
                    disabled={jobRunning}
                    title={`Uninstall ${item.name}`}
                    onClick={() => act(item, 'uninstall')}
                  >
                    <Trash2 size={13} aria-hidden="true" />
                    Uninstall
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    )
  }

  return (
    <main className={`editor-main packages-view${dark ? ' editor-shell--dark' : ''}`} aria-label="Packages">
      <header className="packages-view__head">
        <div className="packages-view__heading">
          <p className="packages-view__eyebrow">
            <Package size={13} aria-hidden="true" />
            Packages
          </p>
          <h2 className="packages-view__title">Install and manage packages</h2>
          <p className="packages-view__sub">
            {folderPath
              ? `Python packages with pip, and Node packages from package.json in ${listing?.projectName ?? 'the open folder'}.`
              : 'Python packages with pip. Open a folder in Code mode to manage its Node packages too.'}
          </p>
        </div>
        <button
          type="button"
          className="btn btn--small"
          disabled={packages.loading || jobRunning}
          onClick={() => void packages.refresh()}
        >
          <RefreshCw size={14} aria-hidden="true" className={packages.loading ? 'pkg-spin' : ''} />
          Refresh
        </button>
      </header>

      <div className="packages-view__body">
        {!folderPath && (
          <PanelEmptyState
            title="No workspace open"
            description="Open a folder in Code mode to manage its pip and npm packages."
            actionLabel="Open Code"
            onAction={onOpenFolder}
          />
        )}
        <form className="pkg-install" onSubmit={submitInstall}>
          <div className="pkg-install__row">
            <label className="pkg-sr" htmlFor="pkg-ecosystem">
              Package manager
            </label>
            <select
              id="pkg-ecosystem"
              className="pkg-select"
              value={installEcosystem}
              disabled={jobRunning}
              onChange={(event) => {
                setInstallEcosystem(event.target.value === 'node' ? 'node' : 'python')
                setFormError(null)
              }}
            >
              <option value="python">pip install</option>
              <option value="node">npm install</option>
            </select>
            <input
              className="pkg-input"
              type="text"
              value={installName}
              placeholder={installEcosystem === 'python' ? 'Package name, for example requests' : 'Package name, for example express or @types/node'}
              aria-label="Package name to install"
              autoComplete="off"
              spellCheck={false}
              disabled={jobRunning}
              onChange={(event) => {
                setInstallName(event.target.value)
                setFormError(null)
              }}
            />
            <button
              type="submit"
              className="btn btn--primary btn--small"
              disabled={jobRunning || installName.trim().length === 0}
            >
              <Plus size={14} aria-hidden="true" />
              Install
            </button>
          </div>
          {formError && (
            <p className="pkg-form-error" role="alert">
              {formError}
            </p>
          )}
          {installEcosystem === 'node' && !folderPath && (
            <p className="pkg-form-hint">Open a folder in Code mode to install Node packages into it.</p>
          )}
        </form>

        {job && (
          <section className={`pkg-job${job.result ? (job.result.ok ? ' pkg-job--ok' : ' pkg-job--error') : ''}`} aria-label="Package job">
            <header className="pkg-job__head">
              <div className="pkg-job__title">
                {job.running ? (
                  <RefreshCw size={14} aria-hidden="true" className="pkg-spin" />
                ) : job.result?.ok ? (
                  <CircleCheck size={15} aria-hidden="true" />
                ) : (
                  <CircleExclamationPoint size={15} aria-hidden="true" />
                )}
                <span>{job.result ? job.result.message : job.title}</span>
              </div>
              <div className="pkg-job__tools">
                {!job.running && job.output.length > 0 && (
                  <span className="pkg-job__meta">Output kept below</span>
                )}
                <button
                  type="button"
                  className="pkg-icon-button"
                  aria-label="Dismiss package job"
                  title="Dismiss"
                  onClick={packages.clearJob}
                >
                  <X size={14} aria-hidden="true" />
                </button>
              </div>
            </header>
            {job.output.length > 0 && (
              <pre className="pkg-job__output" aria-label="Package job output" tabIndex={0}>
                {job.output}
              </pre>
            )}
            {job.running && job.output.length === 0 && (
              <p className="pkg-job__waiting">Waiting for the first output line…</p>
            )}
          </section>
        )}

        {packages.loadError && (
          <div className="pkg-missing" role="alert">
            <CircleExclamationPoint size={16} aria-hidden="true" />
            <div className="pkg-missing__text">
              <p className="pkg-missing__copy">{packages.loadError}</p>
            </div>
          </div>
        )}

        <div className="pkg-filterbar">
          <div className="pkg-search">
            <Search size={14} aria-hidden="true" />
            <input
              type="text"
              value={search}
              placeholder="Filter installed packages"
              aria-label="Filter installed packages"
              autoComplete="off"
              spellCheck={false}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
          <div className="pkg-filter" role="group" aria-label="Package manager filter">
            {(['all', 'python', 'node'] as EcosystemFilter[]).map((option) => (
              <button
                key={option}
                type="button"
                className={`pkg-filter__item${filter === option ? ' pkg-filter__item--active' : ''}`}
                aria-pressed={filter === option}
                onClick={() => setFilter(option)}
              >
                {option === 'all' ? 'All' : option === 'python' ? 'Python' : 'Node'}
              </button>
            ))}
          </div>
        </div>

        {!listing && packages.loading ? (
          <p className="pkg-note" role="status">
            Reading installed packages…
          </p>
        ) : listing ? (
          <div className="pkg-columns">
            {filter !== 'node' && renderEcosystem(listing.python)}
            {filter !== 'python' && renderEcosystem(listing.node)}
          </div>
        ) : null}
      </div>
    </main>
  )
}

/** Filters both package lists by manager and name. */
function useCallbackFilter(
  listing: PackagesListing | null,
  filter: EcosystemFilter,
  needle: string
): Record<PackageEcosystem, PackageInfo[]> {
  return useMemo(() => {
    const match = (item: PackageInfo): boolean => needle.length === 0 || item.name.toLowerCase().includes(needle)
    const python = (listing?.python.packages ?? []).filter(match)
    const node = (listing?.node.packages ?? []).filter(match)
    return {
      python: filter === 'node' ? [] : python,
      node: filter === 'python' ? [] : node
    }
  }, [listing, filter, needle])
}

export type { PackagesController }
