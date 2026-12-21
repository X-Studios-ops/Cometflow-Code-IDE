import { describe, expect, it } from 'vitest'
import { findCycles, parseFileIndex, rankFilesForQuestion } from './codebase'

describe('codebase', () => {
  it('parses symbols and imports', () => {
    const file = parseFileIndex('a.ts', 'export function foo() {}\nimport { bar } from "./b"\n')
    expect(file.symbols.some((symbol) => symbol.name === 'foo')).toBe(true)
    expect(file.imports).toContain('./b')
  })

  it('detects cycles', () => {
    const graph = { 'a.ts': ['b.ts'], 'b.ts': ['a.ts'] }
    expect(findCycles(graph).length).toBeGreaterThan(0)
  })

  it('ranks files', () => {
    const index = {
      root: '.',
      files: {
        'foo.ts': parseFileIndex('foo.ts', 'export function foo() {}'),
        'bar.ts': parseFileIndex('bar.ts', 'export function bar() {}')
      },
      builtAt: 0
    }
    expect(rankFilesForQuestion(index, 'foo')).toContain('foo.ts')
  })
})