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

const GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta'
const DEFAULT_MAX_OUTPUT_TOKENS = 4096

export class GeminiProvider implements CloudProvider {
  readonly id = 'gemini'
  readonly label = 'Google Gemini'
  readonly baseUrl = GEMINI_BASE_URL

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
          'x-goog-api-key': apiKey,
          Accept: 'application/json'
        }
      }
    }
  }

  static parseModels(payload: unknown): CloudModel[] {
    if (!isRecord(payload) || !Array.isArray(payload.models)) return []
    const models: CloudModel[] = []
    for (const item of payload.models) {
      if (!isRecord(item)) continue
      const rawName = textOrNull(item.name)
      if (!rawName) continue
      const id = rawName.startsWith('models/') ? rawName.slice('models/'.length) : rawName
      const methods = Array.isArray(item.supportedGenerationMethods)
        ? item.supportedGenerationMethods.filter((value): value is string => typeof value === 'string')
        : []
      if (methods.length > 0 && !methods.includes('generateContent')) continue
      const label = textOrNull(item.displayName) ?? id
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
    if (!Array.isArray(payload.candidates)) return null
    const candidate = payload.candidates[0]
    if (!isRecord(candidate)) return null
    const content = isRecord(candidate.content) ? candidate.content : null
    if (!content || !Array.isArray(content.parts)) return null
    const part = content.parts[0]
    if (!isRecord(part) || typeof part.text !== 'string') return null
    return part.text
  }

  static chatRequest(
    baseUrl: string,
    model: string,
    messages: ProviderMessage[],
    temperature: number,
    apiKey: string
  ): { url: string; init: RequestInit } {
    const system = providerMessageToText(messages, 'system')
    const contents = messages
      .filter((message) => message.role === 'user' || message.role === 'assistant')
      .map((message) => ({
        role: message.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: message.content }]
      }))

    const body: Record<string, unknown> = {
      contents,
      generationConfig: { temperature, maxOutputTokens: DEFAULT_MAX_OUTPUT_TOKENS }
    }
    if (system.length > 0) body.systemInstruction = { parts: [{ text: system }] }

    return {
      url: `${baseUrl.replace(/\/+$/, '')}/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`,
      init: {
        method: 'POST',
        headers: {
          'x-goog-api-key': apiKey,
          Accept: 'text/event-stream',
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(body)
      }
    }
  }

  async listModels(signal?: AbortSignal): Promise<CloudModel[]> {
    const request = GeminiProvider.listRequest(this.baseUrl, this.apiKey)
    let response: Response
    try {
      response = await this.fetchImpl(request.url, signal ? { ...request.init, signal } : request.init)
    } catch {
      throw new Error('Could not reach the provider. Check your internet connection and try again.')
    }
    const text = await response.text()
    const payload = parseJsonSafe(text)
    if (!response.ok) throw new Error(GeminiProvider.parseError(payload, response.status))
    return GeminiProvider.parseModels(payload)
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
    onDelta: (content: string) => void
  ): Promise<void> {
    const built = GeminiProvider.chatRequest(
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
      throw new Error(GeminiProvider.parseError(parseJsonSafe(text), response.status))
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
          const delta = GeminiProvider.parseChatDelta(line)
          if (delta) onDelta(delta)
          newlineIndex = buffer.indexOf('\n')
        }
      }
      buffer += decoder.decode()
      const tail = buffer.trim()
      if (tail.length > 0) {
        const delta = GeminiProvider.parseChatDelta(tail)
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
