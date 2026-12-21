export type LspSeverity = 'error' | 'warning' | 'info' | 'hint'

export interface LspRange {
  start: { line: number; character: number }
  end: { line: number; character: number }
}

export interface LspDiagnostic {
  range: LspRange
  severity?: number
  message: string
  source?: string
  code?: string | number
}

export interface LspCompletionItem {
  label: string
  kind?: number
  insertText?: string
  detail?: string
}

export interface LspDocumentSymbol {
  name: string
  kind: number
  range: LspRange
  selectionRange: LspRange
  children?: LspDocumentSymbol[]
}

export interface LspPosition {
  line: number
  character: number
}

export interface EditorProblemLike {
  path: string
  severity: 'error' | 'warning' | 'info'
  message: string
  line: number
  column: number
}

export function parseLspFrame(buffer: string): { messages: unknown[]; remainder: string } {
  const messages: unknown[] = []
  let rest = buffer

  while (true) {
    const headerEnd = rest.indexOf('\r\n\r\n')
    if (headerEnd < 0) break

    const header = rest.slice(0, headerEnd)
    const match = /Content-Length:\s*(\d+)/i.exec(header)
    if (!match) {
      // Drop the malformed header block and continue.
      rest = rest.slice(headerEnd + 4)
      continue
    }

    const length = Number(match[1])
    const bodyStart = headerEnd + 4
    const bodyEnd = bodyStart + length
    if (rest.length < bodyEnd) break

    const body = rest.slice(bodyStart, bodyEnd)
    try {
      messages.push(JSON.parse(body) as unknown)
    } catch {
      // Ignore a frame that cannot be parsed; keep going.
    }
    rest = rest.slice(bodyEnd)
  }

  return { messages, remainder: rest }
}

export function filePathToLspUri(filePath: string): string {
  const normalized = filePath.replace(/\\/g, '/')
  const withLeadingSlash = /^[a-zA-Z]:/.test(normalized) ? `/${normalized}` : normalized.startsWith('/') ? normalized : `/${normalized}`
  return `file://${encodeURI(withLeadingSlash).replace(/%2F/g, '/')}`
}

export function lspUriToFilePath(uri: string): string {
  if (!uri.startsWith('file://')) return uri
  let path = uri.slice('file://'.length)
  try {
    path = decodeURIComponent(path)
  } catch {
    // Keep the raw path if decoding fails.
  }
  if (/^\/[a-zA-Z]:/.test(path)) {
    path = path.slice(1)
    return path.replace(/\//g, '\\')
  }
  return path.replace(/\//g, '/')
}

export function lspSeverityToEditor(severity: number | undefined): 'error' | 'warning' | 'info' {
  switch (severity) {
    case 1:
      return 'error'
    case 2:
      return 'warning'
    case 3:
    case 4:
      return 'info'
    default:
      return 'info'
  }
}

export function mapLspDiagnostic(uri: string, diagnostic: LspDiagnostic): EditorProblemLike {
  return {
    path: lspUriToFilePath(uri).replace(/\\/g, '/'),
    severity: lspSeverityToEditor(diagnostic.severity),
    message: diagnostic.message,
    line: diagnostic.range.start.line + 1,
    column: diagnostic.range.start.character + 1
  }
}

export function flattenDocumentSymbols(symbols: LspDocumentSymbol[], depth = 0): { name: string; kind: number; line: number; depth: number }[] {
  const result: { name: string; kind: number; line: number; depth: number }[] = []
  for (const symbol of symbols) {
    result.push({
      name: symbol.name,
      kind: symbol.kind,
      line: symbol.selectionRange.start.line + 1,
      depth
    })
    if (symbol.children) {
      result.push(...flattenDocumentSymbols(symbol.children, depth + 1))
    }
  }
  return result
}

export interface CompletionCandidate {
  label: string
  insertText: string
  source: 'lsp' | 'ai'
}

export function mergeCompletionItems(lspItems: LspCompletionItem[], aiSuggestion: string | null): CompletionCandidate[] {
  const seen = new Set<string>()
  const result: CompletionCandidate[] = []

  for (const item of lspItems) {
    const insertText = item.insertText ?? item.label
    const key = `${item.label}\u0000${insertText}`
    if (seen.has(key)) continue
    seen.add(key)
    result.push({ label: item.label, insertText, source: 'lsp' })
  }

  if (aiSuggestion && aiSuggestion.trim().length > 0) {
    const trimmed = aiSuggestion.trim()
    const duplicate = lspItems.some((item) => {
      const insertText = item.insertText ?? item.label
      return item.label === trimmed || insertText === trimmed
    })
    if (!duplicate) {
      result.push({ label: trimmed, insertText: trimmed, source: 'ai' })
    }
  }

  return result
}

export interface MonacoPosition {
  lineNumber: number
  column: number
}

export interface MonacoRange {
  startLineNumber: number
  startColumn: number
  endLineNumber: number
  endColumn: number
}

export function lspPositionToMonaco(position: LspPosition): MonacoPosition {
  return {
    lineNumber: position.line + 1,
    column: position.character + 1
  }
}

export function lspRangeToMonaco(range: LspRange): MonacoRange {
  return {
    startLineNumber: range.start.line + 1,
    startColumn: range.start.character + 1,
    endLineNumber: range.end.line + 1,
    endColumn: range.end.character + 1
  }
}

export interface MonacoCompletionItem {
  label: string
  insertText: string
  detail?: string
}

export function mapLspCompletionItem(item: LspCompletionItem): MonacoCompletionItem {
  return {
    label: item.label ?? '',
    insertText: item.insertText ?? item.label ?? '',
    detail: item.detail
  }
}
