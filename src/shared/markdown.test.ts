import { describe, expect, it } from 'vitest'
import { sanitizeMarkdownHtml } from './markdown'

describe('markdown', () => {
  it('removes scripts', () => {
    expect(sanitizeMarkdownHtml('<p>x</p><script>alert(1)</script>')).not.toContain('script')
  })
})