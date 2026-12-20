/**
 * Pure helpers for the editor workspace: relative paths, file-name checks,
 * ignore rules, file guards, language detection, and quick-open matching.
 * No Node or DOM imports, so the main process, the renderer, and tests share it.
 */

/** Folder names hidden from the explorer and quick open unless the user opts in. */
export const IGNORED_FOLDER_NAMES = ['node_modules', '.git', 'dist', 'build'] as const

/** Files bigger than this are not loaded into the editor. */
export const MAX_EDITABLE_FILE_BYTES = 1_500_000

/** Upper bound for the file list used by quick open and the explorer filter. */
export const MAX_SEARCH_RESULTS = 20_000

/** Upper bound for the number of open tabs kept in a saved session. */
export const MAX_OPEN_TABS = 50

/** Number of leading bytes inspected to tell a binary file from a text file. */
export const BINARY_SNIFF_BYTES = 8_192

/** Longest text that can be sent to the main process in one save. */
export const MAX_SAVE_LENGTH = 4_000_000

export const MAX_FILE_NAME_LENGTH = 255

const WINDOWS_RESERVED_NAME = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i

export type LanguageId =
  | 'typescript'
  | 'javascript'
  | 'html'
  | 'css'
  | 'json'
  | 'markdown'
  | 'python'
  | 'shell'
  | 'plaintext'

export const LANGUAGE_LABELS: Record<LanguageId, string> = {
  typescript: 'TypeScript',
  javascript: 'JavaScript',
  html: 'HTML',
  css: 'CSS',
  json: 'JSON',
  markdown: 'Markdown',
  python: 'Python',
  shell: 'Shell',
  plaintext: 'Plain text'
}

export type FileCategory =
  | 'typescript'
  | 'javascript'
  | 'python'
  | 'shell'
  | 'html'
  | 'css'
  | 'json'
  | 'markdown'
  | 'image'
  | 'archive'
  | 'text'
  | 'other'

const EXTENSION_LANGUAGES: Record<string, LanguageId> = {
  ts: 'typescript',
  tsx: 'typescript',
  mts: 'typescript',
  cts: 'typescript',
  js: 'javascript',
  jsx: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  html: 'html',
  htm: 'html',
  css: 'css',
  json: 'json',
  jsonc: 'json',
  md: 'markdown',
  markdown: 'markdown',
  py: 'python',
  pyw: 'python',
  sh: 'shell',
  bash: 'shell',
  zsh: 'shell'
}

const NAME_LANGUAGES: Record<string, LanguageId> = {
  '.bashrc': 'shell',
  '.bash_profile': 'shell',
  '.bash_aliases': 'shell',
  '.zshrc': 'shell',
  '.profile': 'shell'
}

const CATEGORY_EXTENSIONS: Record<string, FileCategory> = {
  png: 'image',
  jpg: 'image',
  jpeg: 'image',
  gif: 'image',
  webp: 'image',
  svg: 'image',
  ico: 'image',
  bmp: 'image',
  zip: 'archive',
  tar: 'archive',
  gz: 'archive',
  tgz: 'archive',
  '7z': 'archive',
  rar: 'archive',
  txt: 'text',
  log: 'text'
}

/* -------------------------------------------------------------------------- */
/* Relative paths                                                              */
/* -------------------------------------------------------------------------- */

/** Converts a folder or file path into a clean relative path with `/` separators. */
export function normalizeRelativePath(path: string): string {
  const stack: string[] = []
  for (const part of path.replace(/\\/g, '/').split('/')) {
    if (part === '' || part === '.') continue
    if (part === '..') {
      stack.pop()
      continue
    }
    stack.push(part)
  }
  return stack.join('/')
}

/** The folder part of a relative path. Returns '' for entries at the root. */
export function parentDirectory(relativePath: string): string {
  const clean = normalizeRelativePath(relativePath)
  const slash = clean.lastIndexOf('/')
  return slash === -1 ? '' : clean.slice(0, slash)
}

/** The last part of a path: the file or folder name. */
export function baseName(path: string): string {
  const clean = normalizeRelativePath(path)
  const slash = clean.lastIndexOf('/')
  return slash === -1 ? clean : clean.slice(slash + 1)
}

