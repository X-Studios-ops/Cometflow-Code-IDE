import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { McpPanel } from './McpPanel'

describe('McpPanel', () => {
  it('renders an empty state when no folder is open', () => {
    const html = renderToStaticMarkup(<McpPanel folderPath={null} />)
    expect(html).toContain('MCP tools')
    expect(html).toContain('No folder open')
  })
})
