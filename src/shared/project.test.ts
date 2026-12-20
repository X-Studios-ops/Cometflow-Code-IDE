import { describe, expect, it } from 'vitest'
import {
  IGNORED_FOLDER_NAMES,
  MAX_EDITABLE_FILE_BYTES,
  baseName,
  bytesLookBinary,
  fileCategory,
  fileGuardMessage,
  filterFilePaths,
  filterFilesByQuery,
  formatFileSize,
  fuzzyMatch,
  isEditableFileSize,
  isIgnoredFolderName,
  isSameOrInside,
  joinRelative,
  languageForFile,
  languageLabel,
  normalizeRelativePath,
  parentDirectory,
  shouldShowEntry,
  validateEntryName
} from './project'

describe('relative path helpers', () => {
  it('normalizes separators, dots, and duplicate slashes', () => {
    expect(normalizeRelativePath('src\\renderer\\app.tsx')).toBe('src/renderer/app.tsx')
    expect(normalizeRelativePath('./src//main/./index.ts')).toBe('src/main/index.ts')
    expect(normalizeRelativePath('')).toBe('')
    expect(normalizeRelativePath('/')).toBe('')
  })

  it('clamps parent segments so a path cannot climb past the root', () => {
    expect(normalizeRelativePath('../../etc/passwd')).toBe('etc/passwd')
    expect(normalizeRelativePath('src/../package.json')).toBe('package.json')
  })

  it('returns the folder part of a path', () => {
    expect(parentDirectory('src/main/index.ts')).toBe('src/main')
    expect(parentDirectory('README.md')).toBe('')
    expect(parentDirectory('a/b/c')).toBe('a/b')
  })

  it('returns the file or folder name', () => {
    expect(baseName('src/main/index.ts')).toBe('index.ts')
    expect(baseName('README.md')).toBe('README.md')
    expect(baseName('folder/')).toBe('folder')
  })

  it('joins a folder and an entry name', () => {
    expect(joinRelative('', 'index.ts')).toBe('index.ts')
    expect(joinRelative('src/main', 'index.ts')).toBe('src/main/index.ts')
    expect(joinRelative('src/main/', 'index.ts')).toBe('src/main/index.ts')
  })

  it('checks whether a path is inside a folder', () => {
    expect(isSameOrInside('src/main/index.ts', 'src')).toBe(true)
    expect(isSameOrInside('src', 'src')).toBe(true)
    expect(isSameOrInside('src-extra/file.ts', 'src')).toBe(false)
    expect(isSameOrInside('anything', '')).toBe(true)
  })
})

describe('validateEntryName', () => {
  it('accepts normal file and folder names', () => {
    expect(validateEntryName('index.ts')).toBeNull()
    expect(validateEntryName('README.md')).toBeNull()
    expect(validateEntryName('.gitignore')).toBeNull()
    expect(validateEntryName('my notes.txt')).toBeNull()
  })

  it('rejects empty names and path separators', () => {
    expect(validateEntryName('')).not.toBeNull()
    expect(validateEntryName('   ')).not.toBeNull()
    expect(validateEntryName('src/index.ts')).not.toBeNull()
    expect(validateEntryName('src\\index.ts')).not.toBeNull()
  })

  it('rejects characters Windows does not allow', () => {
    for (const bad of ['a:b', 'a*b', 'a?b', 'a"b', 'a<b', 'a>b', 'a|b']) {
      expect(validateEntryName(bad)).not.toBeNull()
    }
  })

  it('trims surrounding spaces before checking', () => {
    expect(validateEntryName('  notes.md  ')).toBeNull()
  })

  it('rejects dot names, trailing dots, and reserved device names', () => {
    expect(validateEntryName('.')).not.toBeNull()
    expect(validateEntryName('..')).not.toBeNull()
    expect(validateEntryName('name.')).not.toBeNull()
    expect(validateEntryName('CON')).not.toBeNull()
    expect(validateEntryName('nul.txt')).not.toBeNull()
    expect(validateEntryName('com1')).not.toBeNull()
  })

  it('rejects names longer than 255 characters', () => {
    expect(validateEntryName('a'.repeat(256))).not.toBeNull()
    expect(validateEntryName('a'.repeat(255))).toBeNull()
  })
})

describe('ignore rules', () => {
  it('ignores the noisy folders by default', () => {
    expect(IGNORED_FOLDER_NAMES).toEqual(['node_modules', '.git', 'dist', 'build'])
    expect(isIgnoredFolderName('node_modules')).toBe(true)
    expect(isIgnoredFolderName('.git')).toBe(true)
    expect(isIgnoredFolderName('DIST')).toBe(true)
    expect(isIgnoredFolderName('Build')).toBe(true)
    expect(isIgnoredFolderName('src')).toBe(false)
    expect(isIgnoredFolderName('builder')).toBe(false)
  })

  it('hides ignored folders unless the setting is on, and never hides files', () => {
    const ignoredDir = { name: 'node_modules', kind: 'directory' as const }
    const normalDir = { name: 'src', kind: 'directory' as const }
    const file = { name: 'dist', kind: 'file' as const }

    expect(shouldShowEntry(ignoredDir, false)).toBe(false)
    expect(shouldShowEntry(normalDir, false)).toBe(true)
    expect(shouldShowEntry(ignoredDir, true)).toBe(true)
    expect(shouldShowEntry(file, false)).toBe(true)
  })
})

