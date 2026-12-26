import { describe, expect, it } from 'vitest'
import type { FetchImpl } from './cloud-provider'
import { GeminiProvider } from './gemini'
import type { ProviderMessage, ProviderTool } from './provider'

const tools: ProviderTool[] = [
  { name: 'read_file', description: 'Read a file', parameters: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] } }
]

function sseResponse(chunks: string[]): Response {
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const encoder = new TextEncoder()
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk))
      controller.close()
    }
  })
  return new Response(stream, { status: 200, headers: { 'Content-Type': 'text/event-stream' } })
}

describe('Gemini tool calling', () => {
  it('sends tools with functionDeclarations', async () => {
    let capturedBody: Record<string, unknown> | null = null
    const fetchImpl: FetchImpl = async (_input, init) => {
      capturedBody = JSON.parse(String(init?.body)) as Record<string, unknown>
      return sseResponse(['data: {"candidates":[{"content":{"parts":[{"text":"hi"}]}}]}\n\n'])
    }
    const provider = new GeminiProvider('key', fetchImpl)
    await provider.streamChat(
      { model: 'gemini-2.5-flash', messages: [{ role: 'user', content: 'hi' }], temperature: 0.2, tools },
      new AbortController().signal,
      () => undefined
    )
    const sentTools = capturedBody!.tools as Record<string, unknown>[]
    expect(Array.isArray(sentTools)).toBe(true)
    const decls = (sentTools[0]! as { functionDeclarations: unknown[] }).functionDeclarations
    expect(Array.isArray(decls)).toBe(true)
    expect((decls[0]! as { name: string }).name).toBe('read_file')
  })

  it('parses streamed function call parts', async () => {
    const fetchImpl: FetchImpl = async () =>
      sseResponse([
        'data: {"candidates":[{"content":{"parts":[{"functionCall":{"name":"read_file","args":{"path":"a.txt"}}}]}}]}\n\n'
      ])
    const provider = new GeminiProvider('key', fetchImpl)
    const calls: { id: string; name: string; arguments: unknown }[] = []
    await provider.streamChat(
      { model: 'gemini-2.5-flash', messages: [{ role: 'user', content: 'read' }], temperature: 0.2, tools },
      new AbortController().signal,
      () => undefined,
      (call) => calls.push(call)
    )
    expect(calls).toHaveLength(1)
    expect(calls[0]!.name).toBe('read_file')
    expect(calls[0]!.arguments).toEqual({ path: 'a.txt' })
  })

  it('carries a function response on follow-up', async () => {
    let capturedBody: Record<string, unknown> | null = null
    const fetchImpl: FetchImpl = async (_input, init) => {
      capturedBody = JSON.parse(String(init?.body)) as Record<string, unknown>
      return sseResponse(['data: {"candidates":[{"content":{"parts":[{"text":"ok"}]}}]}\n\n'])
    }
    const provider = new GeminiProvider('key', fetchImpl)
    const messages: ProviderMessage[] = [
      { role: 'user', content: 'read' },
      { role: 'assistant', content: '', tool_calls: [{ id: 'call_1', name: 'read_file', arguments: { path: 'a.txt' } }] },
      { role: 'tool', content: 'file contents', tool_call_id: 'call_1', name: 'read_file' }
    ]
    await provider.streamChat(
      { model: 'gemini-2.5-flash', messages, temperature: 0.2 },
      new AbortController().signal,
      () => undefined
    )
    const contents = capturedBody!.contents as Record<string, unknown>[]
    const fnMsg = contents.find((c) => c.role === 'function')
    expect(fnMsg).toBeDefined()
  })

  it('retries once without tools on no-tool-support error and returns fallback reply', async () => {
    let callCount = 0
    const fetchImpl: FetchImpl = async (_input, init) => {
      callCount += 1
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>
      if (callCount === 1) {
        expect(body.tools).toBeDefined()
        return new Response(JSON.stringify({ error: { message: 'This model does not support tools' } }), { status: 400, headers: { 'Content-Type': 'application/json' } })
      }
      expect(body.tools).toBeUndefined()
      return sseResponse(['data: {"candidates":[{"content":{"parts":[{"text":"fallback"}]}}]}\n\n'])
    }
    const provider = new GeminiProvider('key', fetchImpl)
    const deltas: string[] = []
    await provider.streamChat(
      { model: 'gemini-2.5-flash', messages: [{ role: 'user', content: 'hi' }], temperature: 0.2, tools },
      new AbortController().signal,
      (content) => deltas.push(content)
    )
    expect(callCount).toBe(2)
    expect(deltas.join('')).toBe('fallback')
  })

  it('produces a body without a tools field for a normal chat request', async () => {
    let capturedBody: Record<string, unknown> | null = null
    const fetchImpl: FetchImpl = async (_input, init) => {
      capturedBody = JSON.parse(String(init?.body)) as Record<string, unknown>
      return sseResponse(['data: {"candidates":[{"content":{"parts":[{"text":"hi"}]}}]}\n\n'])
    }
    const provider = new GeminiProvider('key', fetchImpl)
    await provider.streamChat(
      { model: 'gemini-2.5-flash', messages: [{ role: 'user', content: 'hi' }], temperature: 0.2 },
      new AbortController().signal,
      () => undefined
    )
    expect(capturedBody!.tools).toBeUndefined()
  })
})
