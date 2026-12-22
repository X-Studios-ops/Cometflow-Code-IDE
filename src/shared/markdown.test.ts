import { describe, expect, it } from 'vitest'
import { isSafeUrl, sanitizeMarkdownHtml } from './markdown'

describe('markdown', () => {
  it('removes scripts', () => {
    expect(sanitizeMarkdownHtml('<p>x</p><script>alert(1)</script>')).not.toContain('script')
    expect(sanitizeMarkdownHtml('<p>x</p><script>alert(1)</script>')).toBe('<p>x</p>')
  })

  it('removes iframes and other raw HTML blocks', () => {
    expect(sanitizeMarkdownHtml('<p>ok</p><iframe src="https://evil.test"></iframe>')).toBe('<p>ok</p>')
    expect(sanitizeMarkdownHtml('<object data="x"></object><embed src="x"><style>body{}</style>')).toBe('')
    expect(sanitizeMarkdownHtml('<img src="x" onerror="alert(1)">')).toBe('')
    expect(sanitizeMarkdownHtml('<form action="https://evil.test"><input name="q"></form>')).toBe('')
  })

  it('strips event handlers and unsafe attributes from allowed tags', () => {
    expect(sanitizeMarkdownHtml('<a href="https://example.com" onclick="alert(1)">x</a>')).toBe('<a href="https://example.com">x</a>')
    expect(sanitizeMarkdownHtml('<b onmouseover=alert(1)>hi</b>')).toBe('<b>hi</b>')
    expect(sanitizeMarkdownHtml('<div style="background:url(javascript:alert(1))">x</div>')).toBe('<div>x</div>')
  })

  it('blocks javascript, data, vbscript and obfuscated unsafe URLs', () => {
    expect(sanitizeMarkdownHtml('<a href="javascript:alert(1)">x</a>')).toBe('<a>x</a>')
    expect(sanitizeMarkdownHtml('<a href="JaVaScRiPt:alert(1)">x</a>')).toBe('<a>x</a>')
    expect(sanitizeMarkdownHtml('<a href="java\tscript:alert(1)">x</a>')).toBe('<a>x</a>')
    expect(sanitizeMarkdownHtml('<a href="java&#115;cript:alert(1)">x</a>')).toBe('<a>x</a>')
    expect(sanitizeMarkdownHtml('<a href="&#106;avascript:alert(1)">x</a>')).toBe('<a>x</a>')
    expect(sanitizeMarkdownHtml('<a href="data:text/html,<script>alert(1)</script>">x</a>')).toBe('<a>x</a>')
    expect(sanitizeMarkdownHtml('<a href="vbscript:msgbox(1)">x</a>')).toBe('<a>x</a>')
  })

  it('keeps safe links, line breaks and mermaid blocks used by the preview', () => {
    expect(sanitizeMarkdownHtml('a<br />b')).toBe('a<br>b')
    expect(sanitizeMarkdownHtml('<div class="mermaid">graph TD; A--&gt;B</div>')).toBe('<div class="mermaid">graph TD; A--&gt;B</div>')
    expect(sanitizeMarkdownHtml('<a href="https://example.com" title="docs">docs</a>')).toBe('<a href="https://example.com" title="docs">docs</a>')
    expect(sanitizeMarkdownHtml('<a href="#section">jump</a>')).toBe('<a href="#section">jump</a>')
  })

  it('isSafeUrl accepts web, mail and relative links only', () => {
    expect(isSafeUrl('https://example.com')).toBe(true)
    expect(isSafeUrl('mailto:dev@example.com')).toBe(true)
    expect(isSafeUrl('#top')).toBe(true)
    expect(isSafeUrl('src/index.ts')).toBe(true)
    expect(isSafeUrl('javascript:alert(1)')).toBe(false)
    expect(isSafeUrl('java\nscript:alert(1)')).toBe(false)
    expect(isSafeUrl('data:text/html,x')).toBe(false)
    expect(isSafeUrl('file:///etc/passwd')).toBe(false)
  })
})
