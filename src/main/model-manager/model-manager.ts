import os from 'node:os'
import type { AppSettings, ModelCatalogStatus } from '@shared/contracts'
import { OllamaProvider } from '../ai-providers/ollama'
import { checkOllamaCli, OllamaClient } from '../models/ollama-client'
import type { AiProvider } from '../ai-providers/provider'
import type { SettingsStore } from '../settings/settings-store'
import type { ApiKeyProvider } from '@shared/contracts'
import type { ApiKeyStore as ApiKeyStoreClass } from '../ai-keys/api-key-store'
import { GeminiProvider } from '../ai-providers/gemini'
import { OpenAIProvider } from '../ai-providers/openai'
import { AnthropicProvider } from '../ai-providers/anthropic'
import { OpenRouterProvider } from '../ai-providers/openrouter'
import type { CloudModel, CloudProvider } from '../ai-providers/cloud-provider'

export interface ChatContext {
  provider: AiProvider
  settings: AppSettings
}

export type CloudModelId = `${ApiKeyProvider}::${string}`

const CLOUD_PREFIX = /^(gemini|openai|anthropic|openrouter)::(.+)$/

export function parseCloudModel(selectedModel: string | null): { provider: ApiKeyProvider; model: string } | null {
  if (!selectedModel) return null
  const match = CLOUD_PREFIX.exec(selectedModel)
  if (!match) return null
  const providerRaw = match[1]
  const model = match[2]
  if (!providerRaw || !model) return null
  const provider = providerRaw as ApiKeyProvider
  return { provider, model }
}

export function makeCloudModelId(provider: ApiKeyProvider, model: string): CloudModelId {
  return `${provider}::${model}`
}

const PROVIDER_LABELS: Record<ApiKeyProvider, string> = {
  gemini: 'Google Gemini',
  openai: 'OpenAI',
  anthropic: 'Anthropic',
  openrouter: 'OpenRouter'
}

export class ModelManager {
  constructor(
    private readonly settingsStore: SettingsStore,
    private readonly apiKeyStore: ApiKeyStoreClass
  ) {}

  createProvider(baseUrl: string): AiProvider {
    return new OllamaProvider(baseUrl)
  }

  createCloudProvider(provider: ApiKeyProvider, apiKey: string): CloudProvider {
    switch (provider) {
      case 'gemini':
        return new GeminiProvider(apiKey)
      case 'openai':
        return new OpenAIProvider(apiKey)
      case 'anthropic':
        return new AnthropicProvider(apiKey)
      case 'openrouter':
        return new OpenRouterProvider(apiKey)
      default:
        throw new Error('Unknown cloud provider.')
    }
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

  async listCloudModels(): Promise<{ provider: ApiKeyProvider; id: string; label: string }[]> {
    const result: { provider: ApiKeyProvider; id: string; label: string }[] = []
    const statuses = await this.apiKeyStore.statuses()
    for (const status of statuses) {
      if (status.status === 'not_set') continue
      const key = await this.apiKeyStore.loadKey(status.provider)
      if (!key) continue
      const provider = this.createCloudProvider(status.provider, key)
      let models: CloudModel[]
      try {
        models = await provider.listModels(AbortSignal.timeout(15_000))
      } catch {
        continue
      }
      for (const model of models) {
        result.push({
          provider: status.provider,
          id: makeCloudModelId(status.provider, model.id),
          label: `${PROVIDER_LABELS[status.provider]}: ${model.label}`
        })
      }
    }
    return result
  }

  async pullModel(
    model: string,
    onProgress: (progress: { status: string; completed: number | null; total: number | null; percent: number | null }) => void,
    signal?: AbortSignal
  ): Promise<void> {
    const settings = await this.settingsStore.get()
    const client = new OllamaClient(settings.ollamaUrl)
    await client.pull(model, (progress) => onProgress(progress), signal)
  }

  async deleteModel(model: string): Promise<void> {
    const settings = await this.settingsStore.get()
    const client = new OllamaClient(settings.ollamaUrl)
    await client.delete(model)
  }

  async prepareChat(): Promise<ChatContext> {
    const settings = await this.settingsStore.get()
    const cloud = parseCloudModel(settings.selectedModel)
    if (cloud) {
      const key = await this.apiKeyStore.loadKey(cloud.provider)
      if (!key) {
        throw new Error(`Add your ${PROVIDER_LABELS[cloud.provider]} API key in Settings to use this model.`)
      }
      return { provider: this.createCloudProvider(cloud.provider, key), settings }
    }
    return { provider: this.createProvider(settings.ollamaUrl), settings }
  }
}
