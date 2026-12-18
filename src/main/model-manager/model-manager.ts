import type { AppSettings, ModelCatalogStatus } from '@shared/contracts'
import { OllamaProvider } from '../ai-providers/ollama'
import type { AiProvider } from '../ai-providers/provider'
import type { SettingsStore } from '../settings/settings-store'

export interface ChatContext {
  provider: AiProvider
  settings: AppSettings
}

/**
 * Connects saved settings to the active AI provider. It is the single place
 * that decides which provider to ask for a model list or a chat reply.
 */
export class ModelManager {
  constructor(private readonly settingsStore: SettingsStore) {}

  createProvider(baseUrl: string): AiProvider {
    // Ollama is the only provider in this milestone. Add new providers here.
    return new OllamaProvider(baseUrl)
  }

  async detect(): Promise<ModelCatalogStatus> {
    const settings = await this.settingsStore.get()
    const provider = this.createProvider(settings.ollamaUrl)
    const probe = await provider.probe()

    return {
      online: probe.online,
      providerLabel: provider.label,
      baseUrl: provider.baseUrl,
      version: probe.version,
      models: probe.models,
      error: probe.error
    }
  }

  /** Reads the saved server address and chat defaults for a new stream. */
  async prepareChat(): Promise<ChatContext> {
    const settings = await this.settingsStore.get()
    return { provider: this.createProvider(settings.ollamaUrl), settings }
  }
}
