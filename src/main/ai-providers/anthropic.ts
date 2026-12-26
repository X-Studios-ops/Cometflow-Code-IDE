import type { ProviderChatRequest, ProviderMessage, ProviderTool } from './provider'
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

  static isToolNotSupportedError(message: string): boolean {
    return /tool/i.test(message) && /not support|unsupported/i.test(message)
  }

  static chatRequest(
    baseUrl: string,
    model: string,
    messages: ProviderMessage[],
    temperature: number,
    apiKey: string,
    tools?: ProviderTool[]
  ): { url: string; init: RequestInit } {
    const system = providerMessageToText(messages, 'system')
    const chatMessages: Record<string, unknown>[] = []
    for (const message of messages) {
      if (message.role === 'system') continue
      if (message.role === 'assistant') {
        const blocks: Record<string, unknown>[] = []
        if (message.content) blocks.push({ type: 'text', text: message.content })
        if (Array.isArray(message.tool_calls)) {
          for (const call of message.tool_calls) {
            blocks.push({ type: 'tool_use', id: call.id, name: call.name, input: call.arguments ?? {} })
          }
        }
        chatMessages.push({ role: 'assistant', content: blocks.length > 0 ? blocks : message.content })
      } else if (message.role === 'tool') {
        chatMessages.push({
          role: 'user',
          content: [{ type: 'tool_result', tool_use_id: message.tool_call_id, content: message.content }]
        })
      } else {
        chatMessages.push({ role: message.role, content: message.content })
      }
    }

    const body: Record<string, unknown> = {
      model,
      max_tokens: DEFAULT_MAX_TOKENS,
      messages: chatMessages,
      temperature,
      stream: true
    }
    if (system.length > 0) body.system = system
    if (tools && tools.length > 0) {
      body.tools = tools.map((tool) => ({
        name: tool.name,
        description: tool.description,
        input_schema: tool.parameters
      }))
    }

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
    onToolCall?: (toolCall: { id: string; name: string; arguments: unknown }) => void
  ): Promise<void> {
    const attempt = async (tools: ProviderTool[] | undefined): Promise<void> => {
      const built = AnthropicProvider.chatRequest(
        this.baseUrl,
        request.model,
        request.messages,
        request.temperature,
        this.apiKey,
        tools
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
      // Track in-progress tool_use blocks by index.
      const toolBlocks = new Map<number, { id: string; name: string; json: string }>()
      try {
        while (true) {
          const { done, value } = await reader.read()
          if (done) break
          buffer += decoder.decode(value, { stream: true })
          let newlineIndex = buffer.indexOf('\n')
          while (newlineIndex !== -1) {
            const line = buffer.slice(0, newlineIndex).replace(/\r$/, '')
            buffer = buffer.slice(newlineIndex + 1)
            const trimmed = line.trim()
            if (trimmed.startsWith('data:')) {
              const data = trimmed.slice(5).trim()
              const payload = parseJsonSafe(data)
              if (isRecord(payload)) {
                if (payload.type === 'content_block_start') {
                  const index = typeof payload.index === 'number' ? payload.index : 0
                  const cb = isRecord(payload.content_block) ? payload.content_block : null
                  if (cb && cb.type === 'tool_use') {
                    toolBlocks.set(index, {
                      id: typeof cb.id === 'string' ? cb.id : '',
                      name: typeof cb.name === 'string' ? cb.name : '',
                      json: ''
                    })
                  }
                } else if (payload.type === 'content_block_delta') {
                  const index = typeof payload.index === 'number' ? payload.index : 0
                  const delta = isRecord(payload.delta) ? payload.delta : null
                  if (delta) {
                    if (delta.type === 'text_delta' && typeof delta.text === 'string') {
                      onDelta(delta.text)
                    } else if (delta.type === 'input_json_delta' && typeof delta.partial_json === 'string') {
                      const block = toolBlocks.get(index)
                      if (block) block.json += delta.partial_json
                    }
                  }
                } else if (payload.type === 'content_block_stop') {
                  const index = typeof payload.index === 'number' ? payload.index : 0
                  const block = toolBlocks.get(index)
                  if (block && onToolCall) {
                    let args: unknown = {}
                    try {
                      if (block.json.trim().length > 0) args = JSON.parse(block.json)
                    } catch {
                      args = block.json
                    }
                    onToolCall({ id: block.id, name: block.name, arguments: args })
                  }
                  toolBlocks.delete(index)
                }
              }
            }
            newlineIndex = buffer.indexOf('\n')
          }
        }
        buffer += decoder.decode()
        const tail = buffer.trim()
        if (tail.length > 0) {
          // best effort parse tail as one event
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

    const useTools = Array.isArray(request.tools) && request.tools.length > 0
    try {
      await attempt(useTools ? request.tools : undefined)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      if (useTools && AnthropicProvider.isToolNotSupportedError(message)) {
        console.warn(`[${this.id}] model does not support tools; retrying without tools.`)
        await attempt(undefined)
        return
      }
      throw error
    }
  }
}
