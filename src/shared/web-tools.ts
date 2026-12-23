import * as yaml from 'js-yaml'

export interface ValidationResult {
  ok: boolean
  error: string | null
  line: number | null
}

export function validateJson(text: string): ValidationResult {
  try {
    JSON.parse(text)
    return { ok: true, error: null, line: null }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    const lineMatch = message.match(/position (\d+)/)
    return { ok: false, error: message, line: lineMatch ? Number(lineMatch[1]) : null }
  }
}

export function validateYaml(text: string): ValidationResult {
  try {
    yaml.load(text)
    return { ok: true, error: null, line: null }
  } catch (error) {
    const anyError = error as { message?: string; mark?: { line?: number } }
    return {
      ok: false,
      error: anyError.message ?? String(error),
      line: typeof anyError.mark?.line === 'number' ? anyError.mark.line + 1 : null
    }
  }
}

export function substituteVariables(template: string, variables: Record<string, string>): string {
  return template.replace(/\{\{([^}]+)\}\}/g, (_match, key: string) => variables[key.trim()] ?? '')
}

export function detectDevServerCommand(packageJson: string): { name: string; command: string } | null {
  try {
    const parsed = JSON.parse(packageJson) as { scripts?: Record<string, string> }
    const scripts = parsed.scripts ?? {}
    for (const name of ['dev', 'start', 'preview', 'serve']) {
      if (typeof scripts[name] === 'string' && scripts[name].trim().length > 0) {
        return { name, command: scripts[name] }
      }
    }
    return null
  } catch {
    return null
  }
}

export function detectPreviewUrl(text: string): string | null {
  const match = text.match(/https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?[^\s]*/i)
  return match ? match[0].replace(/[.,;]+$/, '') : null
}

export function classifySql(statement: string): 'read' | 'write' {
  const trimmed = statement.trim().replace(/^--+.*$/gm, '').trim()
  const first = trimmed.split(/\s+/)[0]?.toLowerCase() ?? ''
  if (['select', 'with', 'pragma', 'explain', 'show'].includes(first)) return 'read'
  return 'write'
}

export interface SavedRequest {
  id: string
  method: string
  url: string
  headers: Record<string, string>
  body: string
}

export function serializeRequestHistory(requests: SavedRequest[]): string {
  return JSON.stringify(requests)
}

export function parseRequestHistory(text: string): SavedRequest[] {
  try {
    const parsed = JSON.parse(text)
    return Array.isArray(parsed) ? parsed as SavedRequest[] : []
  } catch {
    return []
  }
}

export interface ApiCollectionFolder {
  name: string
  requests: SavedRequest[]
}

export interface ApiCollection {
  name: string
  folders: ApiCollectionFolder[]
}

export function serializeApiCollections(collections: ApiCollection[]): string {
  return JSON.stringify(collections)
}

export function parseApiCollections(text: string): ApiCollection[] {
  try {
    const parsed = JSON.parse(text)
    return Array.isArray(parsed) ? parsed as ApiCollection[] : []
  } catch {
    return []
  }
}

export function capHistory<T>(history: T[], max: number): T[] {
  if (history.length <= max) return history
  return history.slice(history.length - max)
}

export function formatWebSocketFrame(direction: 'sent' | 'received', data: string, timestamp: number): string {
  const label = direction === 'sent' ? '->' : '<-'
  return `${new Date(timestamp).toISOString()} ${label} ${data}`
}

export function maskSecret(value: string): string {
  if (value.length <= 4) return '****'
  return `${value.slice(0, 2)}****${value.slice(-2)}`
}

export interface ReloadScheduler {
  schedule: () => void
  cancel: () => void
}

export function createReloadScheduler(reload: () => void, delay = 300): ReloadScheduler {
  let timer: ReturnType<typeof setTimeout> | null = null
  return {
    schedule() {
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => {
        timer = null
        reload()
      }, delay)
    },
    cancel() {
      if (timer) {
        clearTimeout(timer)
        timer = null
      }
    }
  }
}

export const createDebouncedReload = createReloadScheduler
export const createReloadDebouncer = createReloadScheduler
export const debounceReload = createReloadScheduler

export function debounce<T extends (...args: unknown[]) => void>(fn: T, wait = 300): T & { cancel: () => void } {
  let timer: ReturnType<typeof setTimeout> | null = null
  const debounced = (...args: Parameters<T>) => {
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => {
      timer = null
      fn(...args)
    }, wait)
  }
  const result = debounced as T & { cancel: () => void }
  result.cancel = () => {
    if (timer) {
      clearTimeout(timer)
      timer = null
    }
  }
  return result
}

export function formatPreviewUrl(url: string): string {
  if (!url || !url.trim()) return ''
  const trimmed = url.trim()
  if (trimmed.toLowerCase().startsWith('data:')) return 'data page'
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol === 'file:') {
      const segments = parsed.pathname.split('/').filter(Boolean)
      if (segments.length === 0) return 'file'
      const last = segments[segments.length - 1]
      if (!last) return 'file'
      try {
        return decodeURIComponent(last)
      } catch {
        return last
      }
    }
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      const defaultPort = parsed.protocol === 'https:' ? '443' : '80'
      const host = parsed.hostname
      const port = parsed.port
      if (port && port !== defaultPort) return `${host}:${port}`
      return host
    }
    return parsed.hostname || trimmed
  } catch {
    return trimmed
  }
}


export {
  sanitizePreviewTarget,
  normalizePreviewTarget,
  parsePreviewTarget,
  isPreviewTargetMissing,
  isPreviewTargetStale,
  shouldClearPreviewTarget,
  isStalePreviewTarget,
  savePreviewTarget,
  clearPreviewTarget,
  restorePreviewTarget
} from './editor'
export type { PreviewTarget } from './contracts'

export function detectLiteralToken(text: string): boolean {
  return /bearer\s+[A-Za-z0-9._-]{8,}/i.test(text) || /token["']?\s*[:=]\s*["']?[A-Za-z0-9._-]{8,}/i.test(text)
}
