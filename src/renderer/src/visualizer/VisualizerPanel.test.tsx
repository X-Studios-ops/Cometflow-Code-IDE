import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { VisualizerPanel } from './VisualizerPanel'

describe('VisualizerPanel', () => {
  it('shows the empty state with a Build index action when no index exists', () => {
    const html = renderToStaticMarkup(<VisualizerPanel />)
    expect(html).toContain('No index yet')
    expect(html).toContain('Build index')
    expect(html).toContain('ds-empty')
  })
})
