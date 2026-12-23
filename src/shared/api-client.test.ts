import { describe, expect, it } from 'vitest'
import {
  API_ALLOWED_HOSTS,
  API_MAX_REQUEST_BODY_BYTES,
  normalizeAllowedHosts,
  validateApiHeaders,
  validateApiRequest,
  validateApiSocketMessage,
  validateApiSocketUrl,
  validateApiUrl
} from './api-client'

const hosts = normalizeAllowedHosts(API_ALLOWED_HOSTS)

describe('api client policy', () => {
  it('accepts an allowlisted https host', () => {
    const url = validateApiUrl('https://api.example.com/items?x=1', hosts, 'http')
    expect(url.hostname).toBe('api.example.com')
  })

  it('accepts an allowlisted wss host', () => {
    expect(validateApiSocketUrl('wss://ws.postman-echo.com/raw', hosts).protocol).toBe('wss:')
  })

  it('rejects a host that is not on the allowlist', () => {
    expect(() => validateApiUrl('https://evil.example/steal', hosts, 'http')).toThrow(/not in the API allowlist/)
    expect(() => validateApiUrl('https://sub.api.example.com/items', hosts, 'http')).toThrow(/not in the API allowlist/)
    expect(() => validateApiSocketUrl('wss://evil.example/socket', hosts)).toThrow(/not in the API allowlist/)
  })

  it('rejects insecure schemes except on loopback', () => {
    expect(() => validateApiUrl('http://example.com/items', hosts, 'http')).toThrow(/Only https URLs are allowed/)
    expect(validateApiUrl('http://localhost:3000/items', hosts, 'http').hostname).toBe('localhost')
    expect(validateApiUrl('http://127.0.0.1:8080/items', hosts, 'http').hostname).toBe('127.0.0.1')
    expect(() => validateApiSocketUrl('ws://example.com/socket', hosts)).toThrow(/Only wss URLs are allowed/)
    expect(validateApiSocketUrl('ws://127.0.0.1:9000/socket', hosts).protocol).toBe('ws:')
  })

  it('rejects invalid URLs and URLs with credentials', () => {
    expect(() => validateApiUrl('not a url', hosts, 'http')).toThrow(/not valid/)
    expect(() => validateApiUrl('javascript:alert(1)', hosts, 'http')).toThrow(/Only https URLs are allowed/)
    expect(() => validateApiUrl('https://user:pass@api.example.com/', hosts, 'http')).toThrow(/user name or password/)
  })

  it('drops wildcards and malformed hosts from the allowlist', () => {
    expect(
      normalizeAllowedHosts(['Example.COM', '*.example.com', 'https://example.com', 'example.com/path', 'bad host', ''])
    ).toEqual(['example.com'])
  })

  it('validates methods, bodies, and size limits', () => {
    expect(validateApiRequest({ method: 'post', url: 'https://api.example.com/x', body: '{}' }).method).toBe('POST')
    expect(() => validateApiRequest({ method: 'TRACE', url: 'https://api.example.com/x' })).toThrow(/method is not valid/)
    expect(() => validateApiRequest({ method: 'GET', url: 'https://api.example.com/x', body: 'x' })).toThrow(/cannot have a body/)
    expect(() =>
      validateApiRequest({ method: 'POST', url: 'https://api.example.com/x', body: 'x'.repeat(API_MAX_REQUEST_BODY_BYTES + 1) })
    ).toThrow(/larger than/)
    expect(() => validateApiRequest({ method: 'POST', url: 'https://api.example.com/x', body: 5 })).toThrow(/body is not valid/)
  })

  it('validates headers and rejects hop-by-hop headers and CRLF', () => {
    expect(validateApiHeaders({ Authorization: 'Bearer abc', 'X-Test': '1' })).toEqual({ Authorization: 'Bearer abc', 'X-Test': '1' })
    expect(() => validateApiHeaders({ Host: 'evil.example' })).toThrow(/not allowed/)
    expect(() => validateApiHeaders({ 'Content-Length': '10' })).toThrow(/not allowed/)
    expect(() => validateApiHeaders({ 'X-Test': 'ok\r\nInjected: 1' })).toThrow(/value of the request header/)
    expect(() => validateApiHeaders({ 'Bad Header': '1' })).toThrow(/not valid/)
    const many: Record<string, string> = {}
    for (let i = 0; i < 51; i += 1) many[`X-H${i}`] = '1'
    expect(() => validateApiHeaders(many)).toThrow(/at most 50 headers/)
  })

  it('rejects oversized WebSocket messages', () => {
    expect(validateApiSocketMessage('hello')).toBe('hello')
    expect(() => validateApiSocketMessage('x'.repeat(1_000_001))).toThrow(/larger than/)
    expect(() => validateApiSocketMessage(42)).toThrow(/not valid/)
  })
})
