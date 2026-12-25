import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { CustomAgentsPanel } from './CustomAgentsPanel'

describe('CustomAgentsPanel', () => {
  it('renders an empty state when no folder is open', () => {
    const html = renderToStaticMarkup(<CustomAgentsPanel folderPath={null} />)
    expect(html).toContain('Custom agents')
    expect(html).toContain('No folder open')
  })
})
