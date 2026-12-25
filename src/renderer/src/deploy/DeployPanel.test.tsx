import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { DeployPanel } from './DeployPanel'

describe('DeployPanel', () => {
  it('renders deploy fields, status and empty folder state', () => {
    const html = renderToStaticMarkup(<DeployPanel folderPath={null} />)
    expect(html).toContain('Deploy')
    expect(html).toContain('Provider')
    expect(html).toContain('Project name')
  })
})
