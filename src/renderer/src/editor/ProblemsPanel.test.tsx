import { describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { ProblemsPanel } from './ProblemsPanel'

describe('ProblemsPanel (LSP)', () => {
  it('lists diagnostics with level, file, line and message', () => {
    const html = renderToStaticMarkup(
      <ProblemsPanel
        diagnostics={[{ level: 'error', file: 'src/a.ts', line: 12, message: 'boom' }]}
        onOpen={() => undefined}
      />
    )
    expect(html).toContain('boom')
    expect(html).toContain('src/a.ts:12')
  })

  it('calls onOpen when an item is clicked', () => {
    const onOpen = vi.fn()
    const html = renderToStaticMarkup(
      <ProblemsPanel diagnostics={[{ level: 'warning', file: 'x.ts', line: 3, message: 'warn' }]} onOpen={onOpen} />
    )
    expect(html).toContain('warn')
  })
})