/** Joins a folder path and a single entry name. */
export function joinRelative(dir: string, name: string): string {
  const cleanDir = normalizeRelativePath(dir)
  return cleanDir === '' ? name : `${cleanDir}/${name}`
}

/** True when `relativePath` is the folder itself or something inside it. */
export function isSameOrInside(relativePath: string, folder: string): boolean {
  const child = normalizeRelativePath(relativePath)
  const parent = normalizeRelativePath(folder)
  if (parent === '') return true
  return child === parent || child.startsWith(`${parent}/`)
}

/** True when the two paths are equal. Comparison is case-sensitive. */
export function sameRelativePath(left: string, right: string): boolean {
  return normalizeRelativePath(left) === normalizeRelativePath(right)
}

/* -------------------------------------------------------------------------- */
/* File and folder names                                                       */
/* -------------------------------------------------------------------------- */

/** Returns an error message when the name cannot be used, or null when it is fine. */
export function validateEntryName(raw: string): string | null {
  const name = raw.trim()
  if (name.length === 0) return 'Enter a name.'
  if (name.length > MAX_FILE_NAME_LENGTH) return 'The name is too long.'
  if (name === '.' || name === '..') return 'That name is not allowed.'
  if (/[\\/:*?"<>|]/.test(name)) return 'A name cannot contain \\ / : * ? " < > |.'
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f]/.test(name)) return 'The name contains characters that are not allowed.'
  if (/[ .]$/.test(name)) return 'A name cannot end with a space or a dot.'
  if (WINDOWS_RESERVED_NAME.test(name)) return 'That name is reserved on Windows.'
  return null
}

/* -------------------------------------------------------------------------- */
/* Ignore rules                                                                */
/* -------------------------------------------------------------------------- */

/** True when the folder name is one of the noisy folders hidden by default. */
export function isIgnoredFolderName(name: string): boolean {
  const lower = name.toLowerCase()
  return (IGNORED_FOLDER_NAMES as readonly string[]).includes(lower)
}

/** Decides whether a folder or file entry is visible in the explorer. */
export function shouldShowEntry(
  entry: { name: string; kind: 'file' | 'directory' },
  showIgnoredFolders: boolean
): boolean {
  if (entry.kind !== 'directory') return true
  if (showIgnoredFolders) return true
  return !isIgnoredFolderName(entry.name)
}

/* -------------------------------------------------------------------------- */
/* File guards                                                                 */
/* -------------------------------------------------------------------------- */

/** Heuristic: true when the bytes look like binary data instead of UTF-8 text. */
export function bytesLookBinary(bytes: Uint8Array): boolean {
  const length = Math.min(bytes.length, BINARY_SNIFF_BYTES)
  if (length === 0) return false

  let suspicious = 0
  for (let index = 0; index < length; index += 1) {
    const byte = bytes[index] ?? 0
    if (byte === 0) return true
    // Control characters other than tab (9), line feed (10), form feed (12),
    // and carriage return (13) do not appear in normal text files.
    if (byte < 7 || (byte > 13 && byte < 32)) suspicious += 1
  }
  return suspicious / length > 0.1
}

export type FileGuardReason = 'too-large' | 'binary' | 'not-text'

/** A clear user-facing message for a file that cannot be opened in the editor. */
export function fileGuardMessage(
  fileName: string,
  reason: FileGuardReason,
  sizeBytes: number
): string {
  if (reason === 'too-large') {
    return `"${fileName}" is ${formatFileSize(sizeBytes)}. Files larger than ${formatFileSize(
      MAX_EDITABLE_FILE_BYTES
    )} are not opened in the editor.`
  }
  if (reason === 'binary') {
    return `"${fileName}" looks like a binary file, so it was not opened as text.`
  }
  return `"${fileName}" is not saved as UTF-8 text, so it was not opened in the editor.`
}

/** True when the byte count is small enough to open in the editor. */
export function isEditableFileSize(sizeBytes: number): boolean {
  return Number.isFinite(sizeBytes) && sizeBytes >= 0 && sizeBytes <= MAX_EDITABLE_FILE_BYTES
}

/** Short size label for the status bar, for example "1.2 KB". */
export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'

  const units = ['B', 'KB', 'MB', 'GB']
  let value = bytes
  let unitIndex = 0
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024
    unitIndex += 1
  }

  if (unitIndex === 0) return `${Math.round(value)} B`
  const precision = value >= 100 ? 0 : 1
  return `${value.toFixed(precision)} ${units[unitIndex]}`
}

