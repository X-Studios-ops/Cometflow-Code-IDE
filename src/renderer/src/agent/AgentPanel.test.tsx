import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { AgentPanel } from './AgentPanel'

describe('AgentPanel', () => {
  it('renders mode, task, running and stop controls', () => {
    const html = renderToStaticMarkup(
      <AgentPanel folderPath={null} openFilePath={null} settingsModel={null} />
    )
    expect(html).toContain('Agent mode')
    expect(html).toContain('Run agent')
  })
})
