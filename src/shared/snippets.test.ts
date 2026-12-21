import { describe, expect, it } from 'vitest'
import { expandSnippet, findSnippetByPrefix } from './snippets'

describe('snippets', () => {
  it('expands snippet', () => {
    expect(expandSnippet({ prefix: 'fn', name: 'function', body: 'function ${1:name}() {}' }, { '1': 'foo' })).toContain('foo')
  })
  it('finds by prefix', () => {
    expect(findSnippetByPrefix([{ prefix: 'log', name: 'log', body: 'console.log()' }], 'log')?.prefix).toBe('log')
  })
})