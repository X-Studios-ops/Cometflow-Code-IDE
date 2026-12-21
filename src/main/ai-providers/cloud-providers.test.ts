import { describe, expect, it } from 'vitest'
import { AnthropicProvider } from './anthropic'
import { GeminiProvider } from './gemini'
import { OpenAIProvider } from './openai'
import { OpenRouterProvider } from './openrouter'

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' }
  })
}

describe('OpenAI provider', () => {
  it('builds a list-models request with a bearer token', () => {
    const provider = new OpenAIProvider('sk-test')
    const viaStatic = (provider.constructor as unknown as { listRequest: (b: string, k: string) => { url: string; init: RequestInit } }).listRequest(
      'https://api.openai.com/v1',
      'sk-test'
    )
    expect(viaStatic.url).toBe('https://api.openai.com/v1/models')
    expect((viaStatic.init.headers as Record<string, string>).Authorization).toBe('Bearer sk-test')
  })

  it('parses models and errors', () => {
    const models = (OpenAIProvider as unknown as { parseModels: (p: unknown) => { id: string; label: string }[] }).parseModels({
      data: [{ id: 'gpt-4.1-mini', name: 'GPT-4.1 Mini' }]
    })
    expect(models).toEqual([{ id: 'gpt-4.1-mini', label: 'GPT-4.1 Mini' }])
  })

  it('verifies a valid key', async () => {
    const fetchImpl = async () => jsonResponse(200, { data: [{ id: 'gpt-4.1-mini' }] })
    const provider = new OpenAIProvider('sk-valid', fetchImpl)
    const result = await provider.verifyKey()
    expect(result.valid).toBe(true)
    expect(result.message).toContain('1 model')
  })

  it('verifies an invalid key', async () => {
    const fetchImpl = async () => jsonResponse(401, { error: { message: 'Incorrect API key provided.' } })
    const provider = new OpenAIProvider('sk-bad', fetchImpl)
    const result = await provider.verifyKey()
    expect(result.valid).toBe(false)
    expect(result.message).toContain('Incorrect API key')
  })

  it('verifies a rate-limited key', async () => {
    const fetchImpl = async () => jsonResponse(429, { error: { message: 'Rate limit reached.' } })
    const provider = new OpenAIProvider('sk-rate', fetchImpl)
    const result = await provider.verifyKey()
    expect(result.valid).toBe(false)
    expect(result.message).toContain('Rate limit')
  })

  it('verifies a network error', async () => {
    const fetchImpl = async () => {
      throw new Error('network down')
    }
    const provider = new OpenAIProvider('sk-net', fetchImpl)
    const result = await provider.verifyKey()
    expect(result.valid).toBe(false)
    expect(result.message).toContain('Could not reach')
  })
})

describe('OpenRouter provider', () => {
  it('verifies a valid key', async () => {
    const fetchImpl = async () => jsonResponse(200, { data: [{ id: 'openai/gpt-4o-mini' }] })
    const provider = new OpenRouterProvider('sk-or', fetchImpl)
    const result = await provider.verifyKey()
    expect(result.valid).toBe(true)
  })
})

describe('Anthropic provider', () => {
  it('builds a messages request', () => {
    const built = AnthropicProvider.chatRequest(
      'https://api.anthropic.com/v1',
      'claude-3-5-sonnet-latest',
      [{ role: 'system', content: 'Be helpful.' }, { role: 'user', content: 'Hi' }],
      0.7,
      'sk-ant'
    )
    expect(built.url).toBe('https://api.anthropic.com/v1/messages')
    const body = JSON.parse(String(built.init.body))
    expect(body.system).toBe('Be helpful.')
    expect(body.messages).toEqual([{ role: 'user', content: 'Hi' }])
  })

  it('verifies an invalid key', async () => {
    const fetchImpl = async () => jsonResponse(401, { error: { message: 'invalid x-api-key' } })
    const provider = new AnthropicProvider('bad', fetchImpl)
    const result = await provider.verifyKey()
    expect(result.valid).toBe(false)
    expect(result.message).toContain('invalid x-api-key')
  })
})

describe('Gemini provider', () => {
  it('strips the models/ prefix', () => {
    const models = GeminiProvider.parseModels({
      models: [{ name: 'models/gemini-2.5-flash', displayName: 'Gemini 2.5 Flash', supportedGenerationMethods: ['generateContent'] }]
    })
    expect(models).toEqual([{ id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash' }])
  })

  it('verifies a network error', async () => {
    const fetchImpl = async () => {
      throw new Error('offline')
    }
    const provider = new GeminiProvider('bad', fetchImpl)
    const result = await provider.verifyKey()
    expect(result.valid).toBe(false)
  })
})
