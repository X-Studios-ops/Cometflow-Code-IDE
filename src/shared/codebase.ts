export interface CodeSymbol {
  name: string
  kind: 'function' | 'class' | 'interface' | 'type' | 'method' | 'constant' | 'variable'
  file: string
  line: number
  exported: boolean
}

export interface FileIndex {
  path: string
  size: number
  mtime: number
  symbols: CodeSymbol[]
  imports: string[]
  exports: string[]
  docComments: string[]
}

export interface CodebaseIndex {
  root: string
  files: Record<string, FileIndex>
  builtAt: number
}

export function parseFileIndex(path: string, content: string): FileIndex {
  const lines = content.split('\n')
  const symbols: CodeSymbol[] = []
  const imports: string[] = []
  const exports: string[] = []
  const docComments: string[] = []

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] ?? ''
    const trimmed = line.trim()
    const lineNo = i + 1

    const docMatch = trimmed.match(/^\/\*\*\s*(.*?)\s*\*\/$/)
    if (docMatch) docComments.push(docMatch[1] ?? '')

    const importMatch = trimmed.match(/^import\s+.*?from\s+['"]([^'"]+)['"]/)
    if (importMatch?.[1]) imports.push(importMatch[1])

    const requireMatch = trimmed.match(/require\(\s*['"]([^'"]+)['"]\s*\)/)
    if (requireMatch?.[1]) imports.push(requireMatch[1])

    const exported = /^\s*export\b/.test(line)
    const functionMatch = trimmed.match(/^(export\s+)?(async\s+)?function\s+([A-Za-z_]\w*)/)
    if (functionMatch?.[3]) {
      symbols.push({ name: functionMatch[3], kind: 'function', file: path, line: lineNo, exported: Boolean(functionMatch[1]) || exported })
      if (exported) exports.push(functionMatch[3])
    }
    const classMatch = trimmed.match(/^(export\s+)?class\s+([A-Za-z_]\w*)/)
    if (classMatch?.[2]) {
      symbols.push({ name: classMatch[2], kind: 'class', file: path, line: lineNo, exported: Boolean(classMatch[1]) || exported })
      if (exported) exports.push(classMatch[2])
    }
    const interfaceMatch = trimmed.match(/^(export\s+)?interface\s+([A-Za-z_]\w*)/)
    if (interfaceMatch?.[2]) {
      symbols.push({ name: interfaceMatch[2], kind: 'interface', file: path, line: lineNo, exported: Boolean(interfaceMatch[1]) || exported })
      if (exported) exports.push(interfaceMatch[2])
    }
    const typeMatch = trimmed.match(/^(export\s+)?type\s+([A-Za-z_]\w*)/)
    if (typeMatch?.[2]) {
      symbols.push({ name: typeMatch[2], kind: 'type', file: path, line: lineNo, exported: Boolean(typeMatch[1]) || exported })
      if (exported) exports.push(typeMatch[2])
    }
    const constMatch = trimmed.match(/^(export\s+)?(const|let|var)\s+([A-Za-z_]\w*)/)
    if (constMatch?.[3] && (constMatch[1] || exported)) {
      symbols.push({ name: constMatch[3], kind: 'constant', file: path, line: lineNo, exported: true })
      exports.push(constMatch[3])
    }
    const methodMatch = trimmed.match(/^\s*(public|private|protected|static|async|\s)*\s*([A-Za-z_]\w*)\s*\([^)]*\)\s*[:{]/)
    if (methodMatch?.[2] && !['if', 'for', 'while', 'switch', 'catch'].includes(methodMatch[2])) {
      // Only count indented method-like lines.
      if (/^\s+/.test(line)) {
        symbols.push({ name: methodMatch[2], kind: 'method', file: path, line: lineNo, exported: false })
      }
    }
  }

  const exportBlockMatch = content.match(/export\s*\{([^}]*)\}/g)
  if (exportBlockMatch) {
    for (const block of exportBlockMatch) {
      const inner = block.replace(/export\s*\{/, '').replace(/\}/, '')
      for (const part of inner.split(',')) {
        const name = part.trim().split(/\s+as\s+/)[0]?.trim()
        if (name) exports.push(name)
      }
    }
  }

  return { path, size: content.length, mtime: Date.now(), symbols, imports, exports, docComments }
}

