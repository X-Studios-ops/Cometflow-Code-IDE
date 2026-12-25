import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { CodebasePanel } from './CodebasePanel'

describe('CodebasePanel', () => {
  it('shows the index-not-ready empty state before the index is built', () => {
    const html = renderToStaticMarkup(<CodebasePanel openFilePath={null} />)
    expect(html).toContain('Codebase intelligence')
    expect(html).toContain('Index not ready')
  })
})
