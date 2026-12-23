import { describe, expect, it } from 'vitest'
import { formatPreviewUrl } from './formatPreviewUrl'
import { formatPreviewUrl as fromPanel } from './PreviewPanel'

describe('formatPreviewUrl (renderer)', () => {
  it('http', () => expect(formatPreviewUrl('http://localhost:5173')).toBe('localhost:5173'))
  it('data', () => expect(formatPreviewUrl('data:text/html,abc')).toBe('data page'))
  it('empty', () => expect(formatPreviewUrl('')).toBe(''))
  it('re-exported from panel', () => expect(fromPanel('http://localhost:8080/x')).toBe('localhost:8080'))
})