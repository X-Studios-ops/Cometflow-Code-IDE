import { describe, expect, it, vi } from 'vitest'
import { API_MAX_REQUEST_BODY_BYTES, type ApiWsEvent } from '@shared/api-client'
import { ApiClientService, type ApiSocketLike } from './api-client-service'

function jsonResponse(body: unknown, init: ResponseInit = {}): Response {
  return new Response(typeof body === 'string' ? body : JSON.stringify(body), {
    status: 200,
    statusText: 'OK',
    headers: { 'content-type': 'application/json' },
    ...init
  })
}

class FakeSocket implements ApiSocketLike {
  onopen: (() => void) | null = null
  onmessage: ((event: { data: unknown }) => void) | null = null
  onerror: ((event: unknown) => void) | null = null
  onclose: ((event: { code: number; reason: string }) => void) | null = null
  sent: string[] = []
  closed = false

  send(data: string): void {
    this.sent.push(data)
  }

  close(): void {
    this.closed = true
  }
}

describe('ApiClientService HTTP', () => {
  it('sends a request to an allowlisted host and returns the response', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ ok: true }))
    const service = new ApiClientService({
      allowedHosts: ['api.example.com'],
      fetchImpl: fetchImpl as unknown as typeof fetch,
      now: () => 100
    })
    const result = await service.http({
      method: 'GET',
      url: 'https://api.example.com/items?page=1',
      headers: { Accept: 'application/json' }
    })
    expect(result.status).toBe(200)
    expect(JSON.parse(result.body)).toEqual({ ok: true })
    expect(result.headers['content-type']).toContain('application/json')
    expect(result.timeMs).toBe(0)
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://api.example.com/items?page=1')
    expect(init.method).toBe('GET')
    expect(init.redirect).toBe('manual')
    expect(init.headers).toEqual({ Accept: 'application/json' })
  })

  it('rejects a host that is not on the allowlist before calling fetch', async () => {
    const fetchImpl = vi.fn()
    const service = new ApiClientService({
      allowedHosts: ['api.example.com'],
      fetchImpl: fetchImpl as unknown as typeof fetch
    })
    await expect(service.http({ method: 'GET', url: 'https://evil.example/steal' })).rejects.toThrow(
      /not in the API allowlist/
    )
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('rejects an oversized request body', async () => {
    const fetchImpl = vi.fn()
    const service = new ApiClientService({
      allowedHosts: ['api.example.com'],
      fetchImpl: fetchImpl as unknown as typeof fetch
    })
    await expect(
      service.http({
        method: 'POST',
        url: 'https://api.example.com/items',
        body: 'x'.repeat(API_MAX_REQUEST_BODY_BYTES + 1)
      })
    ).rejects.toThrow(/larger than/)
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('rejects an oversized streamed response body', async () => {
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('a'.repeat(40)))
        controller.enqueue(new TextEncoder().encode('b'.repeat(40)))
        controller.close()
      }
    })
    const fetchImpl = vi.fn(async () => new Response(stream, { status: 200 }))
    const service = new ApiClientService({
      allowedHosts: ['api.example.com'],
      fetchImpl: fetchImpl as unknown as typeof fetch,
      maxResponseBytes: 64
    })
    await expect(service.http({ method: 'GET', url: 'https://api.example.com/items' })).rejects.toThrow(
      /larger than the 64 byte limit/
    )
  })

  it('rejects a response whose declared length is over the limit', async () => {
    const fetchImpl = vi.fn(async () => new Response('ok', { status: 200, headers: { 'content-length': '1000' } }))
    const service = new ApiClientService({
      allowedHosts: ['api.example.com'],
      fetchImpl: fetchImpl as unknown as typeof fetch,
      maxResponseBytes: 64
    })
    await expect(service.http({ method: 'GET', url: 'https://api.example.com/items' })).rejects.toThrow(
      /larger than the 64 byte limit/
    )
  })

  it('aborts the request and reports a timeout', async () => {
    let aborted = false
    const fetchImpl = vi.fn(
      (_url: string, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            aborted = true
            const error = new Error('aborted')
            error.name = 'AbortError'
            reject(error)
          })
        })
    )
    const service = new ApiClientService({
      allowedHosts: ['api.example.com'],
      fetchImpl: fetchImpl as unknown as typeof fetch,
      timeoutMs: 20
    })
    await expect(service.http({ method: 'GET', url: 'https://api.example.com/slow' })).rejects.toThrow(
      /timed out after 20 ms/
    )
    expect(aborted).toBe(true)
  })
})

