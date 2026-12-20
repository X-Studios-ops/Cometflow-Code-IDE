import { describe, expect, it } from 'vitest'
import {
  buildLineMatcher,
  escapeRegExp,
  fileMatchesGlobs,
  findMatchesInText,
  globToRegExpSource,
  isPlainRelativePath,
  matchesGlob,
  parseGlobPatterns,
  replaceAllInText,
  replaceOneInText
} from './search'

describe('search globs', () => {
  it('parses comma lists and cleans each pattern', () => {
    expect(parseGlobPatterns(' *.ts , ./src/**/*.tsx ,, /docs/*.md ')).toEqual([
      '*.ts',
      'src/**/*.tsx',
      'docs/*.md'
    ])
    expect(parseGlobPatterns('')).toEqual([])
  })

  it('turns a glob into an anchored regular expression', () => {
    expect(globToRegExpSource('*.ts')).toBe('^[^/]*\\.ts$')
    expect(globToRegExpSource('src/**/*.ts')).toBe('^src/(?:.*/)?[^/]*\\.ts$')
    expect(globToRegExpSource('file?.js')).toBe('^file[^/]\\.js$')
    expect(globToRegExpSource('a.b+c')).toBe('^a\\.b\\+c$')
  })

  it('matches patterns without a slash against the file name in any folder', () => {
    expect(matchesGlob('src/app.ts', '*.ts')).toBe(true)
    expect(matchesGlob('app.ts', '*.ts')).toBe(true)
    expect(matchesGlob('src/app.tsx', '*.ts')).toBe(false)
  })

  it('matches patterns with a slash against the whole relative path', () => {
    expect(matchesGlob('src/app.ts', 'src/**/*.ts')).toBe(true)
    expect(matchesGlob('src/deep/nested/app.ts', 'src/**/*.ts')).toBe(true)
    expect(matchesGlob('lib/app.ts', 'src/**/*.ts')).toBe(false)
    expect(matchesGlob('src/app.ts', 'src/*.ts')).toBe(true)
    expect(matchesGlob('src/deep/app.ts', 'src/*.ts')).toBe(false)
  })

  it('applies include and exclude lists together', () => {
    expect(fileMatchesGlobs('src/app.ts', '*.ts,*.tsx', '')).toBe(true)
    expect(fileMatchesGlobs('src/app.css', '*.ts,*.tsx', '')).toBe(false)
    expect(fileMatchesGlobs('src/app.test.ts', '*.ts', '*.test.ts')).toBe(false)
    expect(fileMatchesGlobs('docs/readme.md', 'docs/**', 'docs/draft-*.md')).toBe(true)
    expect(fileMatchesGlobs('docs/draft-plan.md', 'docs/**', 'docs/draft-*.md')).toBe(false)
    expect(fileMatchesGlobs('anything/at/all.txt', '', '')).toBe(true)
    expect(fileMatchesGlobs('node_modules/x/index.js', '', '**/node_modules/**')).toBe(false)
  })

  it('escapes regular expression characters', () => {
    expect(escapeRegExp('a.b*c?')).toBe('a\\.b\\*c\\?')
  })

  it('accepts only plain relative paths', () => {
    expect(isPlainRelativePath('src/app.ts')).toBe(true)
    expect(isPlainRelativePath('../outside.ts')).toBe(false)
    expect(isPlainRelativePath('/abs/path.ts')).toBe(false)
    expect(isPlainRelativePath('C:\\Windows\\win.ini')).toBe(false)
    expect(isPlainRelativePath('')).toBe(false)
  })
})

