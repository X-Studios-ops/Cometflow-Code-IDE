import { describe, expect, it } from 'vitest'
import { buildGraph, highlightNeighbours } from './visualizer'
import type { CodebaseIndex } from './codebase'

describe('visualizer', () => {
  it('builds graph', () => {
    const index: CodebaseIndex = {
      root: '.',
      builtAt: 1,
      files: {
        'a.ts': { path: 'a.ts', size: 1, mtime: 1, symbols: [], imports: ['b.ts'], exports: [], docComments: [] },
        'b.ts': { path: 'b.ts', size: 1, mtime: 1, symbols: [], imports: [], exports: [], docComments: [] }
      }
    }
    const graph = buildGraph(index)
    expect(graph.nodes).toHaveLength(2)
    expect(graph.edges).toHaveLength(1)
  })
  it('highlights neighbours', () => {
    expect(highlightNeighbours([{ from: 'a.ts', to: 'b.ts' }], 'a.ts')).toEqual(new Set(['a.ts', 'b.ts']))
  })
})