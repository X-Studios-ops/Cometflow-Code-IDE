import { describe, expect, it } from 'vitest'
import type { FetchImpl } from './cloud-provider'
import { AnthropicProvider } from './anthropic'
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

describe('Anthropic tool calling', () => {
  it('sends tools with input_schema', async () => {
    let capturedBody: Record<string, unknown> | null = null
    const fetchImpl: FetchImpl = async (_input, init) => {
      capturedBody = JSON.parse(String(init?.body)) as Record<string, unknown>
      return sseResponse(['data: {"type":"message_stop"}\n\n'])
    }
    const provider = new AnthropicProvider('sk-ant', fetchImpl)
    await provider.streamChat(
      { model: 'claude-3-5-sonnet-latest', messages: [{ role: 'user', content: 'hi' }], temperature: 0.2, tools },
      new AbortController().signal,
      () => undefined
    )
    const sentTools = capturedBody!.tools as Record<string, unknown>[]
    expect(Array.isArray(sentTools)).toBe(true)
    expect(sentTools[0]!.input_schema).toBeDefined()
    expect(sentTools[0]!.name).toBe('read_file')
  })

  it('assembles a tool_use block from input_json_delta fragments', async () => {
    const fetchImpl: FetchImpl = async () =>
      sseResponse([
        'data: {"type":"content_block_start","index":0,"content_block":{"type":"tool_use","id":"toolu_1","name":"read_file"}}\n\n',
        'data: {"type":"content_block_delta","index":0,"delta":{"type":"input_json_delta","partial_json":"{\\"path\\":"}}\n\n',
        'data: {"type":"content_block_delta","index":0,"delta":{"type":"input_json_delta","partial_json":"\\"a.txt\\"}"}}\n\n',
        'data: {"type":"content_block_stop","index":0}\n\n'
      ])
    const provider = new AnthropicProvider('sk-ant', fetchImpl)
    const calls: { id: string; name: string; arguments: unknown }[] = []
    await provider.streamChat(
      { model: 'claude-3-5-sonnet-latest', messages: [{ role: 'user', content: 'read' }], temperature: 0.2, tools },
      new AbortController().signal,
      () => undefined,
      (call) => calls.push(call)
    )
    expect(calls).toHaveLength(1)
    expect(calls[0]!.id).toBe('toolu_1')
    expect(calls[0]!.name).toBe('read_file')
    expect(calls[0]!.arguments).toEqual({ path: 'a.txt' })
  })

  it('carries a tool_result block inside a user message on follow-up', async () => {
    let capturedBody: Record<string, unknown> | null = null
    const fetchImpl: FetchImpl = async (_input, init) => {
      capturedBody = JSON.parse(String(init?.body)) as Record<string, unknown>
      return sseResponse(['data: {"type":"message_stop"}\n\n'])
    }
    const provider = new AnthropicProvider('sk-ant', fetchImpl)
    const messages: ProviderMessage[] = [
      { role: 'user', content: 'read' },
      { role: 'assistant', content: '', tool_calls: [{ id: 'toolu_1', name: 'read_file', arguments: { path: 'a.txt' } }] },
      { role: 'tool', content: 'file contents', tool_call_id: 'toolu_1', name: 'read_file' }
    ]
    await provider.streamChat(
      { model: 'claude-3-5-sonnet-latest', messages, temperature: 0.2 },
      new AbortController().signal,
      () => undefined
    )
    const sent = capturedBody!.messages as Record<string, unknown>[]
    const userMsg = sent.find((m) => {
      const content = m.content
      return Array.isArray(content) && (content as Record<string, unknown>[]).some((b) => b.type === 'tool_result')
    })
    expect(userMsg).toBeDefined()
    expect(userMsg?.role).toBe('user')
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
      return sseResponse(['data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"fallback"}}\n\n', 'data: {"type":"message_stop"}\n\n'])
    }
    const provider = new AnthropicProvider('sk-ant', fetchImpl)
    const deltas: string[] = []
    await provider.streamChat(
      { model: 'claude-3-5-sonnet-latest', messages: [{ role: 'user', content: 'hi' }], temperature: 0.2, tools },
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
      return sseResponse(['data: {"type":"message_stop"}\n\n'])
    }
    const provider = new AnthropicProvider('sk-ant', fetchImpl)
    await provider.streamChat(
      { model: 'claude-3-5-sonnet-latest', messages: [{ role: 'user', content: 'hi' }], temperature: 0.2 },
      new AbortController().signal,
      () => undefined
    )
    expect(capturedBody!.tools).toBeUndefined()
  })
})
