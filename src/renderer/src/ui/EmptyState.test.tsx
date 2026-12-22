import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { PanelEmptyState } from './EmptyState'

describe('PanelEmptyState', () => {
  it('renders title, description and action', () => {
    const html = renderToStaticMarkup(
      <PanelEmptyState
        title="No folder open"
        description="Open a folder to browse its files and edit them in the editor."
        actionLabel="Open Folder"
        onAction={() => undefined}
      />
    )
    expect(html).toContain('No folder open')
    expect(html).toContain('Open a folder to browse its files and edit them in the editor.')
    expect(html).toContain('Open Folder')
    expect(html).toContain('role="status"')
  })

  it('omits the action when none is provided', () => {
    const html = renderToStaticMarkup(
      <PanelEmptyState
        title="No problems detected"
        description="Problems appear here when Monaco finds an issue."
      />
    )
    expect(html).toContain('No problems detected')
    expect(html).not.toContain('<button')
  })
})
