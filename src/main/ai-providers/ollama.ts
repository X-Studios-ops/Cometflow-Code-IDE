import type { LocalModel } from '@shared/contracts'
import type { AiProvider, ProviderChatRequest, ProviderProbe } from './provider'

const PROBE_TIMEOUT_MS = 3_000
const VERSION_TIMEOUT_MS = 1_500

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function endpoint(baseUrl: string, path: string): string {
  return `${baseUrl.replace(/\/+$/, '')}${path}`
}

function textOrNull(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value : null
}

function extractErrorDetail(payload: unknown): string | null {
  if (!isRecord(payload)) return null
  return typeof payload.error === 'string' ? payload.error : null
}

function parseModels(payload: unknown): LocalModel[] {
  if (!isRecord(payload) || !Array.isArray(payload.models)) {
    throw new Error('Ollama did not return a model list.')
  }

  const models: LocalModel[] = []

  for (const item of payload.models) {
    if (!isRecord(item)) continue

    const name = textOrNull(item.name) ?? textOrNull(item.model)
    if (!name) continue

    const details = isRecord(item.details) ? item.details : {}

    models.push({
      name,
      sizeBytes: typeof item.size === 'number' && Number.isFinite(item.size) ? item.size : 0,
      parameterSize: textOrNull(details.parameter_size),
      quantization: textOrNull(details.quantization_level),
      family: textOrNull(details.family),
      modifiedAt: textOrNull(item.modified_at)
    })
  }

  return models.sort((left, right) => left.name.localeCompare(right.name))
}

function describeOllamaError(detail: string | null, model: string, status?: number): string {
  const text = detail?.trim() ?? ''

  if (text && /not found|try pulling/i.test(text)) {
    return `Model "${model}" is not installed in Ollama. Pull it first with: ollama pull ${model}`
  }
  if (text) {
    return `Ollama could not complete the request: ${text.slice(0, 300)}`
  }
  if (status === 404) {
    return `Model "${model}" is not installed in Ollama. Pull it first with: ollama pull ${model}`
  }
  if (status) {
    return `Ollama answered with HTTP ${status}.`
  }
  return 'Ollama reported an unknown error.'
}

/**
 * Talks to a local Ollama server over its HTTP API.
 * Docs: https://docs.ollama.com/api
 */
export class OllamaProvider implements AiProvider {
  readonly id = 'ollama'
  readonly label = 'Ollama'

  constructor(readonly baseUrl: string) {}

  async probe(): Promise<ProviderProbe> {
    const unavailable = (error: string): ProviderProbe => ({
      online: false,
      version: null,
      models: [],
      error
    })

    let response: Response
    try {
      response = await fetch(endpoint(this.baseUrl, '/api/tags'), {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(PROBE_TIMEOUT_MS)
      })
    } catch {
      return unavailable(`Ollama did not answer at ${this.baseUrl}. Start Ollama, then check again.`)
    }

    let payload: unknown
    try {
      payload = await response.json()
    } catch {
      return unavailable(`Ollama returned a response that could not be read (HTTP ${response.status}).`)
    }

    if (!response.ok) {
      const detail = extractErrorDetail(payload)
      return unavailable(
        `Ollama answered with HTTP ${response.status}${detail ? `: ${detail.slice(0, 300)}` : '.'}`
      )
    }

    let models: LocalModel[]
    try {
      models = parseModels(payload)
    } catch {
      return unavailable('Ollama returned a model list that could not be read.')
    }

    return {
      online: true,
      version: await this.fetchVersion(),
      models,
      error: null
    }
  }

  static isToolNotSupportedError(message: string): boolean {
    return /tool/i.test(message) && /not support|unsupported/i.test(message)
  }

