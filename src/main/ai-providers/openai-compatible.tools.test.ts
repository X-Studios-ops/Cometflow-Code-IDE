import { describe, expect, it } from 'vitest'
import type { FetchImpl } from './cloud-provider'
import { OpenAIProvider } from './openai'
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

describe('OpenAI-compatible tool calling', () => {
  it('sends tools and tool_choice auto when tools are provided', async () => {
    let capturedBody: Record<string, unknown> | null = null
    const fetchImpl: FetchImpl = async (_input, init) => {
      capturedBody = JSON.parse(String(init?.body)) as Record<string, unknown>
      return sseResponse(['data: {"choices":[{"delta":{"content":"hi"}}]}\n\n', 'data: [DONE]\n\n'])
    }
    const provider = new OpenAIProvider('sk-test', fetchImpl)
    const deltas: string[] = []
    await provider.streamChat(
      { model: 'gpt-4.1-mini', messages: [{ role: 'user', content: 'hi' }], temperature: 0.2, tools, toolChoice: 'auto' },
      new AbortController().signal,
      (content) => deltas.push(content)
    )
    expect(capturedBody).not.toBeNull()
    expect(capturedBody!.tools).toBeDefined()
    expect(capturedBody!.tool_choice).toBe('auto')
  })

  it('assembles a tool call streamed across two chunks', async () => {
    const fetchImpl: FetchImpl = async () =>
      sseResponse([
        'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"id":"call_1","function":{"name":"read_file","arguments":"{\\"path\\":"}}]}}]}\n\n',
        'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"function":{"arguments":"\\"a.txt\\"}"}}]}}]}\n\n',
        'data: [DONE]\n\n'
      ])
    const provider = new OpenAIProvider('sk-test', fetchImpl)
    const calls: { id: string; name: string; arguments: unknown }[] = []
    await provider.streamChat(
      { model: 'gpt-4.1-mini', messages: [{ role: 'user', content: 'read' }], temperature: 0.2, tools, toolChoice: 'auto' },
      new AbortController().signal,
      () => undefined,
      (call) => calls.push(call)
    )
    expect(calls).toHaveLength(1)
    expect(calls[0]!.id).toBe('call_1')
    expect(calls[0]!.name).toBe('read_file')
    expect(calls[0]!.arguments).toEqual({ path: 'a.txt' })
  })

  it('carries the role tool result with tool_call_id on follow-up', async () => {
    let capturedBody: Record<string, unknown> | null = null
    const fetchImpl: FetchImpl = async (_input, init) => {
      capturedBody = JSON.parse(String(init?.body)) as Record<string, unknown>
      return sseResponse(['data: {"choices":[{"delta":{"content":"ok"}}]}\n\n', 'data: [DONE]\n\n'])
    }
    const provider = new OpenAIProvider('sk-test', fetchImpl)
    const messages: ProviderMessage[] = [
      { role: 'user', content: 'read' },
      { role: 'assistant', content: '', tool_calls: [{ id: 'call_1', name: 'read_file', arguments: { path: 'a.txt' } }] },
      { role: 'tool', content: 'file contents', tool_call_id: 'call_1', name: 'read_file' }
    ]
    await provider.streamChat(
      { model: 'gpt-4.1-mini', messages, temperature: 0.2 },
      new AbortController().signal,
      () => undefined
    )
    const sent = capturedBody!.messages as Record<string, unknown>[]
    const toolMsg = sent.find((m) => m.role === 'tool')
    expect(toolMsg).toBeDefined()
    expect(toolMsg?.tool_call_id).toBe('call_1')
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
      return sseResponse(['data: {"choices":[{"delta":{"content":"fallback"}}]}\n\n', 'data: [DONE]\n\n'])
    }
    const provider = new OpenAIProvider('sk-test', fetchImpl)
    const deltas: string[] = []
    await provider.streamChat(
      { model: 'gpt-4.1-mini', messages: [{ role: 'user', content: 'hi' }], temperature: 0.2, tools, toolChoice: 'auto' },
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
      return sseResponse(['data: {"choices":[{"delta":{"content":"hi"}}]}\n\n', 'data: [DONE]\n\n'])
    }
    const provider = new OpenAIProvider('sk-test', fetchImpl)
    await provider.streamChat(
      { model: 'gpt-4.1-mini', messages: [{ role: 'user', content: 'hi' }], temperature: 0.2 },
      new AbortController().signal,
      () => undefined
    )
    expect(capturedBody!.tools).toBeUndefined()
    expect(capturedBody!.tool_choice).toBeUndefined()
  })
})
