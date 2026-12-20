/**
 * Pure helpers for applying AI code to a file: reading a target file path out
 * of a Markdown code-fence info string, and building a line diff preview.
 * No Node or DOM imports, so the main process, the renderer, and tests share it.
 */

export interface CodeFenceTarget {
  /** Language label from the fence, for example `ts`. */
  language: string | null
  /** Normalized relative file path, or null when the fence names no safe file. */
  path: string | null
}

export interface DiffLine {
  type: 'context' | 'add' | 'del'
  text: string
}

export interface DiffHunk {
  oldStart: number
  oldCount: number
  newStart: number
  newCount: number
  lines: DiffLine[]
}

export interface LineDiffResult {
  diff: string
  additions: number
  deletions: number
  truncated: boolean
}

export interface ApplyPreview {
  path: string
  exists: boolean
  additions: number
  deletions: number
  /** Unified-style diff text, or '' when the file is already identical. */
  diff: string
  truncated: boolean
}

export const MAX_DIFF_LINES = 1500
export const MAX_DIFF_CHARS = 200_000
export const DIFF_CONTEXT_LINES = 3
export const MAX_APPLY_PATH_LENGTH = 300

const TARGET_KEYS = new Set(['title', 'file', 'path', 'filename', 'name'])
const LANGUAGE_TOKEN = /^[A-Za-z0-9_+#.-]+$/

/** True when the path is a plain relative path that stays inside the open folder. */
export function isApplyablePath(raw: string): boolean {
  if (typeof raw !== 'string') return false
  const value = raw.replace(/\\/g, '/').trim()
  if (value.length === 0 || value.length > MAX_APPLY_PATH_LENGTH) return false
  if (value.startsWith('/') || /^[A-Za-z]:/.test(value) || value.includes('\0')) return false
  if (/^[a-z][a-z0-9+.-]*:/i.test(value)) return false
  const parts = value.split('/')
  return parts.every((part) => part.length > 0 && part !== '.' && part !== '..')
}

function cleanPathToken(raw: string): string | null {
  let value = raw.trim()
  for (let round = 0; round < 3; round += 1) {
    value = value
      .replace(/^[`'"(]+/, '')
      .replace(/[`'"),;]+$/, '')
      .trim()
  }
  if (value.startsWith('./')) value = value.slice(2)
  if (value.length === 0) return null
  if (!isApplyablePath(value)) return null
  // A bare word like `typescript` is a label, not a file. Require a separator or an extension.
  if (!value.includes('/') && !/\.[A-Za-z0-9]{1,12}$/.test(value)) return null
  return value
}

/**
 * Reads a file path from a fenced code block's info string. Accepted shapes:
 * `ts title="src/app.ts"`, `ts file=src/app.ts`, `ts path: src/app.ts`, or
 * `ts src/app.ts`. Returns `path: null` when the fence names no safe path.
 */
export function parseCodeFenceTarget(info: string): CodeFenceTarget {
  const tokens = info.trim().split(/\s+/).filter((token) => token.length > 0)
  if (tokens.length === 0) return { language: null, path: null }

  let language: string | null = null
  let rest = tokens
  const first = tokens[0] ?? ''
  if (LANGUAGE_TOKEN.test(first) && !first.includes('=') && !first.includes(':') && !first.includes('/')) {
    // `ts` or `typescript` is the language unless it clearly looks like a file.
    if (!/\.[A-Za-z0-9]{1,12}$/.test(first)) {
      language = first.toLowerCase()
      rest = tokens.slice(1)
    }
  }

  // Rejoin so `title="my file.ts"` and `path: src/a b.ts` survive as one unit.
  const joined = rest.join(' ')
  const keyed = /(?:^|\s)(title|file|path|filename|name)\s*[=:]\s*("[^"]+"|'[^']+'|`[^`]+`|\S+)/gi
  let keyedMatch = keyed.exec(joined)
  while (keyedMatch !== null) {
    const key = (keyedMatch[1] ?? '').toLowerCase()
    const value = keyedMatch[2] ?? ''
    if (TARGET_KEYS.has(key)) {
      const path = cleanPathToken(value)
      if (path) return { language, path }
    }
    keyedMatch = keyed.exec(joined)
  }

  for (const token of rest) {
    if (token.includes('=')) continue
    const path = cleanPathToken(token)
    if (path) return { language, path }
  }

  return { language, path: null }
}

function splitLines(text: string): string[] {
  if (text.length === 0) return []
  const lines = text.split('\n')
  if (lines[lines.length - 1] === '') lines.pop()
  return lines
}

/** Longest-common-subsequence diff for two lists of lines. */
function diffLines(oldLines: string[], newLines: string[]): DiffLine[] {
  const oldCount = oldLines.length
  const newCount = newLines.length

  // table[i][j] = LCS length of oldLines[i..] and newLines[j..]
  const width = newCount + 1
  const table = new Uint32Array((oldCount + 1) * width)
  for (let i = oldCount - 1; i >= 0; i -= 1) {
    for (let j = newCount - 1; j >= 0; j -= 1) {
      const cell =
        oldLines[i] === newLines[j]
          ? (table[(i + 1) * width + (j + 1)] ?? 0) + 1
          : Math.max(table[(i + 1) * width + j] ?? 0, table[i * width + (j + 1)] ?? 0)
      table[i * width + j] = cell
    }
  }

  const ops: DiffLine[] = []
  let i = 0
  let j = 0
  while (i < oldCount && j < newCount) {
    if (oldLines[i] === newLines[j]) {
      ops.push({ type: 'context', text: oldLines[i] ?? '' })
      i += 1
      j += 1
    } else if ((table[(i + 1) * width + j] ?? 0) >= (table[i * width + (j + 1)] ?? 0)) {
      ops.push({ type: 'del', text: oldLines[i] ?? '' })
      i += 1
    } else {
      ops.push({ type: 'add', text: newLines[j] ?? '' })
      j += 1
    }
  }
  while (i < oldCount) {
    ops.push({ type: 'del', text: oldLines[i] ?? '' })
    i += 1
  }
  while (j < newCount) {
    ops.push({ type: 'add', text: newLines[j] ?? '' })
    j += 1
  }
  return ops
}

/** Groups a flat op list into unified-diff hunks with context lines. */
export function buildHunks(ops: DiffLine[], context: number = DIFF_CONTEXT_LINES): DiffHunk[] {
  const changed: number[] = []
  for (let index = 0; index < ops.length; index += 1) {
    if (ops[index]?.type !== 'context') changed.push(index)
  }
  if (changed.length === 0) return []

  const ranges: [number, number][] = []
  for (const index of changed) {
    const start = Math.max(0, index - context)
    const end = Math.min(ops.length - 1, index + context)
    const last = ranges[ranges.length - 1]
    if (last && start <= last[1] + 1) {
      last[1] = Math.max(last[1], end)
    } else {
      ranges.push([start, end])
    }
  }

  // Line numbers of each op in the old and new file.
  const oldAt: number[] = []
  const newAt: number[] = []
  let oldLine = 1
  let newLine = 1
  for (const op of ops) {
    oldAt.push(oldLine)
    newAt.push(newLine)
    if (op.type !== 'add') oldLine += 1
    if (op.type !== 'del') newLine += 1
  }

  return ranges.map(([start, end]) => {
    const lines = ops.slice(start, end + 1)
    const oldCount = lines.filter((line) => line.type !== 'add').length
    const newCount = lines.filter((line) => line.type !== 'del').length
    return {
      oldStart: oldAt[start] ?? 1,
      oldCount,
      newStart: newAt[start] ?? 1,
      newCount,
      lines
    }
  })
}

function formatHunkRange(start: number, count: number): string {
  return count === 1 ? `${start}` : `${start},${count}`
}

/** Builds a unified-style diff for a file change, as used in the Apply preview. */
export function createLineDiff(
  path: string,
  oldText: string | null,
  newText: string
): LineDiffResult {
  const oldLines = oldText === null ? [] : splitLines(oldText)
  const newLines = splitLines(newText)

  if (oldText !== null && oldText === newText) {
    return { diff: '', additions: 0, deletions: 0, truncated: false }
  }

  const headerOld = oldText === null ? '/dev/null' : `a/${path}`
  const headerNew = `b/${path}`

  const tooBig = oldLines.length > MAX_DIFF_LINES || newLines.length > MAX_DIFF_LINES
  if (tooBig) {
    const lines: string[] = [`--- ${headerOld}`, `+++ ${headerNew}`, `@@ -1,${oldLines.length} +1,${newLines.length} @@`]
    for (const line of oldLines) lines.push(`-${line}`)
    for (const line of newLines) lines.push(`+${line}`)
    let diff = lines.join('\n')
    let truncated = false
    if (diff.length > MAX_DIFF_CHARS) {
      diff = diff.slice(0, MAX_DIFF_CHARS)
      truncated = true
    }
    return { diff, additions: newLines.length, deletions: oldLines.length, truncated }
  }

  const ops =
    oldText === null
      ? newLines.map((text): DiffLine => ({ type: 'add', text }))
      : diffLines(oldLines, newLines)
  const additions = ops.filter((op) => op.type === 'add').length
  const deletions = ops.filter((op) => op.type === 'del').length
  const hunks = buildHunks(ops)

  const output: string[] = [`--- ${headerOld}`, `+++ ${headerNew}`]
  for (const hunk of hunks) {
    output.push(
      `@@ -${formatHunkRange(hunk.oldStart, hunk.oldCount)} +${formatHunkRange(hunk.newStart, hunk.newCount)} @@`
    )
    for (const line of hunk.lines) {
      const prefix = line.type === 'add' ? '+' : line.type === 'del' ? '-' : ' '
      output.push(`${prefix}${line.text}`)
    }
  }

  let diff = output.join('\n')
  let truncated = false
  if (diff.length > MAX_DIFF_CHARS) {
    diff = diff.slice(0, MAX_DIFF_CHARS)
    truncated = true
  }
  return { diff, additions, deletions, truncated }
}
