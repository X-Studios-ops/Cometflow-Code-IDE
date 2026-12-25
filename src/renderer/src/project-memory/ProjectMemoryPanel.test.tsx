import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { ProjectMemoryPanel } from './ProjectMemoryPanel'

describe('ProjectMemoryPanel', () => {
  it('renders an empty state when no folder is open', () => {
    const html = renderToStaticMarkup(<ProjectMemoryPanel folderPath={null} />)
    expect(html).toContain('Project memory')
    expect(html).toContain('No folder open')
  })
})
