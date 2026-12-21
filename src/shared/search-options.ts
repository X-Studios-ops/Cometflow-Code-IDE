export interface SearchOptions {
  caseSensitive: boolean
  wholeWord: boolean
  regex: boolean
  includeGlob: string
  excludeGlob: string
}

export function buildSearchRegex(query: string, options: SearchOptions): RegExp {
  const flags = options.caseSensitive ? 'g' : 'gi'
  const source = options.regex ? query : query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const wrapped = options.wholeWord ? `\\b${source}\\b` : source
  return new RegExp(wrapped, flags)
}