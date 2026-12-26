import type { ProviderChatRequest, ProviderMessage, ProviderProbe, ProviderTool } from './provider'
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
    apiKey: string,
    tools?: ProviderTool[],
    toolChoice?: 'auto' | 'none'
  ): { url: string; init: RequestInit } {
    const body: Record<string, unknown> = {
      model,
      messages: messages.map((message) => {
        const out: Record<string, unknown> = { role: message.role, content: message.content }
        if (message.role === 'assistant' && Array.isArray(message.tool_calls) && message.tool_calls.length > 0) {
          out.tool_calls = message.tool_calls.map((call) => ({
            id: call.id,
            type: 'function',
            function: { name: call.name, arguments: JSON.stringify(call.arguments ?? {}) }
          }))
          if (!message.content) out.content = null
        }
        if (message.role === 'tool') {
          out.tool_call_id = message.tool_call_id
          if (message.name) out.name = message.name
        }
        return out
      }),
      stream: true,
      temperature
    }
    if (tools && tools.length > 0) {
      body.tools = tools.map((tool) => ({
        type: 'function',
        function: { name: tool.name, description: tool.description, parameters: tool.parameters }
      }))
      body.tool_choice = toolChoice ?? 'auto'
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

  static isToolNotSupportedError(message: string): boolean {
    return /tool/i.test(message) && /not support|unsupported/i.test(message)
  }

  static parseToolCallDeltas(line: string): { index: number; id?: string; name?: string; arguments?: string }[] {
    const trimmed = line.trim()
    if (!trimmed.startsWith('data:')) return []
    const data = trimmed.slice(5).trim()
    if (data === '[DONE]') return []
    const payload = parseJsonSafe(data)
    if (!isRecord(payload) || !Array.isArray(payload.choices)) return []
    const choice = payload.choices[0]
    if (!isRecord(choice)) return []
    const delta = isRecord(choice.delta) ? choice.delta : null
    if (!delta || !Array.isArray(delta.tool_calls)) return []
    const result: { index: number; id?: string; name?: string; arguments?: string }[] = []
    for (const tc of delta.tool_calls) {
      if (!isRecord(tc)) continue
      const index = typeof tc.index === 'number' ? tc.index : 0
      const entry: { index: number; id?: string; name?: string; arguments?: string } = { index }
      if (typeof tc.id === 'string') entry.id = tc.id
      const fn = isRecord(tc.function) ? tc.function : null
      if (fn) {
        if (typeof fn.name === 'string') entry.name = fn.name
        if (typeof fn.arguments === 'string') entry.arguments = fn.arguments
      }
      result.push(entry)
    }
    return result
  }

  async streamChat(
    request: ProviderChatRequest,
    signal: AbortSignal,
    onDelta: (content: string) => void,
    onToolCall?: (toolCall: { id: string; name: string; arguments: unknown }) => void
  ): Promise<void> {
    const attempt = async (tools: ProviderTool[] | undefined): Promise<void> => {
      const built = OpenAiCompatibleProvider.chatRequest(
        this.baseUrl,
        request.model,
        request.messages,
        request.temperature,
        this.apiKey,
        tools,
        request.toolChoice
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
      const accumulated = new Map<number, { id: string; name: string; args: string }>()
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
            for (const tc of OpenAiCompatibleProvider.parseToolCallDeltas(line)) {
              const entry = accumulated.get(tc.index) ?? { id: '', name: '', args: '' }
              if (tc.id) entry.id = tc.id
              if (tc.name) entry.name = tc.name
              if (tc.arguments) entry.args += tc.arguments
              accumulated.set(tc.index, entry)
            }
            newlineIndex = buffer.indexOf('\n')
          }
        }
        buffer += decoder.decode()
        const tail = buffer.trim()
        if (tail.length > 0) {
          const delta = OpenAiCompatibleProvider.parseChatDelta(tail)
          if (delta) onDelta(delta)
          for (const tc of OpenAiCompatibleProvider.parseToolCallDeltas(tail)) {
            const entry = accumulated.get(tc.index) ?? { id: '', name: '', args: '' }
            if (tc.id) entry.id = tc.id
            if (tc.name) entry.name = tc.name
            if (tc.arguments) entry.args += tc.arguments
            accumulated.set(tc.index, entry)
          }
        }
      } finally {
        try {
          await reader.cancel()
        } catch {
          // The stream is already closed.
        }
        reader.releaseLock()
      }

      if (onToolCall && accumulated.size > 0) {
        for (const entry of accumulated.values()) {
          let args: unknown = {}
          try {
            if (entry.args.trim().length > 0) args = JSON.parse(entry.args)
          } catch {
            args = entry.args
          }
          onToolCall({ id: entry.id, name: entry.name, arguments: args })
        }
      }
    }

    const useTools = Array.isArray(request.tools) && request.tools.length > 0
    try {
      await attempt(useTools ? request.tools : undefined)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      if (useTools && OpenAiCompatibleProvider.isToolNotSupportedError(message)) {
        console.warn(`[${this.id}] model does not support tools; retrying without tools.`)
        await attempt(undefined)
        return
      }
      throw error
    }
  }
}
