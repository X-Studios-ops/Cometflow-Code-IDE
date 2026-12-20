import { useCallback, useEffect, useRef, useState } from 'react'
import type { ModelCatalogStatus, ModelPullEvent, ModelPullProgress } from '@shared/contracts'
import { userMessageFromError } from '@shared/errors'
import { useModelManager } from '@renderer/model-manager/useModelManager'

export interface PullState {
  model: string
  jobId: string | null
  progress: ModelPullProgress | null
  running: boolean
  message: string | null
  error: string | null
}

export interface ModelsController {
  catalog: ModelCatalogStatus | null
  checking: boolean
  refresh: () => Promise<void>
  pull: PullState | null
  pullModel: (model: string) => Promise<void>
  cancelPull: () => void
  deleteModel: (model: string) => Promise<void>
}

/**
 * Model manager state: the installed Ollama catalogue plus one in-flight pull
 * with its streamed progress, and delete. Detection and refresh come from the
 * existing model manager hook.
 */
export function useModels(ollamaUrl: string): ModelsController {
  const base = useModelManager(ollamaUrl)
  const [pull, setPull] = useState<PullState | null>(null)
  const pullRef = useRef<PullState | null>(null)

  useEffect(() => {
    pullRef.current = pull
  }, [pull])

  const pullModel = useCallback(async (model: string): Promise<void> => {
    if (pullRef.current?.running) return
    const next: PullState = { model, jobId: null, progress: null, running: true, message: null, error: null }
    setPull(next)
    pullRef.current = next
    try {
      const { jobId } = await window.cometflow.models.pull(model)
      setPull((current) => (current && current.model === model ? { ...current, jobId } : current))
    } catch (caught) {
      setPull((current) =>
        current && current.model === model ? { ...current, running: false, error: userMessageFromError(caught) } : current
      )
    }
  }, [])

  const cancelPull = useCallback((): void => {
    const current = pullRef.current
    if (!current) return
    if (current.jobId) void window.cometflow.models.cancelPull(current.jobId)
    setPull({ ...current, running: false, error: 'Pull cancelled.' })
  }, [])

  const deleteModel = useCallback(async (model: string): Promise<void> => {
    await window.cometflow.models.delete(model)
    await base.refresh()
  }, [base])

  // Live progress for the pull that is currently running.
  useEffect(
    () =>
      window.cometflow.models.onPullEvent((event: ModelPullEvent) => {
        const current = pullRef.current
        if (!current || event.model !== current.model) return
        if (event.type === 'progress') {
          setPull((state) => (state && state.model === event.model ? { ...state, progress: event.progress } : state))
        } else if (event.type === 'done') {
          setPull((state) => (state && state.model === event.model ? { ...state, running: false, message: event.message, progress: state.progress } : state))
          void base.refresh()
        } else {
          setPull((state) => (state && state.model === event.model ? { ...state, running: false, error: event.message } : state))
        }
      }),
    [base]
  )

  return {
    catalog: base.catalog,
    checking: base.checking,
    refresh: base.refresh,
    pull,
    pullModel,
    cancelPull,
    deleteModel
  }
}
