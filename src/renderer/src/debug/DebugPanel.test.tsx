import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { DebugPanel } from './DebugPanel'

describe('DebugPanel', () => {
  it('shows the idle empty state with a start action', () => {
    const html = renderToStaticMarkup(<DebugPanel />)
    expect(html).toContain('Nothing is running')
    expect(html).toContain('Start debugging')
  })
})
