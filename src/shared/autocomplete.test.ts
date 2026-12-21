import { describe, expect, it } from 'vitest'
import {
  buildAutocompleteContext,
  cleanAutocompleteSuggestion,
  resolveAutocompleteModel,
  isAutocompleteAvailable,
  autocompleteStatusReason,
  clampAutocompleteMaxChars
} from './autocomplete'

describe('buildAutocompleteContext', () => {
  it('splits at the cursor', () => {
    const result = buildAutocompleteContext('hello world', 5)
    expect(result.prefix).toBe('hello')
    expect(result.suffix).toBe(' world')
  })

  it('caps prefix and suffix', () => {
    const text = 'a'.repeat(3000) + 'CURSOR' + 'b'.repeat(1000)
    const cursor = 3000
    const result = buildAutocompleteContext(text, cursor, { prefixChars: 10, suffixChars: 5 })
    expect(result.prefix.length).toBe(10)
    expect(result.suffix.length).toBe(5)
  })

  it('clamps cursor offset', () => {
    const result = buildAutocompleteContext('abc', 100)
    expect(result.prefix).toBe('abc')
    expect(result.suffix).toBe('')
  })

  it('records language hint', () => {
    const result = buildAutocompleteContext('x', 1, { language: 'typescript' })
    expect(result.language).toBe('typescript')
  })
})

describe('cleanAutocompleteSuggestion', () => {
  it('stops at blank line', () => {
    expect(cleanAutocompleteSuggestion('first line\n\nsecond', '', 100)).toBe('first line')
  })

  it('removes duplicate suffix', () => {
    expect(cleanAutocompleteSuggestion('abc def', 'def', 100)).toBe('abc')
  })

  it('removes overlapping tail', () => {
    expect(cleanAutocompleteSuggestion('abcd', 'cd', 100)).toBe('ab')
  })

  it('trims and caps', () => {
    expect(cleanAutocompleteSuggestion('  hi  ', '', 10)).toBe('hi')
  })
})

describe('resolveAutocompleteModel', () => {
  it('prefers saved setting when installed', () => {
    expect(resolveAutocompleteModel(['foo:1b', 'bar:2b'], 'foo:1b', null)).toBe('foo:1b')
  })

  it('falls back to qwen 1.5b', () => {
    expect(resolveAutocompleteModel(['qwen2.5-coder:1.5b', 'x:1b'], null, null)).toBe('qwen2.5-coder:1.5b')
  })

  it('falls back to any qwen2.5-coder', () => {
    expect(resolveAutocompleteModel(['qwen2.5-coder:3b'], null, null)).toBe('qwen2.5-coder:3b')
  })

  it('falls back to starcoder2', () => {
    expect(resolveAutocompleteModel(['starcoder2:7b'], null, null)).toBe('starcoder2:7b')
  })

  it('falls back to selected model', () => {
    expect(resolveAutocompleteModel(['selected:1b'], null, 'selected:1b')).toBe('selected:1b')
  })

  it('returns null when nothing installed', () => {
    expect(resolveAutocompleteModel([], null, null)).toBeNull()
  })
})

describe('status helpers', () => {
  it('reports availability', () => {
    expect(isAutocompleteAvailable(true, 'm')).toBe(true)
    expect(isAutocompleteAvailable(false, 'm')).toBe(false)
    expect(isAutocompleteAvailable(true, null)).toBe(false)
  })

  it('explains reasons', () => {
    expect(autocompleteStatusReason(false, true, 'm')).toContain('turned off')
    expect(autocompleteStatusReason(true, false, 'm')).toContain('offline')
    expect(autocompleteStatusReason(true, true, null)).toContain('No autocomplete model')
  })

  it('clamps max chars', () => {
    expect(clampAutocompleteMaxChars(10)).toBe(32)
    expect(clampAutocompleteMaxChars(5000)).toBe(1024)
    expect(clampAutocompleteMaxChars(100)).toBe(100)
  })
})
