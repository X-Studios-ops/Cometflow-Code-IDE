import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { MultiAgentPanel } from './MultiAgentPanel'

describe('MultiAgentPanel', () => {
  it('shows the empty timeline and a disabled Run button before a task is typed', () => {
    const html = renderToStaticMarkup(<MultiAgentPanel />)
    expect(html).toContain('No multi-agent run yet')
    expect(html).toContain('Task')
    expect(html).toMatch(/<button[^>]*disabled[^>]*>.*Run.*<\/button>/s)
  })
})
