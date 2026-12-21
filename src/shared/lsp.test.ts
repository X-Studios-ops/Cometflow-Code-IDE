import { describe, expect, it } from 'vitest'
import {
  parseLspFrame,
  filePathToLspUri,
  lspUriToFilePath,
  mapLspDiagnostic,
  flattenDocumentSymbols,
  mergeCompletionItems,
  lspPositionToMonaco,
  lspRangeToMonaco,
  mapLspCompletionItem
} from './lsp'

describe('parseLspFrame', () => {
  it('parses a complete frame', () => {
    const body = JSON.stringify({ jsonrpc: '2.0', id: 1, result: null })
    const frame = `Content-Length: ${body.length}\r\n\r\n${body}`
    const parsed = parseLspFrame(frame)
    expect(parsed.messages).toHaveLength(1)
    expect(parsed.remainder).toBe('')
  })

  it('keeps a partial frame in the remainder', () => {
    const body = JSON.stringify({ jsonrpc: '2.0', id: 1, result: null })
    const frame = `Content-Length: ${body.length}\r\n\r\n${body.slice(0, 5)}`
    const parsed = parseLspFrame(frame)
    expect(parsed.messages).toHaveLength(0)
    expect(parsed.remainder.length).toBeGreaterThan(0)
  })

  it('parses multiple frames and leaves trailing partial', () => {
    const body1 = JSON.stringify({ id: 1 })
    const body2 = JSON.stringify({ id: 2 })
    const frame = `Content-Length: ${body1.length}\r\n\r\n${body1}Content-Length: ${body2.length}\r\n\r\n${body2.slice(0, 3)}`
    const parsed = parseLspFrame(frame)
    expect(parsed.messages).toHaveLength(1)
  })
})

describe('file URI mapping', () => {
  it('maps a Windows path to a file URI and back', () => {
    const uri = filePathToLspUri('C:\\src\\app.ts')
    expect(uri).toBe('file:///C:/src/app.ts')
    expect(lspUriToFilePath(uri)).toBe('C:\\src\\app.ts')
  })

  it('maps a POSIX path to a file URI and back', () => {
    const uri = filePathToLspUri('/home/user/app.ts')
    expect(uri).toBe('file:///home/user/app.ts')
    expect(lspUriToFilePath(uri).replace(/\\/g, '/')).toBe('/home/user/app.ts')
  })
})

describe('mapLspDiagnostic', () => {
  it('converts a diagnostic to an editor problem', () => {
    const problem = mapLspDiagnostic('file:///C:/src/app.ts', {
      range: { start: { line: 2, character: 4 }, end: { line: 2, character: 8 } },
      severity: 1,
      message: 'boom'
    })
    expect(problem).toEqual({
      path: 'C:/src/app.ts',
      severity: 'error',
      message: 'boom',
      line: 3,
      column: 5
    })
  })
})

describe('flattenDocumentSymbols', () => {
  it('flattens nested symbols', () => {
    const result = flattenDocumentSymbols([
      {
        name: 'Foo',
        kind: 5,
        range: { start: { line: 0, character: 0 }, end: { line: 10, character: 0 } },
        selectionRange: { start: { line: 0, character: 6 }, end: { line: 0, character: 9 } },
        children: [
          {
            name: 'bar',
            kind: 6,
            range: { start: { line: 2, character: 0 }, end: { line: 4, character: 0 } },
            selectionRange: { start: { line: 2, character: 2 }, end: { line: 2, character: 5 } }
          }
        ]
      }
    ])
    expect(result).toHaveLength(2)
    expect(result[0]!.name).toBe('Foo')
    expect(result[1]!.depth).toBe(1)
  })
})

describe('mergeCompletionItems', () => {
  it('adds AI suggestion when it is not a duplicate', () => {
    const merged = mergeCompletionItems([{ label: 'foo', kind: 1 }], 'bar')
    expect(merged).toHaveLength(2)
    expect(merged[1]!.source).toBe('ai')
  })

  it('does not duplicate an AI suggestion already present', () => {
    const merged = mergeCompletionItems([{ label: 'foo', insertText: 'foo' }], 'foo')
    expect(merged).toHaveLength(1)
  })

  it('ignores an empty AI suggestion', () => {
    const merged = mergeCompletionItems([{ label: 'foo', insertText: 'foo' }], '   ')
    expect(merged).toHaveLength(1)
  })
})

describe('provider adapters', () => {
  it('maps an LSP position to a Monaco position', () => {
    expect(lspPositionToMonaco({ line: 2, character: 3 })).toEqual({ lineNumber: 3, column: 4 })
  })

  it('maps an LSP range to a Monaco range', () => {
    expect(
      lspRangeToMonaco({
        start: { line: 1, character: 2 },
        end: { line: 3, character: 4 }
      })
    ).toEqual({ startLineNumber: 2, startColumn: 3, endLineNumber: 4, endColumn: 5 })
  })

  it('maps an LSP completion item to a Monaco completion item', () => {
    expect(mapLspCompletionItem({ label: 'foo', insertText: 'bar', detail: 'detail' })).toEqual({
      label: 'foo',
      insertText: 'bar',
      detail: 'detail'
    })
  })
})
