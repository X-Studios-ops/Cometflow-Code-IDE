export interface Snippet {
  prefix: string
  name: string
  body: string
}

export function expandSnippet(snippet: Snippet, values: Record<string, string> = {}): string {
  let result = snippet.body
  result = result.replace(/\$\{(\d+):([^}]+)\}/g, (_match, number: string, name: string) =>
    values[number] ?? values[name] ?? ''
  )
  result = result.replace(/\$\{(\d+)\}/g, (_match, number: string) => values[number] ?? '')
  return result
}

export function findSnippetByPrefix(snippets: Snippet[], prefix: string): Snippet | null {
  return snippets.find((snippet) => snippet.prefix === prefix) ?? null
}