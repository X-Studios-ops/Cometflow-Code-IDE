import type { ProviderChatRequest, ProviderMessage } from './provider'
import type { LocalModel } from '@shared/contracts'
import type { CloudModel, CloudProvider, FetchImpl, ProviderVerification } from './cloud-provider'
import {
  describeHttpError,
  isRecord,
  parseJsonSafe,
  providerMessageToText,
  textOrNull
} from './cloud-provider'

const ANTHROPIC_BASE_URL = 'https://api.anthropic.com/v1'
const ANTHROPIC_VERSION = '2023-06-01'
const DEFAULT_MAX_TOKENS = 4096

export class AnthropicProvider implements CloudProvider {
  readonly id = 'anthropic'
  readonly label = 'Anthropic'
  readonly baseUrl = ANTHROPIC_BASE_URL

  private readonly apiKey: string
  private readonly fetchImpl: FetchImpl

  constructor(apiKey: string, fetchImpl?: FetchImpl) {
    this.apiKey = apiKey
    this.fetchImpl = fetchImpl ?? fetch
  }

  async probe(): Promise<{ online: boolean; version: string | null; models: LocalModel[]; error: string | null }> {
    try {
      await this.listModels()
      return { online: true, version: null, models: [] as LocalModel[], error: null }
    } catch (error) {
      return {
        online: false,
        version: null,
        models: [] as LocalModel[],
        error: error instanceof Error ? error.message : 'The provider did not answer.'
      }
    }
  }

  static listRequest(baseUrl: string, apiKey: string): { url: string; init: RequestInit } {
    return {
      url: `${baseUrl.replace(/\/+$/, '')}/models`,
      init: {
        method: 'GET',
        headers: {
          'x-api-key': apiKey,
          'anthropic-version': ANTHROPIC_VERSION,
          Accept: 'application/json'
        }
      }
    }
  }

  static parseModels(payload: unknown): CloudModel[] {
    if (!isRecord(payload) || !Array.isArray(payload.data)) return []
    const models: CloudModel[] = []
    for (const item of payload.data) {
      if (!isRecord(item)) continue
      const id = textOrNull(item.id)
      if (!id) continue
      const label = textOrNull(item.display_name) ?? id
      models.push({ id, label })
    }
    return models.sort((left, right) => left.id.localeCompare(right.id))
  }

  static parseError(payload: unknown, status: number): string {
    if (isRecord(payload)) {
      if (isRecord(payload.error)) {
        const message = textOrNull(payload.error.message)
        if (message) return describeHttpError(status, message)
      }
      const message = textOrNull(payload.message)
      if (message) return describeHttpError(status, message)
    }
    return describeHttpError(status, null)
  }

  static parseChatDelta(line: string): string | null {
    const trimmed = line.trim()
    if (!trimmed.startsWith('data:')) return null
    const data = trimmed.slice(5).trim()
    const payload = parseJsonSafe(data)
    if (!isRecord(payload)) return null
    if (payload.type !== 'content_block_delta') return null
    const delta = isRecord(payload.delta) ? payload.delta : null
    if (!delta || delta.type !== 'text_delta') return null
    return typeof delta.text === 'string' ? delta.text : null
  }

  static chatRequest(
    baseUrl: string,
    model: string,
    messages: ProviderMessage[],
    temperature: number,
    apiKey: string
  ): { url: string; init: RequestInit } {
    const system = providerMessageToText(messages, 'system')
    const chatMessages = messages
      .filter((message) => message.role === 'user' || message.role === 'assistant')
      .map((message) => ({ role: message.role, content: message.content }))

    const body: Record<string, unknown> = {
      model,
      max_tokens: DEFAULT_MAX_TOKENS,
      messages: chatMessages,
      temperature,
      stream: true
    }
    if (system.length > 0) body.system = system

    return {
      url: `${baseUrl.replace(/\/+$/, '')}/messages`,
      init: {
        method: 'POST',
        headers: {
          'x-api-key': apiKey,
          'anthropic-version': ANTHROPIC_VERSION,
          Accept: 'text/event-stream',
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(body)
      }
    }
  }

  async listModels(signal?: AbortSignal): Promise<CloudModel[]> {
    const request = AnthropicProvider.listRequest(this.baseUrl, this.apiKey)
    let response: Response
    try {
      response = await this.fetchImpl(request.url, signal ? { ...request.init, signal } : request.init)
    } catch {
      throw new Error('Could not reach the provider. Check your internet connection and try again.')
    }
    const text = await response.text()
    const payload = parseJsonSafe(text)
    if (!response.ok) throw new Error(AnthropicProvider.parseError(payload, response.status))
    return AnthropicProvider.parseModels(payload)
  }

  async verifyKey(signal?: AbortSignal): Promise<ProviderVerification> {
    try {
      const models = await this.listModels(signal)
      return {
        valid: true,
        message: `Connected. ${models.length} model${models.length === 1 ? '' : 's'} available.`,
        details: models[0]?.id ?? null
      }
    } catch (error) {
      return {
        valid: false,
        message: error instanceof Error ? error.message : 'The provider did not answer.',
        details: null
      }
    }
  }

  async streamChat(
    request: ProviderChatRequest,
    signal: AbortSignal,
    onDelta: (content: string) => void,
    _onToolCall?: (toolCall: { id: string; name: string; arguments: unknown }) => void
  ): Promise<void> {
    const built = AnthropicProvider.chatRequest(
      this.baseUrl,
      request.model,
      request.messages,
      request.temperature,
      this.apiKey
    )
    let response: Response
    try {
      response = await this.fetchImpl(built.url, { ...built.init, signal })
    } catch (error) {
      if (signal.aborted) throw error
      throw new Error('Could not reach the provider. Check your internet connection and try again.', { cause: error })
    }

    if (!response.ok) {
      const text = await response.text()
      throw new Error(AnthropicProvider.parseError(parseJsonSafe(text), response.status))
    }
    if (!response.body) throw new Error('The provider returned an empty response.')

    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    try {
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        let newlineIndex = buffer.indexOf('\n')
        while (newlineIndex !== -1) {
          const line = buffer.slice(0, newlineIndex).replace(/\r$/, '')
          buffer = buffer.slice(newlineIndex + 1)
          const delta = AnthropicProvider.parseChatDelta(line)
          if (delta) onDelta(delta)
          newlineIndex = buffer.indexOf('\n')
        }
      }
      buffer += decoder.decode()
      const tail = buffer.trim()
      if (tail.length > 0) {
        const delta = AnthropicProvider.parseChatDelta(tail)
        if (delta) onDelta(delta)
      }
    } finally {
      try {
        await reader.cancel()
      } catch {
        // The stream is already closed.
      }
      reader.releaseLock()
    }
  }
}
