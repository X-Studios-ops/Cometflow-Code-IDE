import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { ActivityBar } from './ActivityBar'

describe('ActivityBar', () => {
  it('renders the activity rail with labels', () => {
    const html = renderToStaticMarkup(<ActivityBar mode="code" onChange={() => undefined} />)
    expect(html).toContain('activity-bar')
    expect(html).toContain('Code')
  })
})
