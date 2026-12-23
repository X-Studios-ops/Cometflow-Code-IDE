import { randomUUID } from 'node:crypto'
import {
  API_ALLOWED_HOSTS,
  API_MAX_RESPONSE_BYTES,
  API_MAX_SOCKET_MESSAGE_BYTES,
  API_MAX_SOCKETS,
  API_REQUEST_TIMEOUT_MS,
  API_SOCKET_CONNECT_TIMEOUT_MS,
  normalizeAllowedHosts,
  validateApiRequest,
  validateApiSocketMessage,
  validateApiSocketUrl,
  validateApiUrl,
  type ApiHttpResponse,
  type ApiWsEvent
} from '@shared/api-client'

/** Minimal socket shape shared by Node's global WebSocket and test doubles. */
export interface ApiSocketLike {
  onopen: (() => void) | null
  onmessage: ((event: { data: unknown }) => void) | null
  onerror: ((event: unknown) => void) | null
  onclose: ((event: { code: number; reason: string }) => void) | null
  send(data: string): void
  close(code?: number, reason?: string): void
}

export interface ApiClientServiceOptions {
  /** Replaces the built-in allowlist. Wildcards and invalid host names are dropped. */
  allowedHosts?: readonly string[]
  fetchImpl?: typeof fetch
  webSocketImpl?: (url: string) => ApiSocketLike
  timeoutMs?: number
  connectTimeoutMs?: number
  maxResponseBytes?: number
  maxSockets?: number
  now?: () => number
}

interface SocketEntry {
  socket: ApiSocketLike
  emit: (event: ApiWsEvent) => void
  timer: ReturnType<typeof setTimeout> | null
  closed: boolean
}

async function readResponseBody(response: Response, maxBytes: number): Promise<string> {
  const tooLarge = (): Error => new Error(`The response is larger than the ${maxBytes} byte limit.`)
  const declared = Number(response.headers.get('content-length'))
  if (Number.isFinite(declared) && declared > maxBytes) {
    try {
      await response.body?.cancel()
    } catch {
      // The stream is already closed.
    }
    throw tooLarge()
  }

  if (response.body && typeof response.body.getReader === 'function') {
    const reader = response.body.getReader()
    const chunks: Uint8Array[] = []
    let total = 0
    try {
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        if (!value) continue
        total += value.byteLength
        if (total > maxBytes) {
          try {
            await reader.cancel()
          } catch {
            // The stream is already closed.
          }
          throw tooLarge()
        }
        chunks.push(value)
      }
    } finally {
      try {
        reader.releaseLock()
      } catch {
        // The lock is already released.
      }
    }
    const combined = new Uint8Array(total)
    let offset = 0
    for (const chunk of chunks) {
      combined.set(chunk, offset)
      offset += chunk.byteLength
    }
    return new TextDecoder().decode(combined)
  }

  const buffer = new Uint8Array(await response.arrayBuffer())
  if (buffer.byteLength > maxBytes) throw tooLarge()
  return new TextDecoder().decode(buffer)
}

function collectHeaders(headers: Headers): Record<string, string> {
  const result: Record<string, string> = {}
  let count = 0
  headers.forEach((value, key) => {
    if (count >= 100) return
    count += 1
    result[key] = value.length > 4096 ? `${value.slice(0, 4096)}...` : value
  })
  return result
}

/**
 * Network boundary for the API tester and WebSocket panel. The production
 * renderer has CSP connect-src 'none'; every request and socket goes through
 * this service, which enforces the host allowlist, size caps, timeouts, and
 * header rules before any network call.
 */
export class ApiClientService {
  private readonly allowedHosts: string[]
  private readonly fetchImpl: typeof fetch
  private readonly webSocketImpl: (url: string) => ApiSocketLike
  private readonly timeoutMs: number
  private readonly connectTimeoutMs: number
  private readonly maxResponseBytes: number
  private readonly maxSockets: number
  private readonly now: () => number
  private readonly sockets = new Map<string, SocketEntry>()

  constructor(options: ApiClientServiceOptions = {}) {
    this.allowedHosts = normalizeAllowedHosts(options.allowedHosts ?? API_ALLOWED_HOSTS)
    this.fetchImpl = options.fetchImpl ?? fetch
    this.webSocketImpl = options.webSocketImpl ?? ((url) => new WebSocket(url) as unknown as ApiSocketLike)
    this.timeoutMs = options.timeoutMs ?? API_REQUEST_TIMEOUT_MS
    this.connectTimeoutMs = options.connectTimeoutMs ?? API_SOCKET_CONNECT_TIMEOUT_MS
    this.maxResponseBytes = options.maxResponseBytes ?? API_MAX_RESPONSE_BYTES
    this.maxSockets = options.maxSockets ?? API_MAX_SOCKETS
    this.now = options.now ?? (() => Date.now())
  }

