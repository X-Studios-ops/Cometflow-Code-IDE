import { useCallback, useEffect, useRef, useState } from 'react'
import { userMessageFromError } from '@shared/errors'
import {
  packageActionRunning,
  type PackageAction,
  type PackageEcosystem,
  type PackageJobRequest,
  type PackagesListing
} from '@shared/packages'

const MAX_JOB_OUTPUT_CHARS = 120_000

export interface PackageJobState {
  running: boolean
  title: string
  ecosystem: PackageEcosystem
  action: PackageAction
  name: string
  output: string
  result: { ok: boolean; message: string } | null
}

export interface PackagesController {
  listing: PackagesListing | null
  loading: boolean
  loadError: string | null
  job: PackageJobState | null
  refresh: () => Promise<void>
  runJob: (request: PackageJobRequest) => Promise<void>
  dismissResult: () => void
  clearJob: () => void
}

function appendJobOutput(current: string, text: string): string {
  const next = current + text
  if (next.length <= MAX_JOB_OUTPUT_CHARS) return next
  return `… earlier output was dropped …\n${next.slice(next.length - MAX_JOB_OUTPUT_CHARS)}`
}

/**
 * State for the Packages panel: the pip and npm listings for the open folder
 * and the one package job that can run at a time, with its live output.
 */
export function usePackages(folderPath: string | null): PackagesController {
  const [listing, setListing] = useState<PackagesListing | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [job, setJob] = useState<PackageJobState | null>(null)
  const jobRunningRef = useRef(false)

  const refresh = useCallback(async (): Promise<void> => {
    setLoading(true)
    try {
      const next = await window.cometflow.packages.list()
      setListing(next)
      setLoadError(null)
    } catch (caught) {
      setLoadError(userMessageFromError(caught))
    } finally {
      setLoading(false)
    }
  }, [])

  // Load on mount and whenever the open folder changes.
  useEffect(() => {
    void refresh()
  }, [folderPath, refresh])

  // Live output and the final result of the running package job.
  useEffect(
    () =>
      window.cometflow.packages.onEvent((event) => {
        if (event.type === 'started') {
          setJob((current) => (current ? { ...current, title: event.message } : current))
        } else if (event.type === 'output') {
          setJob((current) => (current ? { ...current, output: appendJobOutput(current.output, event.text) } : current))
        } else {
          jobRunningRef.current = false
          setJob((current) =>
            current ? { ...current, running: false, result: { ok: event.ok, message: event.message } } : current
          )
          void refresh()
        }
      }),
    [refresh]
  )

  const runJob = useCallback(async (request: PackageJobRequest): Promise<void> => {
    if (jobRunningRef.current) return
    jobRunningRef.current = true
    setJob({
      running: true,
      title: packageActionRunning(request.action, request.name),
      ecosystem: request.ecosystem,
      action: request.action,
      name: request.name,
      output: '',
      result: null
    })
    try {
      await window.cometflow.packages.run(request)
    } catch (caught) {
      jobRunningRef.current = false
      setJob((current) =>
        current ? { ...current, running: false, result: { ok: false, message: userMessageFromError(caught) } } : current
      )
    }
  }, [])

  const dismissResult = useCallback(() => {
    setJob((current) => (current && !current.running ? { ...current, output: '', result: null } : current))
  }, [])

  const clearJob = useCallback(() => setJob(null), [])

  return { listing, loading, loadError, job, refresh, runJob, dismissResult, clearJob }
}
