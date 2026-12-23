export type ApiHttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'HEAD'

export interface ApiHttpRequest {
  method: string
  url: string
  headers?: Record<string, string>
  body?: string
}

export interface ApiHttpResponse {
  status: number
  statusText: string
  body: string
  headers: Record<string, string>
  timeMs: number
}

export type ApiWsEvent =
  | { socketId: string; type: 'open' }
  | { socketId: string; type: 'message'; data: string }
  | { socketId: string; type: 'error'; message: string }
  | { socketId: string; type: 'close'; code: number; reason: string }

/**
 * Explicit host allowlist for the API tester and WebSocket panel. The renderer
 * has no network access (CSP connect-src 'none'); requests go through the main
 * process, which accepts only these exact host names. No wildcards.
 */
export const API_ALLOWED_HOSTS: readonly string[] = [
  'api.example.com',
  'example.com',
  'api.github.com',
  'httpbin.org',
  'jsonplaceholder.typicode.com',
  'ws.postman-echo.com',
  'localhost',
  '127.0.0.1'
]

export const API_HTTP_METHODS: readonly ApiHttpMethod[] = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD']
export const API_MAX_URL_LENGTH = 2048
export const API_MAX_REQUEST_BODY_BYTES = 1_000_000
export const API_MAX_RESPONSE_BYTES = 5_000_000
export const API_MAX_HEADER_COUNT = 50
export const API_MAX_HEADER_NAME_LENGTH = 100
export const API_MAX_HEADER_VALUE_LENGTH = 4096
export const API_MAX_SOCKET_MESSAGE_BYTES = 1_000_000
export const API_MAX_SOCKETS = 8
export const API_REQUEST_TIMEOUT_MS = 30_000
export const API_SOCKET_CONNECT_TIMEOUT_MS = 10_000

const FORBIDDEN_HEADERS = new Set([
  'host',
  'connection',
  'content-length',
  'transfer-encoding',
  'upgrade',
  'keep-alive',
  'proxy-connection',
  'proxy-authorization',
  'te',
  'trailer'
])
const HEADER_NAME_PATTERN = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/
const HOSTNAME_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/

function byteLength(text: string): number {
  return new TextEncoder().encode(text).byteLength
}

/**
 * Trims, lowercases, and validates host names. Wildcards, ports, paths,
 * schemes, and invalid names are dropped so the list stays an explicit set of
 * exact hosts.
 */
export function normalizeAllowedHosts(entries: readonly string[]): string[] {
  const hosts = new Set<string>()
  for (const raw of entries) {
    if (typeof raw !== 'string') continue
    const host = raw.trim().toLowerCase()
    if (host.length === 0 || host.length > 253) continue
    if (!HOSTNAME_PATTERN.test(host)) continue
    hosts.add(host)
  }
  return [...hosts]
}

function isLoopbackHost(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]'
}

export function validateApiUrl(
  rawUrl: unknown,
  allowedHosts: readonly string[],
  kind: 'http' | 'websocket'
): URL {
  if (typeof rawUrl !== 'string') throw new Error('The request URL is not valid.')
  const trimmed = rawUrl.trim()
  if (trimmed.length === 0 || trimmed.length > API_MAX_URL_LENGTH) {
    throw new Error('The request URL is not valid.')
  }

  let url: URL
  try {
    url = new URL(trimmed)
  } catch {
    throw new Error('The request URL is not valid.')
  }

  if (url.username.length > 0 || url.password.length > 0) {
    throw new Error('The request URL must not contain a user name or password.')
  }

  const hostname = url.hostname.toLowerCase()
  const loopback = isLoopbackHost(hostname)
  if (kind === 'http') {
    if (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)) {
      throw new Error('Only https URLs are allowed. http is allowed only for localhost and 127.0.0.1.')
    }
  } else if (url.protocol !== 'wss:' && !(url.protocol === 'ws:' && loopback)) {
    throw new Error('Only wss URLs are allowed. ws is allowed only for localhost and 127.0.0.1.')
  }

  if (!allowedHosts.includes(hostname)) {
    throw new Error(`The host "${hostname}" is not in the API allowlist.`)
  }
  return url
}

export function validateApiHeaders(raw: unknown): Record<string, string> {
  if (raw === undefined || raw === null) return {}
  if (typeof raw !== 'object' || Array.isArray(raw)) throw new Error('The request headers are not valid.')
  const entries = Object.entries(raw as Record<string, unknown>)
  if (entries.length > API_MAX_HEADER_COUNT) {
    throw new Error(`A request can have at most ${API_MAX_HEADER_COUNT} headers.`)
  }

  const headers: Record<string, string> = {}
  for (const [rawName, rawValue] of entries) {
    const name = rawName.trim()
    if (name.length === 0 || name.length > API_MAX_HEADER_NAME_LENGTH || !HEADER_NAME_PATTERN.test(name)) {
      throw new Error(`The request header "${rawName}" is not valid.`)
    }
    if (FORBIDDEN_HEADERS.has(name.toLowerCase())) {
      throw new Error(`The request header "${name}" is not allowed.`)
    }
    if (typeof rawValue !== 'string' || rawValue.length > API_MAX_HEADER_VALUE_LENGTH || /[\r\n\0]/.test(rawValue)) {
      throw new Error(`The value of the request header "${name}" is not valid.`)
    }
    headers[name] = rawValue
  }
  return headers
}

export interface ValidatedApiRequest {
  method: ApiHttpMethod
  url: string
  headers: Record<string, string>
  body: string | undefined
}

export function validateApiRequest(
  raw: unknown,
  maxBodyBytes = API_MAX_REQUEST_BODY_BYTES
): ValidatedApiRequest {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new Error('The API request is not valid.')
  }
  const record = raw as Record<string, unknown>
  if (typeof record.method !== 'string') throw new Error('The request method is not valid.')
  const method = record.method.toUpperCase()
  if (!(API_HTTP_METHODS as readonly string[]).includes(method)) {
    throw new Error('The request method is not valid.')
  }
  if (typeof record.url !== 'string' || record.url.trim().length === 0) {
    throw new Error('The request URL is not valid.')
  }
  const headers = validateApiHeaders(record.headers)
  if (record.body !== undefined && record.body !== null && typeof record.body !== 'string') {
    throw new Error('The request body is not valid.')
  }
  const body = typeof record.body === 'string' ? record.body : undefined
  if (body !== undefined && byteLength(body) > maxBodyBytes) {
    throw new Error(`The request body is larger than the ${maxBodyBytes} byte limit.`)
  }
  if (method === 'GET' || method === 'HEAD') {
    if (body !== undefined && body.length > 0) {
      throw new Error(`${method} requests cannot have a body.`)
    }
    return { method: method as ApiHttpMethod, url: record.url.trim(), headers, body: undefined }
  }
  return { method: method as ApiHttpMethod, url: record.url.trim(), headers, body }
}

export function validateApiSocketUrl(rawUrl: unknown, allowedHosts: readonly string[]): URL {
  return validateApiUrl(rawUrl, allowedHosts, 'websocket')
}

export function validateApiSocketMessage(
  rawData: unknown,
  maxBytes = API_MAX_SOCKET_MESSAGE_BYTES
): string {
  if (typeof rawData !== 'string') throw new Error('The WebSocket message is not valid.')
  if (byteLength(rawData) > maxBytes) {
    throw new Error(`The WebSocket message is larger than the ${maxBytes} byte limit.`)
  }
  return rawData
}
