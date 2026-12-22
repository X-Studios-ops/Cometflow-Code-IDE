import { spawn } from 'node:child_process'
import type { LocalModel } from '@shared/contracts'

const TAGS_TIMEOUT_MS = 5_000
const DELETE_TIMEOUT_MS = 10_000
const CLI_TIMEOUT_MS = 5_000

function endpoint(baseUrl: string, path: string): string {
  return `${baseUrl.replace(/\/+$/, '')}${path}`
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function textOrNull(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value : null
}

function parseTags(payload: unknown): LocalModel[] {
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

export interface PullProgress {
  status: string
  completed: number | null
  total: number | null
  percent: number | null
}

export type PullListener = (progress: PullProgress) => void

/**
 * Talks to a local Ollama server for model management: listing, pulling with
 * streamed progress, and deleting. Separate from the chat provider so the
 * model manager can be tested on its own.
 */
export class OllamaClient {
  constructor(readonly baseUrl: string) {}

  async listModels(signal?: AbortSignal): Promise<LocalModel[]> {
    let response: Response
    try {
      response = await fetch(endpoint(this.baseUrl, '/api/tags'), {
        headers: { Accept: 'application/json' },
        signal: signal ?? AbortSignal.timeout(TAGS_TIMEOUT_MS)
      })
    } catch (error) {
      throw new Error(`Ollama did not answer at ${this.baseUrl}.`, { cause: error })
    }

    let payload: unknown
    try {
      payload = await response.json()
    } catch {
      throw new Error(`Ollama returned a response that could not be read (HTTP ${response.status}).`)
    }

    if (!response.ok) {
      const detail = isRecord(payload) && typeof payload.error === 'string' ? payload.error : null
      throw new Error(detail ? `Ollama answered with HTTP ${response.status}: ${detail}` : `Ollama answered with HTTP ${response.status}.`)
    }

    try {
      return parseTags(payload)
    } catch {
      throw new Error('Ollama returned a model list that could not be read.')
    }
  }

  async pull(model: string, onProgress: PullListener, signal?: AbortSignal): Promise<void> {
    let response: Response
    try {
      response = await fetch(endpoint(this.baseUrl, '/api/pull'), {
        method: 'POST',
        headers: { Accept: 'application/x-ndjson', 'Content-Type': 'application/json' },
        body: JSON.stringify({ model, stream: true }),
        signal
      })
    } catch (error) {
      if (signal?.aborted) throw error
      throw new Error(`Ollama did not answer at ${this.baseUrl}.`, { cause: error })
    }

    if (!response.ok) {
      let detail: string | null = null
      try {
        const payload: unknown = await response.json()
        if (isRecord(payload) && typeof payload.error === 'string') detail = payload.error
      } catch {
        // Fall through to the status code.
      }
      throw new Error(detail ? `Ollama could not pull ${model}: ${detail}` : `Ollama answered with HTTP ${response.status}.`)
    }

    if (!response.body) {
      throw new Error('Ollama returned an empty pull response.')
    }

    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    let finished = false

    const handleLine = (line: string): boolean => {
      let parsed: unknown
      try {
        parsed = JSON.parse(line)
      } catch {
        throw new Error('Ollama sent a pull response that could not be read.')
      }
      if (!isRecord(parsed)) throw new Error('Ollama sent a pull response that could not be read.')

      if (typeof parsed.error === 'string' && parsed.error.trim().length > 0) {
        throw new Error(`Ollama could not pull ${model}: ${parsed.error.trim()}`)
      }

      const status = typeof parsed.status === 'string' ? parsed.status : 'pulling'
      const completed = typeof parsed.completed === 'number' && Number.isFinite(parsed.completed) ? parsed.completed : null
      const total = typeof parsed.total === 'number' && Number.isFinite(parsed.total) ? parsed.total : null
      const percent = completed !== null && total !== null && total > 0 ? Math.min(100, Math.round((completed / total) * 100)) : null
      onProgress({ status, completed, total, percent })

      return status === 'success'
    }

    try {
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
        if (tail.length > 0 && handleLine(tail)) finished = true
      }
      if (!finished) {
        throw new Error(`Ollama closed the pull stream for ${model} before the pull finished.`)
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

  async delete(model: string, signal?: AbortSignal): Promise<void> {
    let response: Response
    try {
      response = await fetch(endpoint(this.baseUrl, '/api/delete'), {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model }),
        signal: signal ?? AbortSignal.timeout(DELETE_TIMEOUT_MS)
      })
    } catch (error) {
      throw new Error(`Ollama did not answer at ${this.baseUrl}.`, { cause: error })
    }

    if (!response.ok) {
      let detail: string | null = null
      try {
        const payload: unknown = await response.json()
        if (isRecord(payload) && typeof payload.error === 'string') detail = payload.error
      } catch {
        // Fall through to status code.
      }
      throw new Error(detail ? `Ollama could not delete ${model}: ${detail}` : `Ollama answered with HTTP ${response.status}.`)
    }
  }

  async show(model: string, signal?: AbortSignal): Promise<unknown> {
    let response: Response
    try {
      response = await fetch(endpoint(this.baseUrl, '/api/show'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model }),
        signal: signal ?? AbortSignal.timeout(TAGS_TIMEOUT_MS)
      })
    } catch (error) {
      throw new Error(`Ollama did not answer at ${this.baseUrl}.`, { cause: error })
    }
    if (!response.ok) throw new Error(`Ollama answered with HTTP ${response.status}.`)
    return response.json()
  }

  async version(signal?: AbortSignal): Promise<string | null> {
    try {
      const response = await fetch(endpoint(this.baseUrl, '/api/version'), {
        headers: { Accept: 'application/json' },
        signal: signal ?? AbortSignal.timeout(1_500)
      })
      if (!response.ok) return null
      const payload: unknown = await response.json()
      return isRecord(payload) && typeof payload.version === 'string' ? payload.version : null
    } catch {
      return null
    }
  }
}

/** Checks whether the `ollama` command is available on PATH. It never hangs. */
export async function checkOllamaCli(
  spawnImpl: typeof spawn = spawn,
  timeoutMs = CLI_TIMEOUT_MS
): Promise<boolean> {
  return new Promise((resolve) => {
    let settled = false
    let timer: ReturnType<typeof setTimeout> | null = null
    const finish = (available: boolean): void => {
      if (settled) return
      settled = true
      if (timer) clearTimeout(timer)
      resolve(available)
    }

    let child: ReturnType<typeof spawn>
    try {
      child = spawnImpl('ollama', ['--version'], { stdio: 'ignore', windowsHide: true })
    } catch {
      finish(false)
      return
    }

    timer = setTimeout(() => {
      try {
        child.kill()
      } catch {
        // The process is already gone.
      }
      finish(false)
    }, timeoutMs)
    child.on('error', () => finish(false))
    child.on('close', (code) => finish(code === 0))
  })
}
