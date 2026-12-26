import { afterEach, describe, expect, it, vi } from 'vitest'
import { OllamaProvider } from './ollama'
import type { ProviderMessage, ProviderTool } from './provider'

const tools: ProviderTool[] = [
  { name: 'read_file', description: 'Read a file', parameters: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] } }
]

function ndjsonResponse(lines: string[]): Response {
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const encoder = new TextEncoder()
      for (const line of lines) controller.enqueue(encoder.encode(line + '\n'))
      controller.close()
    }
  })
  return new Response(stream, { status: 200, headers: { 'Content-Type': 'application/x-ndjson' } })
}

describe('Ollama tool calling', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('sends tools in the request body', async () => {
    let capturedBody: Record<string, unknown> | null = null
    vi.stubGlobal('fetch', vi.fn(async (_input: unknown, init?: RequestInit) => {
      capturedBody = JSON.parse(String(init?.body)) as Record<string, unknown>
      return ndjsonResponse(['{"message":{"content":"hi"},"done":true}'])
    }))
    const provider = new OllamaProvider('http://127.0.0.1:11434')
    await provider.streamChat(
      { model: 'llama3', messages: [{ role: 'user', content: 'hi' }], temperature: 0.2, tools },
      new AbortController().signal,
      () => undefined
    )
    expect(capturedBody!.tools).toBeDefined()
  })

  it('parses message.tool_calls', async () => {
    vi.stubGlobal('fetch', vi.fn(async () =>
      ndjsonResponse([
        '{"message":{"content":"","tool_calls":[{"function":{"name":"read_file","arguments":{"path":"a.txt"}}}]},"done":false}',
        '{"message":{"content":"done"},"done":true}'
      ])
    ))
    const provider = new OllamaProvider('http://127.0.0.1:11434')
    const calls: { id: string; name: string; arguments: unknown }[] = []
    await provider.streamChat(
      { model: 'llama3', messages: [{ role: 'user', content: 'read' }], temperature: 0.2, tools },
      new AbortController().signal,
      () => undefined,
      (call) => calls.push(call)
    )
    expect(calls).toHaveLength(1)
    expect(calls[0]!.name).toBe('read_file')
    expect(calls[0]!.arguments).toEqual({ path: 'a.txt' })
  })

  it('carries a role tool message on follow-up', async () => {
    let capturedBody: Record<string, unknown> | null = null
    vi.stubGlobal('fetch', vi.fn(async (_input: unknown, init?: RequestInit) => {
      capturedBody = JSON.parse(String(init?.body)) as Record<string, unknown>
      return ndjsonResponse(['{"message":{"content":"ok"},"done":true}'])
    }))
    const provider = new OllamaProvider('http://127.0.0.1:11434')
    const messages: ProviderMessage[] = [
      { role: 'user', content: 'read' },
      { role: 'assistant', content: '', tool_calls: [{ id: 'call_1', name: 'read_file', arguments: { path: 'a.txt' } }] },
      { role: 'tool', content: 'file contents', tool_call_id: 'call_1', name: 'read_file' }
    ]
    await provider.streamChat(
      { model: 'llama3', messages, temperature: 0.2 },
      new AbortController().signal,
      () => undefined
    )
    const sent = capturedBody!.messages as Record<string, unknown>[]
    const toolMsg = sent.find((m) => m.role === 'tool')
    expect(toolMsg).toBeDefined()
  })

  it('retries once without tools on no-tool-support error and returns fallback reply', async () => {
    let callCount = 0
    vi.stubGlobal('fetch', vi.fn(async (_input: unknown, init?: RequestInit) => {
      callCount += 1
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>
      if (callCount === 1) {
        expect(body.tools).toBeDefined()
        return new Response(JSON.stringify({ error: 'model does not support tools' }), { status: 400, headers: { 'Content-Type': 'application/json' } })
      }
      expect(body.tools).toBeUndefined()
      return ndjsonResponse(['{"message":{"content":"fallback"},"done":true}'])
    }))
    const provider = new OllamaProvider('http://127.0.0.1:11434')
    const deltas: string[] = []
    await provider.streamChat(
      { model: 'llama3', messages: [{ role: 'user', content: 'hi' }], temperature: 0.2, tools },
      new AbortController().signal,
      (content) => deltas.push(content)
    )
    expect(callCount).toBe(2)
    expect(deltas.join('')).toBe('fallback')
  })

  it('produces a body without a tools field for a normal chat request', async () => {
    let capturedBody: Record<string, unknown> | null = null
    vi.stubGlobal('fetch', vi.fn(async (_input: unknown, init?: RequestInit) => {
      capturedBody = JSON.parse(String(init?.body)) as Record<string, unknown>
      return ndjsonResponse(['{"message":{"content":"hi"},"done":true}'])
    }))
    const provider = new OllamaProvider('http://127.0.0.1:11434')
    await provider.streamChat(
      { model: 'llama3', messages: [{ role: 'user', content: 'hi' }], temperature: 0.2 },
      new AbortController().signal,
      () => undefined
    )
    expect(capturedBody!.tools).toBeUndefined()
  })
})
