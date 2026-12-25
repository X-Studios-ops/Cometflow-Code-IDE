import { useEffect, useState } from 'react'
import type { DeployProgressEvent, DeployProvider, DeployTokenView } from '@shared/contracts'
import { userMessageFromError } from '@shared/errors'
import { Button, PanelHeader, Select, TextInput } from '@renderer/ui'
import './deploy.css'

interface DeployPanelProps {
  folderPath: string | null
}

const PROVIDERS: { value: DeployProvider; label: string }[] = [
  { value: 'vercel', label: 'Vercel' },
  { value: 'cloudflare', label: 'Cloudflare Pages' }
]

const STATE_LABEL: Record<DeployProgressEvent['state'], string> = {
  preparing: 'Preparing',
  uploading: 'Uploading',
  building: 'Building',
  ready: 'Ready',
  failed: 'Failed'
}

export function DeployPanel({ folderPath }: DeployPanelProps) {
  const [provider, setProvider] = useState<DeployProvider>('vercel')
  const [projectName, setProjectName] = useState('')
  const [selectedFolder, setSelectedFolder] = useState<string | null>(folderPath)
  const [statuses, setStatuses] = useState<DeployTokenView[]>([])
  const [progress, setProgress] = useState<DeployProgressEvent | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setSelectedFolder(folderPath)
  }, [folderPath])

  useEffect(() => {
    let cancelled = false
    void window.cometflow.deploy
      .get()
      .then((items) => {
        if (!cancelled) setStatuses(items)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    const off = window.cometflow.deploy.onEvent((event) => {
      setProgress(event)
      if (event.state === 'ready' || event.state === 'failed') setBusy(false)
    })
    return off
  }, [])

  const tokenStatus = statuses.find((item) => item.provider === provider)
  const tokenReady = Boolean(tokenStatus && tokenStatus.status !== 'not_set')

  const handleChooseFolder = async (): Promise<void> => {
    try {
      const opened = await window.cometflow.project.openDialog()
      if (opened) setSelectedFolder(opened.path)
    } catch (caught) {
      setError(userMessageFromError(caught))
    }
  }

  const handleDeploy = async (): Promise<void> => {
    if (!selectedFolder) {
      setError('Open or choose a folder before deploying.')
      return
    }
    if (projectName.trim().length === 0) {
      setError('Enter a project name.')
      return
    }
    if (!tokenReady) {
      setError('Save a deploy token in Settings first.')
      return
    }
    setBusy(true)
    setError(null)
    setProgress({
      jobId: '',
      provider,
      state: 'preparing',
      message: 'Starting the deployment…',
      url: null
    })
    try {
      await window.cometflow.deploy.run({
        provider,
        folderPath: selectedFolder,
        projectName: projectName.trim()
      })
    } catch (caught) {
      setBusy(false)
      setProgress({
        jobId: '',
        provider,
        state: 'failed',
        message: userMessageFromError(caught),
        url: null
      })
    }
  }

  const liveUrl = progress?.url ?? null
  const failed = progress?.state === 'failed'
  const ready = progress?.state === 'ready'

  return (
    <div className="ds-panel deploy-panel">
      <PanelHeader title="Deploy" subtitle="Publish a folder to Vercel or Cloudflare Pages with your own token." />

      <div className="deploy-panel__field">
        <label className="deploy-panel__label" htmlFor="deploy-provider">
          Provider
        </label>
        <Select
          id="deploy-provider"
          value={provider}
          onChange={(event) => setProvider(event.target.value as DeployProvider)}
          disabled={busy}
          options={PROVIDERS}
        />
        <p className="deploy-panel__help">
          {tokenStatus?.masked
            ? `Token saved: ${tokenStatus.masked}`
            : 'No token saved. Add one in Settings → Deploy.'}
        </p>
      </div>

      <div className="deploy-panel__field">
        <label className="deploy-panel__label" htmlFor="deploy-folder">
          Folder to deploy
        </label>
        <div className="deploy-panel__row">
          <TextInput
            id="deploy-folder"
            type="text"
            value={selectedFolder ?? ''}
            onChange={(event) => setSelectedFolder(event.target.value)}
            placeholder="Choose a folder"
            disabled={busy}
            spellCheck={false}
          />
          <Button variant="ghost" size="sm" onClick={() => void handleChooseFolder()} disabled={busy}>
            Choose
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setSelectedFolder(folderPath)} disabled={busy || !folderPath}>
            Use open folder
          </Button>
        </div>
        <p className="deploy-panel__help">
          If the folder contains dist, build, or out, that output folder is uploaded. Otherwise the
          selected folder is uploaded as-is.
        </p>
      </div>

      <div className="deploy-panel__field">
        <label className="deploy-panel__label" htmlFor="deploy-project">
          Project name
        </label>
        <TextInput
          id="deploy-project"
          type="text"
          value={projectName}
          onChange={(event) => setProjectName(event.target.value)}
          placeholder="my-site"
          disabled={busy}
          spellCheck={false}
        />
      </div>

      <div className="deploy-panel__actions">
        <Button variant="primary" onClick={() => void handleDeploy()} disabled={busy}>
          {busy ? 'Deploying…' : 'Deploy'}
        </Button>
        {(failed || ready) && (
          <Button variant="ghost" onClick={() => void handleDeploy()} disabled={busy}>
            Retry
          </Button>
        )}
      </div>

      {progress && (
        <div className={`deploy-panel__status deploy-panel__status--${progress.state}`}>
          <span className="deploy-panel__state">{STATE_LABEL[progress.state]}</span>
          <span className="deploy-panel__message">{progress.message}</span>
          {progress.state === 'preparing' || progress.state === 'uploading' || progress.state === 'building' ? (
            <span className="deploy-panel__spinner" aria-hidden="true" />
          ) : null}
        </div>
      )}

      {liveUrl && (
        <p className="deploy-panel__help">
          Live URL:{' '}
          <Button variant="ghost" size="sm" onClick={() => void window.cometflow.app.openExternal(liveUrl)}>
            {liveUrl}
          </Button>
        </p>
      )}

      {error && <p className="ds-notice ds-notice--error" role="alert">{error}</p>}

      <p className="deploy-panel__help">
        Nothing is deployed until you press Deploy. No auto-deploy on save.
      </p>
    </div>
  )
}
