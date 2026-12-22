import { readFile, readdir, realpath, stat, writeFile } from 'node:fs/promises'
import { isAbsolute, join, relative, resolve, sep } from 'node:path'
import { bytesLookBinary, isEditableFileSize, isIgnoredFolderName, MAX_SAVE_LENGTH } from '@shared/project'
import {
  buildLineMatcher,
  fileMatchesGlobs,
  findMatchesInText,
  isPlainRelativePath,
  replaceAllInText,
  replaceOneInText,
  MAX_MATCHES_PER_FILE,
  type ProjectReplaceOneRequest,
  type ProjectReplaceRequest,
  type ProjectReplaceResult,
  type ProjectSearchRequest,
  type ProjectSearchResponse,
  type SearchFileResult
} from '@shared/search'

/** Bounds so one search never reads an unbounded folder or floods the UI. */
export const SEARCH_MAX_FILES = 300
export const SEARCH_MAX_MATCHES = 2_000
export const REPLACE_MAX_MATCHES = 20_000

function failedReplace(message: string): ProjectReplaceResult {
  return { ok: false, message, filesChanged: 0, replacements: 0, files: [] }
}

/**
 * Project-wide text search and replace over the open folder. The folder comes
 * from the main process, and every path is resolved against it. Ignored
 * folders (node_modules, .git, dist, build), binary files, and files that are
 * not UTF-8 text are skipped.
 */
export class SearchService {
  constructor(private readonly options: { getRoot: () => string | null }) {}

  async search(request: ProjectSearchRequest): Promise<ProjectSearchResponse> {
    const empty: ProjectSearchResponse = {
      files: [],
      totalMatches: 0,
      filesScanned: 0,
      truncated: false,
      error: null
    }
    const root = this.options.getRoot()
    if (!root) return { ...empty, error: 'Open a folder first to search its files.' }

    const matcher = buildLineMatcher({
      query: request.query,
      caseSensitive: request.caseSensitive,
      regex: request.regex,
      wholeWord: request.wholeWord
    })
    if (matcher.error) return { ...empty, error: matcher.error }
    if (request.query.length === 0) return empty

    const paths = await this.collectFiles(root, request.include, request.exclude)
    const results: SearchFileResult[] = []
    let filesScanned = 0
    let totalMatches = 0
    let truncated = false

    for (const path of paths) {
      if (results.length >= SEARCH_MAX_FILES || totalMatches >= SEARCH_MAX_MATCHES) {
        truncated = true
        break
      }
      const text = await this.readTextFile(root, path)
      if (text === null) continue
      filesScanned += 1

      const remaining = Math.min(MAX_MATCHES_PER_FILE, SEARCH_MAX_MATCHES - totalMatches)
      const found = findMatchesInText(text, matcher, remaining)
      if (found.matches.length === 0) continue

      results.push({ path, matches: found.matches })
      totalMatches += found.matches.length
      if (found.truncated) truncated = true
    }

    return { files: results, totalMatches, filesScanned, truncated, error: null }
  }

  async replaceAll(request: ProjectReplaceRequest): Promise<ProjectReplaceResult> {
    const root = this.options.getRoot()
    if (!root) return failedReplace('Open a folder first to replace text.')

    const matcher = buildLineMatcher({
      query: request.query,
      caseSensitive: request.caseSensitive,
      regex: request.regex,
      wholeWord: request.wholeWord
    })
    if (matcher.error) return failedReplace(matcher.error)
    if (request.query.length === 0) return failedReplace('Enter the text to replace.')

    const paths = await this.collectFiles(root, request.include, request.exclude)
    const changed: string[] = []
    let replacements = 0
    let skipped = 0

    for (const path of paths) {
      if (replacements >= REPLACE_MAX_MATCHES) break
      const text = await this.readTextFile(root, path)
      if (text === null) continue

      const { content, count } = replaceAllInText(text, matcher, request.replacement)
      if (count === 0) continue
      if (content.length > MAX_SAVE_LENGTH) {
        skipped += 1
        continue
      }
      try {
        await writeFile(await this.safeTarget(root, path), content, 'utf8')
      } catch {
        skipped += 1
        continue
      }
      changed.push(path)
      replacements += count
    }

    if (replacements === 0) {
      return {
        ok: true,
        message:
          skipped > 0
            ? 'No files were changed. The matching files could not be written.'
            : 'No matches were found, so no files changed.',
        filesChanged: 0,
        replacements: 0,
        files: []
      }
    }

    const skippedNote = skipped > 0 ? ` ${skipped} file${skipped === 1 ? ' was' : 's were'} skipped.` : ''
    return {
      ok: true,
      message: `Replaced ${replacements} ${replacements === 1 ? 'match' : 'matches'} in ${changed.length} ${changed.length === 1 ? 'file' : 'files'}.${skippedNote}`,
      filesChanged: changed.length,
      replacements,
      files: changed
    }
  }