describe('file guards', () => {
  it('treats empty and plain text as text', () => {
    expect(bytesLookBinary(new Uint8Array())).toBe(false)
    expect(bytesLookBinary(new TextEncoder().encode('const x = 1\n\treturn x\n'))).toBe(false)
    expect(bytesLookBinary(new TextEncoder().encode('héllo wörld – ünïcode\n'))).toBe(false)
  })

  it('detects a NUL byte as binary', () => {
    expect(bytesLookBinary(new Uint8Array([0x50, 0x4b, 0x00, 0x01, 0x02]))).toBe(true)
  })

  it('detects many control characters as binary', () => {
    const bytes = new Uint8Array(20)
    for (let index = 0; index < bytes.length; index += 1) bytes[index] = 1
    expect(bytesLookBinary(bytes)).toBe(true)
  })

  it('allows file sizes up to the limit and rejects larger ones', () => {
    expect(isEditableFileSize(0)).toBe(true)
    expect(isEditableFileSize(MAX_EDITABLE_FILE_BYTES)).toBe(true)
    expect(isEditableFileSize(MAX_EDITABLE_FILE_BYTES + 1)).toBe(false)
    expect(isEditableFileSize(Number.NaN)).toBe(false)
  })

  it('builds clear messages for large and binary files', () => {
    const large = fileGuardMessage('big.log', 'too-large', MAX_EDITABLE_FILE_BYTES + 500_000)
    expect(large).toContain('"big.log"')
    expect(large).toContain('larger than')

    const binary = fileGuardMessage('photo.png', 'binary', 120_000)
    expect(binary).toContain('"photo.png"')
    expect(binary).toContain('binary file')
  })

  it('formats file sizes for the status bar', () => {
    expect(formatFileSize(0)).toBe('0 B')
    expect(formatFileSize(512)).toBe('512 B')
    expect(formatFileSize(1024)).toBe('1.0 KB')
    expect(formatFileSize(126_825_981)).toBe('121 MB')
  })
})

describe('language detection', () => {
  it('maps supported extensions to Monaco language IDs', () => {
    expect(languageForFile('app.ts')).toBe('typescript')
    expect(languageForFile('App.tsx')).toBe('typescript')
    expect(languageForFile('index.mjs')).toBe('javascript')
    expect(languageForFile('page.jsx')).toBe('javascript')
    expect(languageForFile('index.html')).toBe('html')
    expect(languageForFile('styles.css')).toBe('css')
    expect(languageForFile('package.json')).toBe('json')
    expect(languageForFile('README.md')).toBe('markdown')
    expect(languageForFile('script.py')).toBe('python')
    expect(languageForFile('deploy.sh')).toBe('shell')
  })

  it('handles shell dotfiles and unknown files', () => {
    expect(languageForFile('.bashrc')).toBe('shell')
    expect(languageForFile('.zshrc')).toBe('shell')
    expect(languageForFile('.gitignore')).toBe('plaintext')
    expect(languageForFile('Makefile')).toBe('plaintext')
    expect(languageForFile('archive.unknown')).toBe('plaintext')
    expect(languageLabel('typescript')).toBe('TypeScript')
    expect(languageLabel('plaintext')).toBe('Plain text')
  })

  it('groups files into icon categories', () => {
    expect(fileCategory('app.ts')).toBe('typescript')
    expect(fileCategory('logo.png')).toBe('image')
    expect(fileCategory('bundle.zip')).toBe('archive')
    expect(fileCategory('notes.txt')).toBe('text')
    expect(fileCategory('LICENSE')).toBe('other')
  })
})

describe('quick open and filter matching', () => {
  const files = [
    'src/main/index.ts',
    'src/renderer/index.html',
    'src/shared/project.ts',
    'README.md',
    'docs/setup.md'
  ]

  it('matches fuzzy subsequences and rejects non-matches', () => {
    expect(fuzzyMatch('index.ts', 'idx')).not.toBeNull()
    expect(fuzzyMatch('index.ts', 'zzz')).toBeNull()
    expect(fuzzyMatch('index.ts', '')).toBe(0)
  })

  it('ranks base-name matches above folder matches', () => {
    const results = filterFilesByQuery(files, 'project')
    expect(results[0]).toBe('src/shared/project.ts')

    const readme = filterFilesByQuery(files, 'readme')
    expect(readme).toEqual(['README.md'])
  })

  it('respects the limit and sorts alphabetically for an empty query', () => {
    expect(filterFilesByQuery(files, '', 2)).toEqual(['docs/setup.md', 'README.md'])
    expect(filterFilesByQuery(files, 'zzz')).toEqual([])
    expect(filterFilesByQuery(files, 'index', 1)).toHaveLength(1)
  })

  it('filters paths by substring with name matches first', () => {
    expect(filterFilePaths(files, '')).toEqual([])
    const matches = filterFilePaths(files, 'index')
    expect(matches).toContain('src/main/index.ts')
    expect(matches).toContain('src/renderer/index.html')
    expect(matches).not.toContain('README.md')

    const srcMatches = filterFilePaths(files, 'src/')
    expect(srcMatches.length).toBe(3)
  })
})