  async http(raw: unknown): Promise<ApiHttpResponse> {
    const request = validateApiRequest(raw)
    const url = validateApiUrl(request.url, this.allowedHosts, 'http')

    const start = this.now()
    const controller = new AbortController()
    let timedOut = false
    const timer = setTimeout(() => {
      timedOut = true
      controller.abort()
    }, this.timeoutMs)
    ;(timer as { unref?: () => void }).unref?.()

    try {
      const response = await this.fetchImpl(url.toString(), {
        method: request.method,
        headers: request.headers,
        body: request.body,
        redirect: 'manual',
        signal: controller.signal
      })
      const body = await readResponseBody(response, this.maxResponseBytes)
      return {
        status: response.status,
        statusText: response.statusText,
        body,
        headers: collectHeaders(response.headers),
        timeMs: Math.max(0, Math.round(this.now() - start))
      }
    } catch (error) {
      if (timedOut || (error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError'))) {
        throw new Error(`The request timed out after ${this.timeoutMs} ms.`, { cause: error })
      }
      if (error instanceof Error) throw error
      throw new Error('The request failed.', { cause: error })
    } finally {
      clearTimeout(timer)
    }
  }

  connectSocket(rawUrl: unknown, emit: (event: ApiWsEvent) => void): { socketId: string } {
    const url = validateApiSocketUrl(rawUrl, this.allowedHosts)
    if (this.sockets.size >= this.maxSockets) {
      throw new Error('Too many open WebSocket connections. Close one first.')
    }

    const socketId = randomUUID()
    const socket = this.webSocketImpl(url.toString())
    const entry: SocketEntry = { socket, emit, timer: null, closed: false }
    this.sockets.set(socketId, entry)

    entry.timer = setTimeout(() => {
      if (entry.closed) return
      entry.closed = true
      this.sockets.delete(socketId)
      try {
        socket.close()
      } catch {
        // The socket is already closed.
      }
      entry.emit({ socketId, type: 'error', message: `The WebSocket connection timed out after ${this.connectTimeoutMs} ms.` })
      entry.emit({ socketId, type: 'close', code: 1006, reason: 'timeout' })
    }, this.connectTimeoutMs)
    ;(entry.timer as { unref?: () => void }).unref?.()

    socket.onopen = () => {
      if (entry.closed) return
      this.clearTimer(entry)
      entry.emit({ socketId, type: 'open' })
    }
    socket.onmessage = (event) => {
      if (entry.closed) return
      const data = typeof event.data === 'string' ? event.data : String(event.data)
      if (new TextEncoder().encode(data).byteLength > API_MAX_SOCKET_MESSAGE_BYTES) {
        entry.emit({
          socketId,
          type: 'error',
          message: `The WebSocket message is larger than the ${API_MAX_SOCKET_MESSAGE_BYTES} byte limit.`
        })
        return
      }
      entry.emit({ socketId, type: 'message', data })
    }
    socket.onerror = () => {
      if (entry.closed) return
      entry.emit({ socketId, type: 'error', message: 'The WebSocket connection failed.' })
    }
    socket.onclose = (event) => {
      this.clearTimer(entry)
      this.sockets.delete(socketId)
      if (entry.closed) return
      entry.closed = true
      entry.emit({
        socketId,
        type: 'close',
        code: typeof event?.code === 'number' ? event.code : 1006,
        reason: typeof event?.reason === 'string' ? event.reason : ''
      })
    }

    return { socketId }
  }

  sendSocket(socketId: string, rawData: unknown): void {
    const entry = this.sockets.get(socketId)
    if (!entry || entry.closed) throw new Error('The WebSocket is not connected.')
    const data = validateApiSocketMessage(rawData)
    try {
      entry.socket.send(data)
    } catch {
      throw new Error('The WebSocket message could not be sent.')
    }
  }

  closeSocket(socketId: string): void {
    const entry = this.sockets.get(socketId)
    if (!entry) return
    this.clearTimer(entry)
    this.sockets.delete(socketId)
    try {
      entry.socket.close()
    } catch {
      // The socket is already closed.
    }
  }

  dispose(): void {
    for (const entry of this.sockets.values()) {
      this.clearTimer(entry)
      entry.closed = true
      try {
        entry.socket.close()
      } catch {
        // The socket is already closed.
      }
    }
    this.sockets.clear()
  }

  private clearTimer(entry: SocketEntry): void {
    if (!entry.timer) return
    clearTimeout(entry.timer)
    entry.timer = null
  }
}
