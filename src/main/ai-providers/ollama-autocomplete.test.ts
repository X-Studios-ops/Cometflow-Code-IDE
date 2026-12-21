import { afterEach, describe, expect, it, vi } from 'vitest'
import { requestOllamaCompletion, cleanAutocompleteSuggestion } from './ollama-autocomplete'

describe('requestOllamaCompletion', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('posts to /api/generate with fim fields', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ response: 'completion' })
    })
    vi.stubGlobal('fetch', fetchMock)

    const result = await requestOllamaCompletion({
      baseUrl: 'http://127.0.0.1:11434',
      model: 'qwen2.5-coder:1.5b',
      prefix: 'hello ',
      suffix: ' world',
      maxChars: 64
    })

    expect(result).toBe('completion')
    const call = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(call[0]).toBe('http://127.0.0.1:11434/api/generate')
    const body = JSON.parse(String(call[1].body))
    expect(body.prompt).toBe('hello ')
    expect(body.suffix).toBe(' world')
    expect(body.raw).toBe(true)
    expect(body.stream).toBe(false)
  })

  it('throws on non-ok response', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 500, json: async () => ({}) }))
    await expect(
      requestOllamaCompletion({
        baseUrl: 'http://127.0.0.1:11434',
        model: 'm',
        prefix: '',
        suffix: '',
        maxChars: 10
      })
    ).rejects.toThrow()
  })
})

describe('cleanAutocompleteSuggestion re-export', () => {
  it('cleans', () => {
    expect(cleanAutocompleteSuggestion('a\n\nb', '', 100)).toBe('a')
  })
})
