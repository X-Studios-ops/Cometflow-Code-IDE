import type { ProviderChatRequest, ProviderMessage, ProviderProbe } from './provider'
import type { LocalModel } from '@shared/contracts'
import type { CloudModel, CloudProvider, FetchImpl, ProviderVerification } from './cloud-provider'
import { describeHttpError, isRecord, parseJsonSafe, textOrNull } from './cloud-provider'

export interface OpenAiCompatibleOptions {
  id: string
  label: string
  baseUrl: string
  apiKey: string
  fetchImpl?: FetchImpl
}

export class OpenAiCompatibleProvider implements CloudProvider {
  readonly id: string
  readonly label: string
  readonly baseUrl: string

  private readonly apiKey: string
  private readonly fetchImpl: FetchImpl

  constructor(options: OpenAiCompatibleOptions) {
    this.id = options.id
    this.label = options.label
    this.baseUrl = options.baseUrl.replace(/\/+$/, '')
    this.apiKey = options.apiKey
    this.fetchImpl = options.fetchImpl ?? fetch
  }

  async probe(): Promise<ProviderProbe> {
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

  static endpoint(baseUrl: string, path: string): string {
    return `${baseUrl.replace(/\/+$/, '')}${path}`
  }

  static listRequest(baseUrl: string, apiKey: string): { url: string; init: RequestInit } {
    return {
      url: OpenAiCompatibleProvider.endpoint(baseUrl, '/models'),
      init: {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${apiKey}`,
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
      const label = textOrNull(item.name) ?? id
      models.push({ id, label })
    }
    return models.sort((left, right) => left.id.localeCompare(right.id))
  }

  static chatRequest(
    baseUrl: string,
    model: string,
    messages: ProviderMessage[],
    temperature: number,
    apiKey: string
  ): { url: string; init: RequestInit } {
    const body = {
      model,
      messages: messages.map((message) => ({ role: message.role, content: message.content })),
      stream: true,
      temperature
    }
    return {
      url: OpenAiCompatibleProvider.endpoint(baseUrl, '/chat/completions'),
      init: {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          Accept: 'text/event-stream',
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(body)
      }
    }
  }

  static parseChatDelta(line: string): string | null {
    const trimmed = line.trim()
    if (!trimmed.startsWith('data:')) return null
    const data = trimmed.slice(5).trim()
    if (data === '[DONE]') return null
    const payload = parseJsonSafe(data)
    if (!isRecord(payload) || !Array.isArray(payload.choices)) return null
    const choice = payload.choices[0]
    if (!isRecord(choice)) return null
    const delta = isRecord(choice.delta) ? choice.delta : null
    return delta && typeof delta.content === 'string' ? delta.content : null
  }

  static parseError(payload: unknown, status: number): string {
    if (isRecord(payload)) {
      if (isRecord(payload.error)) {
        const message = textOrNull(payload.error.message)
        if (message) return describeHttpError(status, message)
      }
      const message = textOrNull(payload.message)
      if (message) return describeHttpError(status, message)
      const errorText = textOrNull(payload.error)
      if (errorText) return describeHttpError(status, errorText)
    }
    return describeHttpError(status, null)
  }

  async listModels(signal?: AbortSignal): Promise<CloudModel[]> {
    const request = OpenAiCompatibleProvider.listRequest(this.baseUrl, this.apiKey)
    let response: Response
    try {
      response = await this.fetchImpl(request.url, signal ? { ...request.init, signal } : request.init)
    } catch {
      throw new Error('Could not reach the provider. Check your internet connection and try again.')
    }
    const text = await response.text()
    const payload = parseJsonSafe(text)
    if (!response.ok) throw new Error(OpenAiCompatibleProvider.parseError(payload, response.status))
    return OpenAiCompatibleProvider.parseModels(payload)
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
    const built = OpenAiCompatibleProvider.chatRequest(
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
      throw new Error(OpenAiCompatibleProvider.parseError(parseJsonSafe(text), response.status))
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
          const delta = OpenAiCompatibleProvider.parseChatDelta(line)
          if (delta) onDelta(delta)
          newlineIndex = buffer.indexOf('\n')
        }
      }
      buffer += decoder.decode()
      const tail = buffer.trim()
      if (tail.length > 0) {
        const delta = OpenAiCompatibleProvider.parseChatDelta(tail)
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