describe('search matching', () => {
  it('reports an invalid regular expression instead of throwing', () => {
    const matcher = buildLineMatcher({ query: '(unclosed', caseSensitive: true, regex: true })
    expect(matcher.error).toBe('That regular expression is not valid. Check the pattern and try again.')
    expect(matcher.find('anything')).toEqual([])
  })

  it('finds literal matches per line with 1-based positions', () => {
    const matcher = buildLineMatcher({ query: 'todo', caseSensitive: false, regex: false })
    const result = findMatchesInText('first line\nTODO fix\nnothing\nToDo and todo again\n', matcher, 100)
    expect(result.truncated).toBe(false)
    expect(result.matches).toEqual([
      { line: 2, column: 1, length: 4, text: 'TODO', lineText: 'TODO fix' },
      { line: 4, column: 1, length: 4, text: 'ToDo', lineText: 'ToDo and todo again' },
      { line: 4, column: 10, length: 4, text: 'todo', lineText: 'ToDo and todo again' }
    ])
  })

  it('respects case sensitivity in literal mode', () => {
    const matcher = buildLineMatcher({ query: 'TODO', caseSensitive: true, regex: false })
    const result = findMatchesInText('todo\nTODO\n', matcher, 100)
    expect(result.matches).toHaveLength(1)
    expect(result.matches[0]?.line).toBe(2)
  })

  it('finds regular expression matches with columns', () => {
    const matcher = buildLineMatcher({ query: 'fn\\s+\\w+', caseSensitive: true, regex: true })
    const result = findMatchesInText('const x = 1\nfn hello() {}\nfn world() {}\n', matcher, 100)
    expect(result.matches.map((match) => [match.line, match.column, match.text])).toEqual([
      [2, 1, 'fn hello'],
      [3, 1, 'fn world']
    ])
  })

  it('handles a pattern that matches empty text without looping forever', () => {
    const matcher = buildLineMatcher({ query: 'x*', caseSensitive: true, regex: true })
    const result = findMatchesInText('ab', matcher, 10)
    expect(result.matches.length).toBeLessThanOrEqual(3)
  })

  it('stops at the match limit and flags truncation', () => {
    const matcher = buildLineMatcher({ query: 'a', caseSensitive: true, regex: false })
    const result = findMatchesInText('aaa\naaa\n', matcher, 4)
    expect(result.matches).toHaveLength(4)
    expect(result.truncated).toBe(true)
  })
})

describe('search replacement', () => {
  it('replaces every match and keeps literal replacement text', () => {
    const matcher = buildLineMatcher({ query: 'cat', caseSensitive: false, regex: false })
    const result = replaceAllInText('Cat and cat\nnothing else\n', matcher, '$& dog')
    expect(result.count).toBe(2)
    expect(result.content).toBe('$& dog and $& dog\nnothing else\n')
  })

  it('replaces regular expression matches literally', () => {
    const matcher = buildLineMatcher({ query: 'v\\d+', caseSensitive: true, regex: true })
    const result = replaceAllInText('v1 and v22\nnone\n', matcher, 'vX')
    expect(result).toEqual({ content: 'vX and vX\nnone\n', count: 2 })
  })

  it('replaces one exact match at a line and column', () => {
    const matcher = buildLineMatcher({ query: 'old', caseSensitive: true, regex: false })
    const text = 'old thing\nkeep this old one\n'
    const replaced = replaceOneInText(text, { line: 2, column: 11, length: 3 }, matcher, 'new')
    expect(replaced).toEqual({ ok: true, content: 'old thing\nkeep this new one\n' })
  })

  it('refuses a stale match whose text moved or changed', () => {
    const matcher = buildLineMatcher({ query: 'old', caseSensitive: true, regex: false })
    const stale = replaceOneInText('no match here\n', { line: 1, column: 1, length: 3 }, matcher, 'new')
    expect(stale.ok).toBe(false)
    const wrongLength = replaceOneInText('old thing\n', { line: 1, column: 1, length: 5 }, matcher, 'new')
    expect(wrongLength.ok).toBe(false)
    const missingLine = replaceOneInText('old\n', { line: 9, column: 1, length: 3 }, matcher, 'new')
    expect(missingLine.ok).toBe(false)
  })
})
