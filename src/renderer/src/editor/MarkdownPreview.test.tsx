import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { MarkdownPreview } from './MarkdownPreview'

const SAMPLE = [
  '# Heading one',
  '## Heading two',
  '',
  'This is **bold** and *italic* and `inline code`.',
  '',
  '```ts',
  'const x = 1',
  '```',
  '',
  '- item one',
  '- item two',
  '',
  '> a quote',
  '',
  '| a | b |',
  '| --- | --- |',
  '| 1 | 2 |',
  '',
  '---',
  '',
  '[example](https://example.com)'
].join('\n')

describe('MarkdownPreview', () => {
  it('renders headings, emphasis, inline code, code blocks, lists, quotes, tables, rules and links', () => {
    const html = renderToStaticMarkup(<MarkdownPreview content={SAMPLE} />)
    expect(html).toContain('<h1')
    expect(html).toContain('Heading one')
    expect(html).toContain('<h2')
    expect(html).toContain('Heading two')
    expect(html).toContain('<strong')
    expect(html).toContain('bold')
    expect(html).toContain('<em')
    expect(html).toContain('italic')
    expect(html).toContain('<code')
    expect(html).toContain('inline code')
    expect(html).toContain('<pre')
    expect(html).toContain('const x = 1')
    expect(html).toContain('<ul')
    expect(html).toContain('<li')
    expect(html).toContain('item one')
    expect(html).toContain('<blockquote')
    expect(html).toContain('a quote')
    expect(html).toContain('<table')
    expect(html).toContain('<td')
    expect(html).toContain('1')
    expect(html).toContain('<hr')
    expect(html).toContain('href="https://example.com"')
    expect(html).toContain('example')
  })

  it('strips raw HTML and scripts', () => {
    const html = renderToStaticMarkup(
      <MarkdownPreview content={'# Hi\n\n<script>alert(1)</script>\n\n<p onclick="alert(2)">x</p>'} />
    )
    expect(html).not.toContain('<script')
    expect(html).not.toContain('alert(1)')
    expect(html).not.toContain('onclick')
  })

  it('does not fetch remote images', () => {
    const html = renderToStaticMarkup(
      <MarkdownPreview content={'![x](https://evil.test/p.png)'} />
    )
    expect(html).not.toContain('evil.test')
    expect(html).not.toContain('<img')
  })

  it('renders external links with their href when opening externally', () => {
    const html = renderToStaticMarkup(
      <MarkdownPreview content={'[docs](https://example.com/docs)'} openLinksExternally />
    )
    expect(html).toContain('href="https://example.com/docs"')
  })

  it('handles empty content without crashing', () => {
    const html = renderToStaticMarkup(<MarkdownPreview content={''} />)
    expect(html).toContain('markdown-preview')
  })
})
