import { describe, expect, it } from 'vitest'
import { formatPreviewUrl } from './web-tools'
import { formatPreviewUrl as formatPreviewUrlFromPreview } from './preview'

describe('formatPreviewUrl', () => {
  it('shows host and port for http', () => {
    expect(formatPreviewUrl('http://localhost:5173/')).toBe('localhost:5173')
  })
  it('shows host only for https default port', () => {
    expect(formatPreviewUrl('https://example.com:443/path')).toBe('example.com')
  })
  it('shows file name for file url', () => {
    expect(formatPreviewUrl('file:///tmp/index.html')).toBe('index.html')
  })
  it('shows data page for data url', () => {
    expect(formatPreviewUrl('data:text/html;charset=utf-8,abc')).toBe('data page')
  })
  it('handles very long url', () => {
    const long = 'http://localhost:5173/' + 'a'.repeat(1000)
    expect(formatPreviewUrl(long)).toBe('localhost:5173')
  })
  it('handles empty input', () => {
    expect(formatPreviewUrl('')).toBe('')
  })
  it('is re-exported from preview module', () => {
    expect(formatPreviewUrlFromPreview('data:text/html,x')).toBe('data page')
  })
})