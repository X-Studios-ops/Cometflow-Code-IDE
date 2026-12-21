import { cleanAutocompleteSuggestion } from '@shared/autocomplete'

const REQUEST_TIMEOUT_MS = 30_000

function endpoint(baseUrl: string, path: string): string {
  return `${baseUrl.replace(/\/+$/, '')}${path}`
}

export async function requestOllamaCompletion(options: {
  baseUrl: string
  model: string
  prefix: string
  suffix: string
  maxChars: number
  temperature?: number
  signal?: AbortSignal
}): Promise<string> {
  const response = await fetch(endpoint(options.baseUrl, '/api/generate'), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json'
    },
    body: JSON.stringify({
      model: options.model,
      prompt: options.prefix,
      suffix: options.suffix,
      raw: true,
      stream: false,
      options: {
        num_predict: options.maxChars,
        temperature: options.temperature ?? 0.1
      }
    }),
    signal: options.signal ?? AbortSignal.timeout(REQUEST_TIMEOUT_MS)
  })

  if (!response.ok) {
    throw new Error(`Ollama answered with HTTP ${response.status}.`)
  }

  const payload: unknown = await response.json()
  if (typeof payload !== 'object' || payload === null) {
    throw new Error('Ollama returned a response that could not be read.')
  }
  const record = payload as Record<string, unknown>
  return typeof record.response === 'string' ? record.response : ''
}

export { cleanAutocompleteSuggestion }
