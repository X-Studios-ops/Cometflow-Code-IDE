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

  async streamChat(
    request: ProviderChatRequest,
    signal: AbortSignal,
    onDelta: (content: string) => void,
    _onToolCall?: (toolCall: { id: string; name: string; arguments: unknown }) => void
  ): Promise<void> {
    let response: Response
    try {
      response = await fetch(endpoint(this.baseUrl, '/api/chat'), {
        method: 'POST',
        headers: {
          Accept: 'application/x-ndjson',
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          model: request.model,
          messages: request.messages,
          stream: true,
          options: { temperature: request.temperature }
        }),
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
