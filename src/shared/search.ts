/**
 * Pure logic for project-wide search and replace: glob matching, line matching
 * (plain text or regular expression), and literal replacement. No Node or DOM
 * imports, so the main process, the renderer, and tests share it.
 */

export interface SearchQueryOptions {
  query: string
  /** Comma-separated globs for files to include. Empty means every text file. */
  include: string
  /** Comma-separated globs for files to skip. */
  exclude: string
  caseSensitive: boolean
  regex: boolean
  wholeWord?: boolean
}

export type ProjectSearchRequest = SearchQueryOptions

export interface SearchMatch {
  /** 1-based line number. */
  line: number
  /** 1-based column in the line. */
  column: number
  /** Length of the matched text in UTF-16 code units. */
  length: number
  /** The matched text. */
  text: string
  /** The whole line, without the line break. */
  lineText: string
}

export interface SearchFileResult {
  path: string
  matches: SearchMatch[]
}

export interface ProjectSearchResponse {
  files: SearchFileResult[]
  totalMatches: number
  /** Number of text files read while searching. */
  filesScanned: number
  /** True when more matches or files existed than the limits allow. */
  truncated: boolean
  /** A clear message when the query itself cannot run, for example a bad regex. */
  error: string | null
}

export interface ProjectReplaceRequest extends SearchQueryOptions {
  replacement: string
}

export interface ProjectReplaceOneRequest {
  path: string
  line: number
  column: number
  length: number
  query: string
  caseSensitive: boolean
  regex: boolean
  wholeWord?: boolean
  replacement: string
}

export interface ProjectReplaceResult {
  ok: boolean
  message: string
  filesChanged: number
  replacements: number
  /** Relative paths that were written. */
  files: string[]
}

export const MAX_SEARCH_QUERY_LENGTH = 500
export const MAX_REPLACEMENT_LENGTH = 1000
export const MAX_GLOB_PATTERNS = 50
export const MAX_GLOB_LENGTH = 300
export const MAX_MATCHES_PER_FILE = 500
export const MAX_MATCHES_PER_LINE = 50

export interface TextMatch {
  /** 0-based index in the line. */
  index: number
  length: number
}

export interface LineMatcher {
  /** Error message when the pattern is unusable, for example an invalid regex. */
  error: string | null
  find: (lineText: string) => TextMatch[]
}

/** Escapes a string so it can be used inside a regular expression. */
export function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** Splits a comma-separated glob list into clean patterns. */
export function parseGlobPatterns(raw: string): string[] {
  const patterns: string[] = []
  for (const part of raw.split(',')) {
    const pattern = part.trim().replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+/, '')
    if (pattern.length === 0 || pattern.length > MAX_GLOB_LENGTH) continue
    if (patterns.length >= MAX_GLOB_PATTERNS) break
    patterns.push(pattern)
  }
  return patterns
}

/** Converts a simple glob (`*`, `**`, `?`) into a regular expression source. */
export function globToRegExpSource(pattern: string): string {
  let source = ''
  let index = 0
  while (index < pattern.length) {
    const char = pattern[index] ?? ''
    if (char === '*') {
      if (pattern[index + 1] === '*') {
        // `**/` can also match no folder at all, so `**/*.ts` matches `a.ts`.
        if (pattern[index + 2] === '/') {
          source += '(?:.*/)?'
          index += 3
        } else {
          source += '.*'
          index += 2
        }
      } else {
        source += '[^/]*'
        index += 1
      }
    } else if (char === '?') {
      source += '[^/]'
      index += 1
    } else {
      source += escapeRegExp(char)
      index += 1
    }
  }
  return `^${source}$`
}

/**
 * True when `relativePath` matches the glob. A pattern without `/` matches the
 * file name in any folder, so `*.ts` finds `src/app.ts` too.
 */
