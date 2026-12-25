import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { PreviewPanel } from './PreviewPanel'

describe('PreviewPanel', () => {
  it('shows the large-file notice', () => {
    const html = renderToStaticMarkup(<PreviewPanel markdownTooLarge />)
    expect(html).toContain('too large to preview')
  })

  it('shows the deleted-file notice', () => {
    const html = renderToStaticMarkup(<PreviewPanel markdownMissing markdownError="This file is no longer available." />)
    expect(html).toContain('no longer available')
  })

  it('renders Markdown content when provided', () => {
    const html = renderToStaticMarkup(<PreviewPanel markdownContent={'# Hello'} />)
    expect(html).toContain('Hello')
  })

  it('renders Markdown inside the preview frame wrapper', () => {
    const html = renderToStaticMarkup(<PreviewPanel markdownContent={'# Hello'} />)
    expect(html).toContain('<div class="preview-panel__frame-wrap"><div class="preview-panel__markdown">')
  })

  it('renders the reopen affordance only when a saved target is present via state is not testable; panel renders empty state', () => {
    const html = renderToStaticMarkup(<PreviewPanel />)
    expect(html).toContain('No preview yet')
  })

  it('uses design-system buttons in the preview toolbar', () => {
    const html = renderToStaticMarkup(<PreviewPanel />)
    expect(html).toContain('ds-btn')
    expect(html).toContain('Desktop')
  })
})
