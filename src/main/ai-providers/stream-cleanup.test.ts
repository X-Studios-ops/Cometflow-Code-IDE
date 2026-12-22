import { afterEach, describe, expect, it, vi } from 'vitest'
import { AnthropicProvider } from './anthropic'
import { GeminiProvider } from './gemini'
import { OllamaProvider } from './ollama'
import { OpenAIProvider } from './openai'

const encoder = new TextEncoder()

function openStream(chunks: string[], options: { onCancel: () => void }): ReadableStream<Uint8Array> {
  let index = 0
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      const chunk = chunks[index]
      index += 1
      if (chunk !== undefined) {
        controller.enqueue(encoder.encode(chunk))
        return
      }
      // Keep the stream open after the last chunk, like a slow server.
      return new Promise<void>(() => undefined)
    },
    cancel() {
      options.onCancel()
    }
  })
}

describe('stream cleanup', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('cancels the Ollama stream reader when the model reports done early', async () => {
    let cancelled = false
    const stream = openStream(['{"message":{"content":"hi"},"done":true}\n'], {
      onCancel: () => {
        cancelled = true
      }
    })
    vi.stubGlobal('fetch', vi.fn(async () => new Response(stream)))

    const provider = new OllamaProvider('http://127.0.0.1:11434')
    const deltas: string[] = []
    await provider.streamChat(
      { model: 'm', messages: [{ role: 'user', content: 'hi' }], temperature: 0.2 },
      new AbortController().signal,
      (content) => deltas.push(content)
    )
    expect(deltas).toEqual(['hi'])
    expect(cancelled).toBe(true)
  })

  it('cancels the OpenAI-compatible stream reader when a delta handler throws', async () => {
    let cancelled = false
    const stream = openStream(
      ['data: {"choices":[{"delta":{"content":"hi"}}]}\n\n', 'data: {"choices":[{"delta":{"content":"more"}}]}\n\n'],
      {
        onCancel: () => {
          cancelled = true
        }
      }
    )
    const fetchImpl = async (): Promise<Response> => new Response(stream)
    const provider = new OpenAIProvider('sk-test', fetchImpl)

    await expect(
      provider.streamChat(
        { model: 'gpt-4.1-mini', messages: [{ role: 'user', content: 'hi' }], temperature: 0.2 },
        new AbortController().signal,
        () => {
          throw new Error('consumer stopped')
        }
      )
    ).rejects.toThrow('consumer stopped')
    expect(cancelled).toBe(true)
  })

  it('cancels Anthropic and Gemini readers when a delta handler throws', async () => {
    const builders = [
      (fetchImpl: typeof fetch) => new AnthropicProvider('sk-test', fetchImpl),
      (fetchImpl: typeof fetch) => new GeminiProvider('key-test', fetchImpl)
    ]
    for (const make of builders) {
      let cancelled = false
      const stream = openStream(
        [
          'data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"hi"},"candidates":[{"content":{"parts":[{"text":"hi"}]}}]}\n\n'
        ],
        {
          onCancel: () => {
            cancelled = true
          }
        }
      )
      const provider = make((async () => new Response(stream)) as unknown as typeof fetch)
      await expect(
        provider.streamChat(
          { model: 'm', messages: [{ role: 'user', content: 'hi' }], temperature: 0.2 },
          new AbortController().signal,
          () => {
            throw new Error('consumer stopped')
          }
        )
      ).rejects.toThrow('consumer stopped')
      expect(cancelled).toBe(true)
    }
  })
})
