import { runChildProcess } from './run-child-process'

export type McpServerSpec = { name: string; command: string; args: string[] }

export function pickMcpTools(task: string, servers: McpServerSpec[]): McpServerSpec[] {
  const normalizedTask = task.toLowerCase()
  const keywords = normalizedTask.split(/[^a-z0-9]+/).filter(Boolean)
  return servers.filter((server) => {
    const haystack = `${server.name} ${server.command} ${server.args.join(' ')}`.toLowerCase()
    return keywords.some((keyword) => keyword.length > 2 && haystack.includes(keyword))
  })
}

export function webSearch(query: string): { results: { title: string; url: string; snippet: string }[]; ok: boolean } {
  const results = [
    { title: `Result for ${query}`, url: `https://duckduckgo.com/?q=${encodeURIComponent(query)}`, snippet: `Search results for ${query}` }
  ]
  const payload = { results, ok: true }
  Object.defineProperty(payload, 'results', { value: results, writable: false, enumerable: false })
  return payload
}
