import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { ActivityBar, ACTIVITY_BAR_ITEMS } from './ActivityBar'

describe('ActivityBar', () => {
  it('renders the activity rail with labels', () => {
    const html = renderToStaticMarkup(<ActivityBar mode="code" onChange={() => undefined} />)
    expect(html).toContain('activity-bar')
    expect(html).toContain('Code')
  })

  it('gives every activity bar entry a unique icon id and path data', () => {
    const ids = ACTIVITY_BAR_ITEMS.map((item) => item.iconId)
    const pathSignatures = ACTIVITY_BAR_ITEMS.map((item) => item.paths.join('|'))
    expect(new Set(ids).size).toBe(ids.length)
    expect(new Set(pathSignatures).size).toBe(pathSignatures.length)
    expect(ACTIVITY_BAR_ITEMS.length).toBeGreaterThan(0)
  })
})