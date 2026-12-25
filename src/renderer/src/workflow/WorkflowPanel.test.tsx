import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { WorkflowPanel } from './WorkflowPanel'

describe('WorkflowPanel', () => {
  it('renders the default steps on the canvas', () => {
    const html = renderToStaticMarkup(<WorkflowPanel folderPath={null} />)
    expect(html).toContain('Workflow canvas')
    expect(html).toContain('Run task: Build')
    expect(html).toContain('Test run: npm test')
    expect(html).toContain('Git commit: Batch 47')
  })
})
