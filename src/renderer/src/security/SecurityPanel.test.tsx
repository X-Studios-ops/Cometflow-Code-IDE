import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { SecurityPanel } from './SecurityPanel'

describe('SecurityPanel', () => {
  it('shows the no-folder empty state and disables the scan actions', () => {
    const html = renderToStaticMarkup(<SecurityPanel folderPath={null} />)
    expect(html).toContain('No folder open')
    expect(html).toContain('Scan workspace')
    expect(html).toContain('disabled')
  })
})