export function matchesGlob(relativePath: string, pattern: string): boolean {
  const clean = relativePath.replace(/\\/g, '/').replace(/^\.\//, '')
  const name = clean.slice(clean.lastIndexOf('/') + 1)
  const target = pattern.includes('/') ? clean : name
  try {
    return new RegExp(globToRegExpSource(pattern)).test(target)
  } catch {
    return false
  }
}

/** Applies include and exclude globs to one relative path. */
export function fileMatchesGlobs(relativePath: string, include: string, exclude: string): boolean {
  const excludes = parseGlobPatterns(exclude)
  if (excludes.some((pattern) => matchesGlob(relativePath, pattern))) return false
  const includes = parseGlobPatterns(include)
  if (includes.length === 0) return true
  return includes.some((pattern) => matchesGlob(relativePath, pattern))
}

/** True when a relative path is a plain path inside the folder (no `..`, no drive, no absolute). */
export function isPlainRelativePath(raw: string): boolean {
  if (typeof raw !== 'string') return false
  const path = raw.replace(/\\/g, '/')
  if (path.length === 0 || path.length > 500) return false
  if (path.startsWith('/') || /^[A-Za-z]:/.test(path) || path.includes('\0')) return false
  const parts = path.split('/')
  return parts.every((part) => part.length > 0 && part !== '.' && part !== '..')
}

/**
 * Builds the line matcher for a query. Literal mode uses plain text search;
 * regex mode compiles the pattern with the `g` flag (and `i` when the search
 * is case-insensitive).
 */
export function buildLineMatcher(options: {
  query: string
  caseSensitive: boolean
  regex: boolean
  wholeWord?: boolean
}): LineMatcher {
  const query = options.query
  if (query.length === 0) return { error: null, find: () => [] }

  const wholeWord = Boolean(options.wholeWord)
  if (options.regex) {
    let pattern: RegExp
    try {
      pattern = new RegExp(wholeWord ? `\\b(?:${query})\\b` : query, options.caseSensitive ? 'g' : 'gi')
    } catch {
      return {
        error: 'That regular expression is not valid. Check the pattern and try again.',
        find: () => []
      }
    }
    return {
      error: null,
      find: (lineText) => {
        const matches: TextMatch[] = []
        pattern.lastIndex = 0
        let match = pattern.exec(lineText)
        while (match !== null && matches.length < MAX_MATCHES_PER_LINE) {
          const length = match[0].length
          matches.push({ index: match.index, length })
          // A pattern that matches nothing would loop forever; step forward instead.
          pattern.lastIndex = length === 0 ? match.index + 1 : match.index + length
          if (pattern.lastIndex > lineText.length) break
          match = pattern.exec(lineText)
        }
        pattern.lastIndex = 0
        return matches
      }
    }
  }

  const source = options.regex ? query : query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const finalSource = options.wholeWord ? `\\b${source}\\b` : source
  let pattern: RegExp
  try {
    pattern = new RegExp(finalSource, options.caseSensitive ? 'g' : 'gi')
  } catch {
    return { error: 'That regular expression is not valid. Check the pattern and try again.', find: () => [] }
  }
  return {
    error: null,
    find: (lineText) => {
      const matches: TextMatch[] = []
      pattern.lastIndex = 0
      let match = pattern.exec(lineText)
      while (match !== null && matches.length < MAX_MATCHES_PER_LINE) {
        matches.push({ index: match.index, length: match[0].length })
        pattern.lastIndex = match[0].length === 0 ? match.index + 1 : match.index + match[0].length
        if (pattern.lastIndex > lineText.length) break
        match = pattern.exec(lineText)
      }
      pattern.lastIndex = 0
      return matches
    }
  }
}

/** Finds every match of the query in a text, grouped by 1-based line. */
export function findMatchesInText(
  text: string,
  matcher: LineMatcher,
  maxMatches: number
): { matches: SearchMatch[]; truncated: boolean } {
  const matches: SearchMatch[] = []
  if (matcher.error !== null) return { matches, truncated: false }

  const lines = text.split(/\r?\n/)
  for (let index = 0; index < lines.length; index += 1) {
    const lineText = lines[index] ?? ''
    if (lineText.length === 0) continue
    for (const found of matcher.find(lineText)) {
      if (matches.length >= maxMatches) return { matches, truncated: true }
      matches.push({
        line: index + 1,
        column: found.index + 1,
        length: found.length,
        text: lineText.slice(found.index, found.index + found.length),
        lineText
      })
    }
  }
  return { matches, truncated: false }
}

/** Replaces every match in one text. Replacement text is used literally. */
export function replaceAllInText(
  text: string,
  matcher: LineMatcher,
  replacement: string
): { content: string; count: number } {
  if (matcher.error !== null) return { content: text, count: 0 }

  let count = 0
  const lines = text.split(/\r?\n/)
  const nextLines = lines.map((lineText) => {
    if (lineText.length === 0) return lineText
    const found = matcher.find(lineText)
    if (found.length === 0) return lineText

    let result = ''
    let cursor = 0
    for (const match of found) {
      result += lineText.slice(cursor, match.index) + replacement
      cursor = match.index + match.length
      count += 1
    }
    return result + lineText.slice(cursor)
  })
  return { content: nextLines.join('\n'), count }
}

export type ReplaceOneOutcome =
  | { ok: true; content: string }
  | { ok: false; message: string }

/**
 * Replaces one match at an exact line and column. It re-checks the line first,
 * so a stale search result never replaces the wrong text.
 */
export function replaceOneInText(
  text: string,
  target: { line: number; column: number; length: number },
  matcher: LineMatcher,
  replacement: string
): ReplaceOneOutcome {
  if (matcher.error !== null) return { ok: false, message: matcher.error }

  const lines = text.split(/\r?\n/)
  const lineIndex = target.line - 1
  const lineText = lines[lineIndex]
  if (lineText === undefined) {
    return { ok: false, message: 'That line no longer exists in the file. Search again.' }
  }

  const found = matcher.find(lineText).find((match) => match.index + 1 === target.column)
  if (!found || found.length !== target.length) {
    return { ok: false, message: 'The text at that place has changed. Search again before replacing.' }
  }

  const start = target.column - 1
  lines[lineIndex] = lineText.slice(0, start) + replacement + lineText.slice(start + found.length)
  return { ok: true, content: lines.join('\n') }
}
