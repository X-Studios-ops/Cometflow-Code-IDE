import { describe, expect, it } from 'vitest'
import { buildSearchRegex } from './search-options'

describe('search options', () => {
  it('builds whole word regex', () => {
    const regex = buildSearchRegex('foo', { caseSensitive: false, wholeWord: true, regex: false, includeGlob: '', excludeGlob: '' })
    expect(regex.test('foo bar')).toBe(true)
    expect(regex.test('foobar')).toBe(false)
  })
})