  async streamChat(
    request: ProviderChatRequest,
    signal: AbortSignal,
    onDelta: (content: string) => void,
    onToolCall?: (toolCall: { id: string; name: string; arguments: unknown }) => void
  ): Promise<void> {
    const buildBody = (tools: unknown) => ({
      model: request.model,
      messages: request.messages.map((m) => {
        const out: Record<string, unknown> = { role: m.role, content: m.content }
        if (m.role === 'assistant' && Array.isArray(m.tool_calls)) {
          out.tool_calls = m.tool_calls.map((c) => ({ function: { name: c.name, arguments: c.arguments } }))
        }
        return out
      }),
      stream: true,
      options: { temperature: request.temperature },
      ...(tools ? { tools } : {})
    })

    const toolsPayload =
      Array.isArray(request.tools) && request.tools.length > 0
        ? request.tools.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.parameters } }))
        : null

    const attempt = async (useTools: boolean): Promise<void> => {
      let response: Response
      try {
        response = await fetch(endpoint(this.baseUrl, '/api/chat'), {
          method: 'POST',
          headers: {
            Accept: 'application/x-ndjson',
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(buildBody(useTools ? toolsPayload : null)),
          signal
        })
      } catch (error) {
        if (signal.aborted) throw error
        throw new Error(`Ollama did not answer at ${this.baseUrl}. Start Ollama, then try again.`, {
          cause: error
        })
      }

      if (!response.ok) {
        let payload: unknown = null
        try {
          payload = await response.json()
        } catch {
          // The status code still gives us something useful to show.
        }
        throw new Error(describeOllamaError(extractErrorDetail(payload), request.model, response.status))
      }

      if (!response.body) {
        throw new Error('Ollama returned an empty response.')
      }

      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''

      const handleLine = (line: string): boolean => {
        let parsed: unknown
        try {
          parsed = JSON.parse(line)
        } catch {
          throw new Error('Ollama sent a response that could not be read.')
        }

        if (!isRecord(parsed)) {
          throw new Error('Ollama sent a response that could not be read.')
        }

        const errorText = extractErrorDetail(parsed)
        if (errorText) {
          throw new Error(describeOllamaError(errorText, request.model))
        }

        const message = isRecord(parsed.message) ? parsed.message : null
        const content = message && typeof message.content === 'string' ? message.content : ''
        if (content.length > 0) onDelta(content)

        const toolCalls = message && Array.isArray(message.tool_calls) ? message.tool_calls : []
        if (toolCalls.length > 0 && onToolCall) {
          toolCalls.forEach((tc, idx) => {
            if (!isRecord(tc)) return
            const fn = isRecord(tc.function) ? tc.function : null
            const name = fn && typeof fn.name === 'string' ? fn.name : ''
            const args = fn ? fn.arguments : {}
            onToolCall({ id: `ollama-${idx}-${Date.now()}`, name, arguments: args })
          })
        }

        return parsed.done === true
      }

      try {
        let finished = false

        while (!finished) {
          const { done, value } = await reader.read()
          if (done) break

          buffer += decoder.decode(value, { stream: true })

          let newlineIndex = buffer.indexOf('\n')
          while (newlineIndex !== -1) {
            const line = buffer.slice(0, newlineIndex).replace(/\r$/, '').trim()
            buffer = buffer.slice(newlineIndex + 1)

            if (line.length > 0 && handleLine(line)) {
              finished = true
              break
            }
            newlineIndex = buffer.indexOf('\n')
          }
        }

        if (!finished) {
          buffer += decoder.decode()
          const tail = buffer.trim()
          if (tail.length > 0) handleLine(tail)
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

    const useTools = toolsPayload !== null
    try {
      await attempt(useTools)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      if (useTools && OllamaProvider.isToolNotSupportedError(message)) {
        console.warn(`[${this.id}] model does not support tools; retrying without tools.`)
        await attempt(false)
        return
      }
      throw error
    }
  }

  private async fetchVersion(): Promise<string | null> {
    try {
      const response = await fetch(endpoint(this.baseUrl, '/api/version'), {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(VERSION_TIMEOUT_MS)
      })
      if (!response.ok) return null

      const payload: unknown = await response.json()
      return isRecord(payload) && typeof payload.version === 'string' ? payload.version : null
    } catch {
      // Version is optional. An older Ollama may not expose /api/version.
      return null
    }
  }
}
