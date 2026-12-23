import { posix, win32 } from 'node:path'
import { pathToFileURL } from 'node:url'
import { filePathToLspUri } from '@shared/lsp'

/** Collapses repeated path slashes in a file URI without touching the scheme. */
export function normalizeFileUri(uri: string): string {
  const parsed = new URL(uri)
  if (parsed.protocol !== 'file:') throw new Error('Only file URIs are supported.')
  const normalizedPath = parsed.pathname.replace(/\/{2,}/g, '/')
  if (normalizedPath !== parsed.pathname) parsed.pathname = normalizedPath
  return parsed.href
}

/**
 * Converts a filesystem path to a file URI. Native paths use Node's
 * pathToFileURL(). Windows-shaped paths on another platform use the shared
 * URL-based conversion so tests run the same expectations on every OS.
 */
export function filesystemPathToUri(filePath: string, platform: NodeJS.Platform = process.platform): string {
  if (platform !== process.platform) return filePathToLspUri(filePath)
  const pathApi = platform === 'win32' ? win32 : posix
  return normalizeFileUri(pathToFileURL(pathApi.resolve(filePath)).href)
}