describe('ApiClientService WebSocket', () => {
  it('rejects a WebSocket attempt outside the allowlist or scheme policy', () => {
    const webSocketImpl = vi.fn(() => new FakeSocket())
    const service = new ApiClientService({
      allowedHosts: ['ws.postman-echo.com', 'localhost'],
      webSocketImpl
    })
    const events: ApiWsEvent[] = []
    expect(() => service.connectSocket('wss://evil.example/socket', (event) => events.push(event))).toThrow(
      /not in the API allowlist/
    )
    expect(() => service.connectSocket('ws://ws.postman-echo.com/socket', (event) => events.push(event))).toThrow(
      /Only wss URLs are allowed/
    )
    expect(() => service.connectSocket('https://ws.postman-echo.com/socket', (event) => events.push(event))).toThrow(
      /Only wss URLs are allowed/
    )
    expect(webSocketImpl).not.toHaveBeenCalled()
    expect(events).toEqual([])
  })

  it('connects to an allowlisted host and relays events and messages', () => {
    const socket = new FakeSocket()
    const webSocketImpl = vi.fn(() => socket)
    const service = new ApiClientService({ allowedHosts: ['ws.postman-echo.com'], webSocketImpl })
    const events: ApiWsEvent[] = []
    const { socketId } = service.connectSocket('wss://ws.postman-echo.com/raw', (event) => events.push(event))
    expect(webSocketImpl).toHaveBeenCalledWith('wss://ws.postman-echo.com/raw')

    socket.onopen?.()
    socket.onmessage?.({ data: 'hello' })
    service.sendSocket(socketId, 'ping')
    expect(socket.sent).toEqual(['ping'])
    expect(events).toEqual([
      { socketId, type: 'open' },
      { socketId, type: 'message', data: 'hello' }
    ])

    expect(() => service.sendSocket(socketId, 'x'.repeat(1_000_001))).toThrow(/larger than/)

    service.closeSocket(socketId)
    expect(socket.closed).toBe(true)
    socket.onclose?.({ code: 1000, reason: 'done' })
    expect(events.at(-1)).toEqual({ socketId, type: 'close', code: 1000, reason: 'done' })
    expect(() => service.sendSocket(socketId, 'after close')).toThrow(/not connected/)
  })

  it('reports a connect timeout and closes the socket', async () => {
    const socket = new FakeSocket()
    const service = new ApiClientService({
      allowedHosts: ['ws.postman-echo.com'],
      webSocketImpl: () => socket,
      connectTimeoutMs: 30
    })
    const events: ApiWsEvent[] = []
    const { socketId } = service.connectSocket('wss://ws.postman-echo.com/raw', (event) => events.push(event))
    await new Promise((resolve) => setTimeout(resolve, 80))
    expect(socket.closed).toBe(true)
    expect(events[0]).toEqual({
      socketId,
      type: 'error',
      message: 'The WebSocket connection timed out after 30 ms.'
    })
    expect(events[1]).toEqual({ socketId, type: 'close', code: 1006, reason: 'timeout' })
  })

  it('closes open sockets on dispose', () => {
    const sockets: FakeSocket[] = []
    const service = new ApiClientService({
      allowedHosts: ['ws.postman-echo.com'],
      webSocketImpl: () => {
        const socket = new FakeSocket()
        sockets.push(socket)
        return socket
      }
    })
    service.connectSocket('wss://ws.postman-echo.com/one', () => undefined)
    service.connectSocket('wss://ws.postman-echo.com/two', () => undefined)
    service.dispose()
    expect(sockets.map((socket) => socket.closed)).toEqual([true, true])
  })
})