  async replaceOne(request: ProjectReplaceOneRequest): Promise<ProjectReplaceResult> {
    const root = this.options.getRoot()
    if (!root) return failedReplace('Open a folder first to replace text.')
    if (!isPlainRelativePath(request.path)) return failedReplace('That file path is not allowed.')
    // isPlainRelativePath accepts either separator, so report the UI form.
    const path = request.path.replace(/\\/g, '/')

    const matcher = buildLineMatcher({
      query: request.query,
      caseSensitive: request.caseSensitive,
      regex: request.regex,
      wholeWord: request.wholeWord
    })
    if (matcher.error) return failedReplace(matcher.error)

    let text: string | null
    try {
      text = await this.readTextFile(root, path)
    } catch {
      return failedReplace(`Could not read "${path}".`)
    }
    if (text === null) return failedReplace(`"${path}" could not be read as a UTF-8 text file.`)

    const outcome = replaceOneInText(
      text,
      { line: request.line, column: request.column, length: request.length },
      matcher,
      request.replacement
    )
    if (!outcome.ok) return failedReplace(outcome.message)
    if (outcome.content.length > MAX_SAVE_LENGTH) {
      return failedReplace(`"${path}" is too large to save from the editor.`)
    }

    try {
      await writeFile(await this.safeTarget(root, path), outcome.content, 'utf8')
    } catch {
      return failedReplace(`Could not write "${path}". Check that the file is not read-only.`)
    }
    return {
      ok: true,
      message: `Replaced 1 match in ${path}.`,
      filesChanged: 1,
      replacements: 1,
      files: [path]
    }
  }

  /** Walks the open folder, skipping ignored folders and symlinks. */
  private async collectFiles(root: string, include: string, exclude: string): Promise<string[]> {
    const files: string[] = []
    // Traversal uses native separators; results use forward slashes for the UI.
    const stack: string[] = ['']

    while (stack.length > 0) {
      const current = stack.pop() ?? ''
      const dir = current === '' ? root : join(root, current)
      let dirents
      try {
        dirents = await readdir(dir, { withFileTypes: true })
      } catch {
        continue
      }
      for (const dirent of dirents) {
        const relativePath = current === '' ? dirent.name : join(current, dirent.name)
        if (dirent.isDirectory()) {
          if (isIgnoredFolderName(dirent.name)) continue
          stack.push(relativePath)
        } else if (dirent.isFile()) {
          const displayPath = relativePath.split(sep).join('/')
          if (fileMatchesGlobs(displayPath, include, exclude)) files.push(displayPath)
        }
      }
    }

    files.sort((left, right) => left.localeCompare(right))
    return files
  }

  /** Reads a file as text. Returns null for binaries, non-UTF-8 files, and large files. */
  private async readTextFile(root: string, relativePath: string): Promise<string | null> {
    try {
      const target = await this.safeTarget(root, relativePath)
      const info = await stat(target)
      if (!info.isFile() || !isEditableFileSize(info.size)) return null
      const buffer = await readFile(target)
      if (bytesLookBinary(buffer.subarray(0, Math.min(buffer.byteLength, 8_192)))) return null
      return new TextDecoder('utf-8', { fatal: true }).decode(buffer)
    } catch {
      return null
    }
  }

  /** Resolves a relative path inside the root and rejects symlinks that leave it. */
  private async safeTarget(root: string, relativePath: string): Promise<string> {
    const target = resolve(root, relativePath)
    const rel = relative(root, target)
    if (rel === '' || rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) {
      throw new Error('That path is outside the open folder.')
    }
    // Compare real paths with each other, because the root can use an 8.3
    // short name (RUNNER~1) or a symlink while the file resolves to its long name.
    const realRoot = await realpath(root)
    const real = await realpath(target)
    const realRel = relative(realRoot, real)
    if (realRel === '' || realRel === '..' || realRel.startsWith(`..${sep}`) || isAbsolute(realRel)) {
      throw new Error('That path is outside the open folder.')
    }
    return target
  }
}
