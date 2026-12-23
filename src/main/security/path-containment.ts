import path from 'node:path'

/**
 * Turns a Windows extended-length real path (`\\?\C:\...` or `\\?\UNC\...`)
 * into a normal path so it can be compared with another real path.
 * Paths on other platforms are returned unchanged.
 */
export function normalizeRealPath(target: string, platform: string = process.platform): string {
  if (platform !== 'win32') return target
  if (target.startsWith('\\\\?\\UNC\\')) return `\\\\${target.slice(8)}`
  if (target.startsWith('\\\\?\\')) return target.slice(4)
  return target
}

/**
 * True when `target` is `root` itself or a path inside `root`.
 * Uses `path.relative`, so `/root-a` never matches `/root`. On Windows the
 * relative check is case-insensitive, which handles drive-letter case.
 */
export function isContainedPath(
  root: string,
  target: string,
  pathImpl: Pick<typeof path, 'relative' | 'isAbsolute' | 'sep'> = path
): boolean {
  const rel = pathImpl.relative(root, target)
  if (rel === '') return true
  if (rel === '..') return false
  if (rel.startsWith(`..${pathImpl.sep}`) || rel.startsWith('../') || rel.startsWith('..\\')) return false
  if (pathImpl.isAbsolute(rel) || /^[a-zA-Z]:/.test(rel)) return false
  return true
}
