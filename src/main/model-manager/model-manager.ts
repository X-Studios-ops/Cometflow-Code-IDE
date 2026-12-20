import os from 'node:os'
import type { AppSettings, ModelCatalogStatus } from '@shared/contracts'
import { OllamaProvider } from '../ai-providers/ollama'
import { checkOllamaCli, OllamaClient } from '../models/ollama-client'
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
    const cliAvailable = await checkOllamaCli()

    return {
      online: probe.online,
      cliAvailable,
      providerLabel: provider.label,
      baseUrl: provider.baseUrl,
      version: probe.version,
      models: probe.models,
      totalRamBytes: os.totalmem(),
      error: probe.error
    }
  }

  /** Pulls a model with streamed progress. The caller owns cancellation. */
  async pullModel(
    model: string,
    onProgress: (progress: { status: string; completed: number | null; total: number | null; percent: number | null }) => void,
    signal?: AbortSignal
  ): Promise<void> {
    const settings = await this.settingsStore.get()
    const client = new OllamaClient(settings.ollamaUrl)
    await client.pull(model, (progress) => onProgress(progress), signal)
  }

  /** Deletes a model from the local Ollama server. */
  async deleteModel(model: string): Promise<void> {
    const settings = await this.settingsStore.get()
    const client = new OllamaClient(settings.ollamaUrl)
    await client.delete(model)
  }

  /** Reads the saved server address and chat defaults for a new stream. */
  async prepareChat(): Promise<ChatContext> {
    const settings = await this.settingsStore.get()
    return { provider: this.createProvider(settings.ollamaUrl), settings }
  }
}
