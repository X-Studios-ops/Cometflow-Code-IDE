import { createHash } from 'node:crypto'
import { mkdir, readFile, readdir, realpath, rm, stat, writeFile } from 'node:fs/promises'
import { join, relative, sep } from 'node:path'
import type { CodebaseIndex, FileIndex } from '@shared/codebase'
import { parseFileIndex } from '@shared/codebase'
import { isIgnoredFolderName } from '@shared/project'
import { isContainedPath, normalizeRealPath } from '../security/path-containment'

const SUPPORTED_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.py', '.md'])

interface Caps {
  maxFiles: number
  maxFileBytes: number
}

export class CodebaseIndexService {
  private root: string | null = null
  private index: CodebaseIndex | null = null
  private cancelRequested = false
  private readonly caps: Caps

  constructor(private readonly dataDir: string, caps?: Partial<Caps>) {
    this.caps = { maxFiles: caps?.maxFiles ?? 5000, maxFileBytes: caps?.maxFileBytes ?? 200_000 }
  }

  setRoot(root: string | null): void {
    this.root = root
    this.index = null
  }

  private indexPath(): string | null {
    if (!this.root) return null
    const hash = createHash('sha256').update(this.root).digest('hex')
    return join(this.dataDir, 'index', `${hash}.json`)
  }

  async load(): Promise<CodebaseIndex | null> {
    const file = this.indexPath()
    if (!file) return null
    try {
      const raw = await readFile(file, 'utf8')
      this.index = JSON.parse(raw) as CodebaseIndex
      return this.index
    } catch {
      return null
    }
  }

  async clear(): Promise<void> {
    const file = this.indexPath()
    if (file) await rm(file, { force: true }).catch(() => undefined)
    this.index = null
  }

  cancel(): void {
    this.cancelRequested = true
  }

  getIndex(): CodebaseIndex | null {
    return this.index
  }

  private async loadIgnorePatterns(): Promise<string[]> {
    if (!this.root) return []
    try {
      const root = normalizeRealPath(await realpath(this.root))
      const ignoreFile = normalizeRealPath(await realpath(join(this.root, '.cometflowignore')))
      if (!isContainedPath(root, ignoreFile)) return []
      const raw = await readFile(ignoreFile, 'utf8')
      return raw.split('\n').map((line) => line.trim()).filter((line) => line.length > 0 && !line.startsWith('#'))
    } catch {
      return []
    }
  }

  private matchesIgnore(relativePath: string, patterns: string[]): boolean {
    const normalized = relativePath.replace(/\\/g, '/')
    const name = normalized.slice(normalized.lastIndexOf('/') + 1)
    return patterns.some((pattern) => {
      if (pattern.endsWith('/')) return normalized.startsWith(pattern.slice(0, -1) + '/')
      if (pattern.includes('/')) return normalized === pattern || normalized.startsWith(pattern + '/')
      return name === pattern
    })
  }

  private isIgnoredPath(relativePath: string, ignoredFolders: Set<string>): boolean {
    const parts = relativePath.split(sep)
    if (parts.some((part) => isIgnoredFolderName(part) || ignoredFolders.has(part))) return true
    if (parts.some((part) => part.startsWith('.') && part !== '.')) return true
    const name = parts[parts.length - 1] ?? ''
    if (name === '.cometflowignore') return false
    return false
  }

  private async collectFiles(root: string): Promise<string[]> {
    const result: string[] = []
    const ignoredFolders = new Set<string>()
    const patterns = await this.loadIgnorePatterns()
    const walk = async (dir: string): Promise<void> => {
      if (this.cancelRequested) return
      let entries
      try {
        entries = await readdir(dir, { withFileTypes: true })
      } catch {
        return
      }
      for (const entry of entries) {
        if (this.cancelRequested) return
        const fullPath = join(dir, entry.name)
        const rel = relative(root, fullPath)
        if (entry.isDirectory()) {
          if (isIgnoredFolderName(entry.name)) continue
          await walk(fullPath)
        } else if (entry.isFile()) {
          const ext = entry.name.slice(entry.name.lastIndexOf('.'))
          if (!SUPPORTED_EXTENSIONS.has(ext)) continue
          result.push(rel)
          if (result.length >= this.caps.maxFiles) return
        }
      }
    }
    await walk(root)
    // Filter ignored and size.
    const filtered: string[] = []
    for (const rel of result) {
      const normalized = rel.replace(/\\/g, '/')
      if (this.matchesIgnore(normalized, patterns)) continue
      if (this.isIgnoredPath(rel, ignoredFolders)) continue
      try {
        const info = await stat(join(root, rel))
        if (info.size > this.caps.maxFileBytes) continue
        filtered.push(rel)
      } catch {
        // Skip.
      }
    }
    return filtered.slice(0, this.caps.maxFiles)
  }

  async build(onProgress?: (indexed: number, total: number) => void): Promise<CodebaseIndex | null> {
    if (!this.root) return null
    this.cancelRequested = false
    const root = this.root
    const files = await this.collectFiles(root)
    const total = files.length
    const fileMap: Record<string, FileIndex> = {}
    let indexed = 0
    for (const rel of files) {
      if (this.cancelRequested) break
      const normalized = rel.replace(/\\/g, '/')
      try {
        const content = await readFile(join(root, normalized), 'utf8')
        fileMap[normalized] = parseFileIndex(normalized, content)
        // Update mtime.
        const info = await stat(join(root, normalized))
        fileMap[normalized].mtime = info.mtimeMs
      } catch {
        // Skip unreadable.
      }
      indexed += 1
      onProgress?.(indexed, total)
    }
    const next: CodebaseIndex = { root, files: fileMap, builtAt: Date.now() }
    this.index = next
    const file = this.indexPath()
    if (file) {
      await mkdir(join(this.dataDir, 'index'), { recursive: true }).catch(() => undefined)
      await writeFile(file, JSON.stringify(next), 'utf8').catch(() => undefined)
    }
    return this.index
  }

  async updateFile(relativePath: string, content: string): Promise<void> {
    if (!this.index) return
    const normalized = relativePath.replace(/\\/g, '/')
    this.index.files[normalized] = parseFileIndex(normalized, content)
    this.index.files[normalized].mtime = Date.now()
    this.index.builtAt = Date.now()
    const file = this.indexPath()
    if (file) await writeFile(file, JSON.stringify(this.index), 'utf8').catch(() => undefined)
  }
}