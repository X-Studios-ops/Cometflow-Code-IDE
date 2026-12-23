import { describe, expect, it } from 'vitest'
import { pathToFileURL } from 'node:url'
import { filesystemPathToUri, normalizeFileUri } from './file-uri'

describe('filesystemPathToUri', () => {
  it('converts a POSIX path', () => {
    expect(filesystemPathToUri('/home/user/app.ts', 'linux')).toBe('file:///home/user/app.ts')
  })

  it('converts a Windows drive path with spaces and a #', () => {
    expect(filesystemPathToUri('C:\\Users\\Ann Lee\\proj#1\\app.ts', 'win32')).toBe(
      'file:///C:/Users/Ann%20Lee/proj%231/app.ts'
    )
  })

  it('converts a UNC path with spaces and a #', () => {
    expect(filesystemPathToUri('\\\\fileserver\\share\\proj name\\app#1.ts', 'win32')).toBe(
      'file://fileserver/share/proj%20name/app%231.ts'
    )
  })

  it('normalizes double slashes and dot segments', () => {
    expect(normalizeFileUri('file:///home//user/./app.ts')).toBe('file:///home/user/app.ts')
    expect(filesystemPathToUri('/home//user/./app.ts', 'linux')).toBe('file:///home/user/app.ts')
  })

  it('matches Node pathToFileURL for native paths', () => {
    const nativePath =
      process.platform === 'win32' ? 'C:\\Users\\Ann Lee\\proj#1\\app.ts' : '/home/user/Ann Lee#1/app.ts'
    expect(filesystemPathToUri(nativePath)).toBe(pathToFileURL(nativePath).href)
  })
})
