import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { ToolsPanel } from './ToolsPanel'

describe('ToolsPanel', () => {
  it('renders the template action and an empty state when no tools are detected yet', () => {
    const html = renderToStaticMarkup(<ToolsPanel folderPath={null} />)
    expect(html).toContain('New project from template')
    expect(html).toContain('No tool list')
  })
})
