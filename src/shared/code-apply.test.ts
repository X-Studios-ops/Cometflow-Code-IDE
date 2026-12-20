import { describe, expect, it } from 'vitest'
import {
  createLineDiff,
  isApplyablePath,
  parseCodeFenceTarget,
  MAX_DIFF_CHARS
} from './code-apply'

describe('parseCodeFenceTarget', () => {
  it('reads the language when no file is named', () => {
    expect(parseCodeFenceTarget('ts')).toEqual({ language: 'ts', path: null })
    expect(parseCodeFenceTarget('')).toEqual({ language: null, path: null })
    expect(parseCodeFenceTarget('python')).toEqual({ language: 'python', path: null })
  })

  it('reads a path written after the language', () => {
    expect(parseCodeFenceTarget('ts src/app.ts')).toEqual({ language: 'ts', path: 'src/app.ts' })
    expect(parseCodeFenceTarget('python main.py')).toEqual({ language: 'python', path: 'main.py' })
    expect(parseCodeFenceTarget('tsx ./src/App.tsx')).toEqual({ language: 'tsx', path: 'src/App.tsx' })
  })

  it('reads title, file, path, and name attributes', () => {
    expect(parseCodeFenceTarget('ts title="src/app.ts"')).toEqual({ language: 'ts', path: 'src/app.ts' })
    expect(parseCodeFenceTarget("js title='my file.js'")).toEqual({ language: 'js', path: 'my file.js' })
    expect(parseCodeFenceTarget('json file=package.json')).toEqual({ language: 'json', path: 'package.json' })
    expect(parseCodeFenceTarget('py path: scripts/run.py')).toEqual({ language: 'py', path: 'scripts/run.py' })
    expect(parseCodeFenceTarget('css name=css/site.css')).toEqual({ language: 'css', path: 'css/site.css' })
  })

  it('accepts a bare relative path without a language', () => {
    expect(parseCodeFenceTarget('src/index.ts')).toEqual({ language: null, path: 'src/index.ts' })
    expect(parseCodeFenceTarget('README.md')).toEqual({ language: null, path: 'README.md' })
  })

  it('rejects paths that leave the folder or are not files', () => {
    expect(parseCodeFenceTarget('ts ../secret.ts').path).toBeNull()
    expect(parseCodeFenceTarget('ts src/../../secret.ts').path).toBeNull()
    expect(parseCodeFenceTarget('ts /etc/passwd').path).toBeNull()
    expect(parseCodeFenceTarget('ts C:\\Windows\\system.ini').path).toBeNull()
    expect(parseCodeFenceTarget('ts file:///etc/passwd').path).toBeNull()
    expect(parseCodeFenceTarget('bash').path).toBeNull()
  })

  it('strips trailing punctuation that Markdown may add', () => {
    expect(parseCodeFenceTarget('ts (src/app.ts)')).toEqual({ language: 'ts', path: 'src/app.ts' })
    expect(parseCodeFenceTarget('ts "src/app.ts";').path).toBe('src/app.ts')
  })
})

describe('isApplyablePath', () => {
  it('accepts plain relative paths', () => {
    expect(isApplyablePath('src/app.ts')).toBe(true)
    expect(isApplyablePath('main.py')).toBe(true)
    expect(isApplyablePath('a/b/c/d.json')).toBe(true)
  })

  it('rejects absolute, parent, and empty paths', () => {
    expect(isApplyablePath('')).toBe(false)
    expect(isApplyablePath('/abs/path.ts')).toBe(false)
    expect(isApplyablePath('C:/abs/path.ts')).toBe(false)
    expect(isApplyablePath('../up.ts')).toBe(false)
    expect(isApplyablePath('a/../b.ts')).toBe(false)
    expect(isApplyablePath('a//b.ts')).toBe(false)
    expect(isApplyablePath('a/./b.ts')).toBe(false)
    expect(isApplyablePath('a\0b.ts')).toBe(false)
  })
})

describe('createLineDiff', () => {
  it('returns no diff when the text is unchanged', () => {
    const result = createLineDiff('src/app.ts', 'one\ntwo\n', 'one\ntwo\n')
    expect(result).toEqual({ diff: '', additions: 0, deletions: 0, truncated: false })
  })

  it('describes a new file as added lines', () => {
    const result = createLineDiff('notes.md', null, '# Title\n\nHello\n')
    expect(result.diff).toBe(
      ['--- /dev/null', '+++ b/notes.md', '@@ -1,0 +1,3 @@', '+# Title', '+', '+Hello'].join('\n')
    )
    expect(result.additions).toBe(3)
    expect(result.deletions).toBe(0)
    expect(result.truncated).toBe(false)
  })

  it('shows a changed line as one deletion and one addition', () => {
    const result = createLineDiff('a.txt', 'one\ntwo\nthree\n', 'one\nTWO\nthree\n')
    expect(result.diff).toBe(
      ['--- a/a.txt', '+++ b/a.txt', '@@ -1,3 +1,3 @@', ' one', '-two', '+TWO', ' three'].join('\n')
    )
    expect(result.additions).toBe(1)
    expect(result.deletions).toBe(1)
  })

  it('groups distant changes into separate hunks with context', () => {
    const oldLines = Array.from({ length: 20 }, (_, index) => `line ${index + 1}`)
    const newLines = [...oldLines]
    newLines[0] = 'line 1 changed'
    newLines[19] = 'line 20 changed'
    const result = createLineDiff('big.txt', oldLines.join('\n') + '\n', newLines.join('\n') + '\n')
    const hunks = result.diff.split('\n').filter((line) => line.startsWith('@@'))
    expect(hunks).toEqual(['@@ -1,4 +1,4 @@', '@@ -17,4 +17,4 @@'])
    expect(result.additions).toBe(2)
    expect(result.deletions).toBe(2)
  })

  it('adds lines at the end without touching the earlier lines', () => {
    const result = createLineDiff('a.txt', 'one\n', 'one\ntwo\n')
    expect(result.diff).toBe(['--- a/a.txt', '+++ b/a.txt', '@@ -1 +1,2 @@', ' one', '+two'].join('\n'))
    expect(result.additions).toBe(1)
    expect(result.deletions).toBe(0)
  })

  it('deletes lines and reports the count', () => {
    const result = createLineDiff('a.txt', 'one\ntwo\nthree\n', 'one\nthree\n')
    expect(result.diff).toBe(['--- a/a.txt', '+++ b/a.txt', '@@ -1,3 +1,2 @@', ' one', '-two', ' three'].join('\n'))
    expect(result.additions).toBe(0)
    expect(result.deletions).toBe(1)
  })

  it('caps very large previews and says they are truncated', () => {
    const oldLines = Array.from({ length: 2000 }, (_, index) => `old ${index} ${'x'.repeat(120)}`)
    const newLines = Array.from({ length: 2000 }, (_, index) => `new ${index} ${'y'.repeat(120)}`)
    const result = createLineDiff('huge.txt', oldLines.join('\n'), newLines.join('\n'))
    expect(result.truncated).toBe(true)
    expect(result.diff.length).toBeLessThanOrEqual(MAX_DIFF_CHARS)
    expect(result.additions).toBe(2000)
    expect(result.deletions).toBe(2000)
  })
})
