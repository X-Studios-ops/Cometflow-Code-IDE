import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { DataPanel } from './DataPanel'

describe('DataPanel', () => {
  it('renders the data tools panel', () => {
    const html = renderToStaticMarkup(<DataPanel />)
    expect(html).toContain('Data')
  })
})