/* -------------------------------------------------------------------------- */
/* Languages and icons                                                         */
/* -------------------------------------------------------------------------- */

/** Picks the editor language from a file name. Unknown files open as plain text. */
export function languageForFile(fileName: string): LanguageId {
  const lower = baseName(fileName).toLowerCase()
  const byName = NAME_LANGUAGES[lower]
  if (byName) return byName

  const dot = lower.lastIndexOf('.')
  if (dot <= 0 || dot === lower.length - 1) return 'plaintext'
  return EXTENSION_LANGUAGES[lower.slice(dot + 1)] ?? 'plaintext'
}

/** A short label for the language shown in the status bar. */
export function languageLabel(language: LanguageId): string {
  return LANGUAGE_LABELS[language]
}

/** Groups a file into a visual icon category for the explorer and tabs. */
export function fileCategory(fileName: string): FileCategory {
  const lower = baseName(fileName).toLowerCase()
  const language = languageForFile(lower)
  if (language !== 'plaintext') return language

  const dot = lower.lastIndexOf('.')
  if (dot <= 0 || dot === lower.length - 1) return 'other'
  return CATEGORY_EXTENSIONS[lower.slice(dot + 1)] ?? 'other'
}

/* -------------------------------------------------------------------------- */
/* Filtering and quick open                                                    */
/* -------------------------------------------------------------------------- */

/**
 * Scores how well `query` matches `text` as an ordered subsequence.
 * Returns null when the query does not match. Higher is better.
 */
export function fuzzyMatch(text: string, query: string): number | null {
  const needle = query.trim().toLowerCase()
  if (needle.length === 0) return 0

  const haystack = text.toLowerCase()
  let score = 0
  let textIndex = 0
  let previousMatch = -2

  for (const char of needle) {
    if (char === ' ') continue
    const found = haystack.indexOf(char, textIndex)
    if (found === -1) return null

    score += 1
    if (found === previousMatch + 1) score += 2
    if (found === 0 || /[\s/_.-]/.test(haystack[found - 1] ?? '')) score += 2
    previousMatch = found
    textIndex = found + 1
  }

  return score
}

/**
 * Ranks file paths for quick open. Base-name matches win over folder matches.
 * Returns at most `limit` results.
 */
export function filterFilesByQuery(paths: string[], query: string, limit = 50): string[] {
  const trimmed = query.trim()
  if (trimmed.length === 0) {
    return [...paths].sort((left, right) => left.localeCompare(right)).slice(0, limit)
  }

  const scored: { path: string; score: number }[] = []
  for (const path of paths) {
    const nameScore = fuzzyMatch(baseName(path), trimmed)
    const pathScore = fuzzyMatch(path, trimmed)
    if (nameScore === null && pathScore === null) continue

    const best = Math.max(nameScore ?? -1, pathScore === null ? -1 : pathScore - 3)
    if (best >= 0) scored.push({ path, score: best })
  }

  scored.sort((left, right) => {
    if (right.score !== left.score) return right.score - left.score
    if (left.path.length !== right.path.length) return left.path.length - right.path.length
    return left.path.localeCompare(right.path)
  })

  return scored.slice(0, limit).map((item) => item.path)
}

/**
 * Case-insensitive substring filter for the explorer filter box. Matches on
 * the file name first, then on the rest of the path.
 */
export function filterFilePaths(paths: string[], query: string, limit = 200): string[] {
  const needle = query.trim().toLowerCase()
  if (needle.length === 0) return []

  const matches: { path: string; nameMatch: boolean }[] = []
  for (const path of paths) {
    if (baseName(path).toLowerCase().includes(needle)) {
      matches.push({ path, nameMatch: true })
    } else if (path.toLowerCase().includes(needle)) {
      matches.push({ path, nameMatch: false })
    }
  }

  matches.sort((left, right) => {
    if (left.nameMatch !== right.nameMatch) return left.nameMatch ? -1 : 1
    if (left.path.length !== right.path.length) return left.path.length - right.path.length
    return left.path.localeCompare(right.path)
  })

  return matches.slice(0, limit).map((item) => item.path)
}
