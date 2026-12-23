import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { isContainedPath, normalizeRealPath } from './path-containment'

describe('normalizeRealPath', () => {
  it('strips the Windows extended-length prefix from drive paths', () => {
    expect(normalizeRealPath('\\\\?\\C:\\Root\\file.txt', 'win32')).toBe('C:\\Root\\file.txt')
  })

  it('strips the Windows extended-length prefix from UNC paths', () => {
    expect(normalizeRealPath('\\\\?\\UNC\\server\\share\\file.txt', 'win32')).toBe(
      '\\\\server\\share\\file.txt'
    )
  })

  it('leaves ordinary and non-Windows paths unchanged', () => {
    expect(normalizeRealPath('C:\\Root\\file.txt', 'win32')).toBe('C:\\Root\\file.txt')
    expect(normalizeRealPath('/tmp/root/file.txt', 'linux')).toBe('/tmp/root/file.txt')
  })
})

describe('isContainedPath', () => {
  it('accepts the root itself and files inside it', () => {
    expect(isContainedPath('/root', '/root')).toBe(true)
    expect(isContainedPath('/root', '/root/a/b.txt')).toBe(true)
  })

  it('refuses a sibling with a shared name prefix', () => {
    expect(isContainedPath('/root', '/root-a/secret.txt')).toBe(false)
  })

  it('refuses parent traversal and outside paths', () => {
    expect(isContainedPath('/root', '/root/../secret.txt')).toBe(false)
    expect(isContainedPath('/root', '/etc/passwd')).toBe(false)
  })

  it('checks Windows paths case-insensitively and refuses a sibling prefix', () => {
    expect(isContainedPath('C:\\Root', 'c:\\root\\file.txt', path.win32)).toBe(true)
    expect(isContainedPath('c:\\root', 'C:\\Root\\file.txt', path.win32)).toBe(true)
    expect(isContainedPath('C:\\Root', 'C:\\Root-a\\secret.txt', path.win32)).toBe(false)
    expect(isContainedPath('C:\\Root', 'D:\\Root\\file.txt', path.win32)).toBe(false)
    expect(isContainedPath('C:\\Root', 'C:\\Root\\..\\secret.txt', path.win32)).toBe(false)
  })
})
