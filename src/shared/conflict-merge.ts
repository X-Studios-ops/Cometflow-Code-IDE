export type ConflictChoice = 'ours' | 'theirs' | 'both'

export interface ConflictHunk {
  before: string
  ours: string
  theirs: string
}

export function parseConflictHunks(text: string): ConflictHunk[] {
  const lines = text.split(/\r?\n/)
  const hunks: ConflictHunk[] = []
  let i = 0
  let before: string[] = []
  while (i < lines.length) {
    const line = lines[i] ?? ''
    if (line === '<<<<<<< HEAD' || line.startsWith('<<<<<<<')) {
      const oursLines: string[] = []
      i++
      while (i < lines.length && (lines[i] ?? '') !== '=======') { oursLines.push(lines[i] ?? ''); i++ }
      i++
      const theirsLines: string[] = []
      while (i < lines.length && !(lines[i] ?? '').startsWith('>>>>>>>')) { theirsLines.push(lines[i] ?? ''); i++ }
      i++
      hunks.push({ before: before.join('\n'), ours: oursLines.join('\n'), theirs: theirsLines.join('\n') })
      before = []
    } else {
      before.push(lines[i] ?? '')
      i++
    }
  }
  if (before.length && hunks.length) {
    const last = hunks[hunks.length - 1]
    if (last) last.before += (last.before ? '\n' : '') + before.join('\n')
  }
  return hunks
}

export function resolveConflictHunk(hunk: ConflictHunk, choice: ConflictChoice): string {
  if (choice === 'ours') return hunk.ours
  if (choice === 'theirs') return hunk.theirs
  return `${hunk.ours}\n${hunk.theirs}`
}

export function resolveConflictFile(text: string, choices: ConflictChoice[]): string {
  const lines = text.split(/\r?\n/)
  const output: string[] = []
  let hunkIndex = 0
  let i = 0
  while (i < lines.length) {
    const current = lines[i] ?? ''
    if (current.startsWith('<<<<<<<')) {
      const oursLines: string[] = []
      i++
      while (i < lines.length && (lines[i] ?? '') !== '=======') { oursLines.push(lines[i] ?? ''); i++ }
      i++
      const theirsLines: string[] = []
      while (i < lines.length && !(lines[i] ?? '').startsWith('>>>>>>>')) { theirsLines.push(lines[i] ?? ''); i++ }
      i++
      const choice = choices[hunkIndex] ?? 'ours'
      const hunk: ConflictHunk = { before: '', ours: oursLines.join('\n'), theirs: theirsLines.join('\n') }
      output.push(resolveConflictHunk(hunk, choice))
      hunkIndex++
    } else {
      output.push(lines[i] ?? '')
      i++
    }
  }
  return output.join('\n')
}

export function mergeHunk(ours: string, theirs: string, choice: ConflictChoice): string {
  return resolveConflictHunk({ before: '', ours, theirs }, choice)
}