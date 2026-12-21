export interface GraphStep { id: string; x?: number; y?: number }
export interface GraphEdge { from: string; to: string }

export function hasCycle(steps: GraphStep[], edges: GraphEdge[]): boolean {
  const adj = new Map(steps.map((step) => [step.id, [] as string[]]))
  for (const edge of edges) adj.get(edge.from)?.push(edge.to)
  const visiting = new Set<string>()
  const visited = new Set<string>()
  const dfs = (id: string): boolean => {
    if (visiting.has(id)) return true
    if (visited.has(id)) return false
    visiting.add(id)
    for (const next of adj.get(id) ?? []) if (dfs(next)) return true
    visiting.delete(id)
    visited.add(id)
    return false
  }
  return steps.some((step) => dfs(step.id))
}

export function resolveOrder(steps: GraphStep[], edges: GraphEdge[]): string[] | null {
  if (hasCycle(steps, edges)) return null
  const indegree = new Map(steps.map((step) => [step.id, 0]))
  const adj = new Map(steps.map((step) => [step.id, [] as string[]]))
  for (const edge of edges) {
    adj.get(edge.from)?.push(edge.to)
    indegree.set(edge.to, (indegree.get(edge.to) ?? 0) + 1)
  }
  const queue = steps.filter((step) => (indegree.get(step.id) ?? 0) === 0).map((step) => step.id)
  const order: string[] = []
  while (queue.length > 0) {
    const id = queue.shift()!
    order.push(id)
    for (const next of adj.get(id) ?? []) {
      indegree.set(next, (indegree.get(next) ?? 0) - 1)
      if (indegree.get(next) === 0) queue.push(next)
    }
  }
  return order.length === steps.length ? order : null
}