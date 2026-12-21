import { describe, expect, it } from 'vitest'
import { estimateFit, formatTokensPerSecond, parseOpenAIModels, resolveRouting } from './providers'

describe('providers', () => {
  it('parses openai models', () => {
    expect(parseOpenAIModels({ data: [{ id: 'gpt-4' }] })).toEqual(['gpt-4'])
  })
  it('estimates fit', () => {
    expect(estimateFit(1, 10, null)).toBe('comfortable')
    expect(estimateFit(9, 10, null)).toBe('too-heavy')
  })
  it('formats token speed', () => {
    expect(formatTokensPerSecond(null)).toBe('n/a')
    expect(formatTokensPerSecond(12.34)).toBe('12.3 tok/s')
  })
  it('resolves routing', () => {
    expect(resolveRouting('chat', { chat: 'local:model', localFirst: true }, ['local:model'], false)).toBe('local:model')
  })
})