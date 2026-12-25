import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { SpecPanel } from './SpecPanel'

describe('SpecPanel', () => {
  it('renders an empty state when no folder is open', () => {
    const html = renderToStaticMarkup(<SpecPanel folderPath={null} settingsModel={null} />)
    expect(html).toContain('Spec mode')
    expect(html).toContain('No folder open')
  })
})
