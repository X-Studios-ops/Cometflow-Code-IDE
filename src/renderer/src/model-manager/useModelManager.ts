import { useCallback, useEffect, useRef, useState } from 'react'
import type { ModelCatalogStatus } from '@shared/contracts'
import { userMessageFromError } from '@shared/errors'

const OFFLINE_RETRY_MS = 15_000

export interface ModelManagerController {
  /** Null until the first check finishes. */
  catalog: ModelCatalogStatus | null
  checking: boolean
  refresh: () => Promise<void>
}

/** Asks the main process for the installed Ollama models and keeps them fresh. */
export function useModelManager(ollamaUrl: string): ModelManagerController {
  const [catalog, setCatalog] = useState<ModelCatalogStatus | null>(null)
  const [checking, setChecking] = useState(false)
  const requestSequence = useRef(0)

  const refresh = useCallback(async () => {
    const sequence = ++requestSequence.current
    setChecking(true)

    try {
      const nextCatalog = await window.cometflow.models.detect()
      if (sequence === requestSequence.current) setCatalog(nextCatalog)
    } catch (caught) {
      if (sequence === requestSequence.current) {
        setCatalog({
          online: false,
          cliAvailable: false,
          providerLabel: 'Ollama',
          baseUrl: ollamaUrl,
          version: null,
          models: [],
          totalRamBytes: 0,
          error: userMessageFromError(caught)
        })
      }
    } finally {
      if (sequence === requestSequence.current) setChecking(false)
    }
  }, [ollamaUrl])

  // A new saved address means a fresh check.
  useEffect(() => {
    setCatalog(null)
    void refresh()
  }, [refresh])

  // While Ollama is offline, check again quietly so it appears when started.
  const isOnline = catalog?.online ?? false
  useEffect(() => {
    if (!catalog || isOnline) return
    const timer = window.setInterval(() => {
      void refresh()
    }, OFFLINE_RETRY_MS)
    return () => window.clearInterval(timer)
  }, [catalog, isOnline, refresh])

  return { catalog, checking, refresh }
}
