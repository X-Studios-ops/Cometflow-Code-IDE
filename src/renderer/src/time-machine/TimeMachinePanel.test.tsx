import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { TimeMachinePanel } from './TimeMachinePanel'

describe('TimeMachinePanel', () => {
  it('shows a clear empty state when no checkpoints exist', () => {
    const html = renderToStaticMarkup(<TimeMachinePanel folderPath="/tmp/project" openFilePath={null} />)
    expect(html).toContain('No checkpoints yet')
    expect(html).toContain('Create checkpoint')
    expect(html).toContain('Compare')
  })
})
