import { describe, expect, it } from 'vitest'
import {
  buildAICodingPrompt,
  compressChatHistory,
  getContextWindow,
  isSensitiveContextPath,
  parseContextMentions,
  promptFits,
  rankRelevantFiles,
  stripContextMentions,
  extractFencedCode,
  replaceSelection,
  trimContextFiles,
  createDefaultModelProfile,
  mergeModelProfile
} from './ai-coding'

describe('ai-coding', () => {
  it('parses mentions', () => {
    expect(parseContextMentions('fix @file:src/a.ts @selection')).toEqual([
      { type: 'file', value: 'src/a.ts' },
      { type: 'selection', value: '' }
    ])
  })

  it('strips mentions', () => {
    expect(stripContextMentions('hello @file:x.ts world')).toBe('hello  world')
  })

  it('blocks sensitive paths', () => {
    expect(isSensitiveContextPath('.env')).toBe(true)
    expect(isSensitiveContextPath('src/app.ts')).toBe(false)
  })

  it('ranks files', () => {
    const files = [
      { path: 'a.ts', content: 'function foo() {}' },
      { path: 'b.ts', content: 'function bar() {}' }
    ]
    expect(rankRelevantFiles('foo', files)).toEqual(['a.ts'])
  })

  it('compresses history', () => {
    const messages = [
      { role: 'user' as const, content: 'a'.repeat(100) },
      { role: 'assistant' as const, content: 'b'.repeat(100) },
      { role: 'user' as const, content: 'c' }
    ]
    const result = compressChatHistory(messages, 50)
    expect(result.compressed).toBe(true)
    expect(result.messages.length).toBeLessThanOrEqual(3)
  })

  it('checks context window', () => {
    expect(getContextWindow('qwen2.5-coder:7b')).toBe(32000)
    expect(promptFits('qwen2.5-coder:7b', 'x'.repeat(1000))).toBe(true)
  })

  it('builds prompt', () => {
    const prompt = buildAICodingPrompt('fix', 'const x = 1', 'src/a.ts')
    expect(prompt.user).toContain('src/a.ts')
    expect(prompt.user).toContain('const x = 1')
  })
})
describe('ai-coding extra', () => {
  it('extracts fenced code', () => {
    expect(extractFencedCode('text\n```ts\nconst x = 1\n```\n')).toBe('const x = 1')
  })

  it('replaces selection', () => {
    expect(replaceSelection('a b c', 'b', 'X')).toBe('a X c')
  })

  it('trims context files', () => {
    const result = trimContextFiles([{ path: 'a', content: '1234' }, { path: 'b', content: '5678' }], 5)
    expect(result.included.map((file) => file.path)).toEqual(['a'])
    expect(result.dropped).toBe(1)
  })

  it('merges model profiles', () => {
    const base = createDefaultModelProfile()
    const merged = mergeModelProfile(base, { chatModel: 'm', taskModels: { autocomplete: 'a', explain: null, agent: null } })
    expect(merged.chatModel).toBe('m')
    expect(merged.taskModels.autocomplete).toBe('a')
  })
})
