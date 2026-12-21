import type { CodebaseIndex } from './codebase'

export interface GraphNode { id: string; folder: string; connections: number }
export interface GraphEdge { from: string; to: string }

export function buildGraph(index: CodebaseIndex): { nodes: GraphNode[]; edges: GraphEdge[] } {
  const files = Object.keys(index.files)
  const edges: GraphEdge[] = []
  for (const file of files) {
    for (const imp of index.files[file]?.imports ?? []) {
      const target = files.find((candidate) => candidate === imp || candidate.endsWith(imp) || imp.endsWith(candidate.split('/').pop() ?? ''))
      if (target && target !== file) edges.push({ from: file, to: target })
    }
  }
  const counts = new Map<string, number>()
  for (const edge of edges) {
    counts.set(edge.from, (counts.get(edge.from) ?? 0) + 1)
    counts.set(edge.to, (counts.get(edge.to) ?? 0) + 1)
  }
  const nodes = files.map((file) => ({ id: file, folder: file.split('/')[0] ?? '', connections: counts.get(file) ?? 0 }))
  return { nodes, edges }
}

export function highlightNeighbours(edges: GraphEdge[], id: string): Set<string> {
  const result = new Set<string>([id])
  for (const edge of edges) {
    if (edge.from === id) result.add(edge.to)
    if (edge.to === id) result.add(edge.from)
  }
  return result
}