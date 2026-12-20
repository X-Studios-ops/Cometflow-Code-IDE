import { useCallback, useEffect, useState } from 'react'
import type { AppSettings } from '@shared/contracts'
import { userMessageFromError } from '@shared/errors'

export interface SettingsController {
  settings: AppSettings | null
  loading: boolean
  error: string | null
  reload: () => Promise<void>
  save: (next: AppSettings) => Promise<AppSettings>
}

/** Loads settings from disk once, and saves changes through the main process. */
export function useSettings(): SettingsController {
  const [settings, setSettings] = useState<AppSettings | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const reload = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const loaded = await window.cometflow.settings.get()
      setSettings(loaded)
    } catch (caught) {
      setError(userMessageFromError(caught))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void reload()
  }, [reload])

  const save = useCallback(async (next: AppSettings): Promise<AppSettings> => {
    try {
      const saved = await window.cometflow.settings.save(next)
      setSettings(saved)
      return saved
    } catch (caught) {
      throw new Error(userMessageFromError(caught), { cause: caught })
    }
  }, [])

  return { settings, loading, error, reload, save }
}