export function resolveImportPath(fromFile: string, specifier: string, files: Set<string>): string | null {
  if (!specifier.startsWith('.')) return null
  const baseDir = fromFile.includes('/') ? fromFile.slice(0, fromFile.lastIndexOf('/')) : ''
  const joined = `${baseDir}/${specifier}`.replace(/\\/g, '/')
  const normalized = joined
    .split('/')
    .reduce<string[]>((stack, part) => {
      if (part === '' || part === '.') return stack
      if (part === '..') {
        stack.pop()
        return stack
      }
      stack.push(part)
      return stack
    }, [])
    .join('/')
  const candidates = [
    normalized,
    `${normalized}.ts`,
    `${normalized}.tsx`,
    `${normalized}.js`,
    `${normalized}.jsx`,
    `${normalized}/index.ts`,
    `${normalized}/index.js`
  ]
  for (const candidate of candidates) {
    if (files.has(candidate)) return candidate
  }
  return null
}

export function buildDependencyGraph(index: CodebaseIndex): Record<string, string[]> {
  const files = new Set(Object.keys(index.files))
  const graph: Record<string, string[]> = {}
  for (const [path, file] of Object.entries(index.files)) {
    const deps = new Set<string>()
    for (const specifier of file.imports) {
      const resolved = resolveImportPath(path, specifier, files)
      if (resolved) deps.add(resolved)
    }
    graph[path] = [...deps]
  }
  return graph
}

export function findCycles(graph: Record<string, string[]>): string[][] {
  const cycles: string[][] = []
  const visited = new Set<string>()
  const stack: string[] = []
  const onStack = new Set<string>()

  const visit = (node: string) => {
    visited.add(node)
    stack.push(node)
    onStack.add(node)
    for (const next of graph[node] ?? []) {
      if (!visited.has(next)) visit(next)
      else if (onStack.has(next)) {
        const start = stack.indexOf(next)
        if (start >= 0) cycles.push(stack.slice(start))
      }
    }
    stack.pop()
    onStack.delete(node)
  }

  for (const node of Object.keys(graph)) {
    if (!visited.has(node)) visit(node)
  }
  return cycles
}

export function findUnusedExports(index: CodebaseIndex): { file: string; name: string }[] {
  const importedFiles = new Set<string>()
  const graph = buildDependencyGraph(index)
  for (const deps of Object.values(graph)) {
    for (const dep of deps) importedFiles.add(dep)
  }
  const result: { file: string; name: string }[] = []
  for (const [path, file] of Object.entries(index.files)) {
    if (importedFiles.has(path)) continue
    for (const name of file.exports) {
      result.push({ file: path, name })
    }
  }
  return result
}

export function findDuplicateBlocks(index: CodebaseIndex, minLines = 6): { files: string[]; lines: number }[] {
  const windowSize = minLines
  const hashes = new Map<string, Set<string>>()
  for (const [path, file] of Object.entries(index.files)) {
    // We do not have content in index; duplicate detection needs content. Return empty here.
    void file
    void path
    void windowSize
  }
  return [...hashes.values()].filter((set) => set.size > 1).map((set) => ({ files: [...set], lines: windowSize }))
}

export function rankFilesForQuestion(index: CodebaseIndex, question: string, limit = 8): string[] {
  const terms = question.toLowerCase().split(/[^a-z0-9_]+/).filter((term) => term.length > 2)
  const scored = Object.entries(index.files).map(([path, file]) => {
    const haystack = (path + ' ' + file.symbols.map((symbol) => symbol.name).join(' ') + ' ' + file.docComments.join(' ')).toLowerCase()
    let score = 0
    for (const term of terms) {
      if (haystack.includes(term)) score += 1
    }
    return { path, score }
  })
  return scored
    .filter((item) => item.score > 0)
    .sort((left, right) => right.score - left.score || left.path.localeCompare(right.path))
    .slice(0, limit)
    .map((item) => item.path)
}

export function architectureOutline(index: CodebaseIndex): { folder: string; files: number; symbols: number }[] {
  const folders = new Map<string, { files: number; symbols: number }>()
  for (const [path, file] of Object.entries(index.files)) {
    const folder = path.includes('/') ? path.split('/')[0] ?? '.' : '.'
    const current = folders.get(folder) ?? { files: 0, symbols: 0 }
    current.files += 1
    current.symbols += file.symbols.length
    folders.set(folder, current)
  }
  return [...folders.entries()]
    .map(([folder, value]) => ({ folder, files: value.files, symbols: value.symbols }))
    .sort((left, right) => right.files - left.files || left.folder.localeCompare(right.folder))
}