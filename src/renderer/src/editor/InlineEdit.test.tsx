import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { InlineEdit } from './InlineEdit'

describe('InlineEdit', () => {
  it('shows a clear message when no model is configured', () => {
    const html = renderToStaticMarkup(
      <InlineEdit selectedText="foo" hasModel={false} onSubmit={async () => ''} onAccept={() => undefined} onReject={() => undefined} onClose={() => undefined} />
    )
    expect(html).toContain('Inline edit')
    expect(html).toContain('No model is configured')
  })
})
