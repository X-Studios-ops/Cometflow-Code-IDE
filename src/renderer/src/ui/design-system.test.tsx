import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { Button, EmptyState, PanelHeader, StatusPill } from './index'

describe('design system components', () => {
  it('renders a primary button', () => {
    const html = renderToStaticMarkup(<Button variant="primary">Run</Button>)
    expect(html).toContain('Run')
    expect(html).toContain('ds-btn--primary')
  })

  it('renders a disabled loading button', () => {
    const html = renderToStaticMarkup(<Button loading>Saving</Button>)
    expect(html).toContain('aria-busy="true"')
    expect(html).toContain('disabled')
  })

  it('renders PanelHeader title and subtitle', () => {
    const html = renderToStaticMarkup(<PanelHeader title="Data tools" subtitle="Validate" />)
    expect(html).toContain('Data tools')
    expect(html).toContain('Validate')
  })

  it('renders StatusPill tone', () => {
    const html = renderToStaticMarkup(<StatusPill tone="ok">OK</StatusPill>)
    expect(html).toContain('ds-badge--ok')
    expect(html).toContain('OK')
  })

  it('renders EmptyState with action', () => {
    const html = renderToStaticMarkup(<EmptyState title="No hosts" hint="Add one" actionLabel="Add" onAction={() => undefined} />)
    expect(html).toContain('No hosts')
    expect(html).toContain('Add one')
    expect(html).toContain('Add')
  })
})
