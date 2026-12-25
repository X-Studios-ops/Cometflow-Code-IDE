import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { TerminalPanel } from './TerminalPanel'
import type { TerminalController } from './useTerminal'

describe('TerminalPanel', () => {
  it('renders the split control', () => {
    const controller = {
      open: true,
      height: 200,
      tabs: [],
      activeId: null,
      activeTab: null,
      commands: [],
      startError: null,
      setHeight: () => undefined,
      toggle: () => undefined,
      close: () => undefined,
      create: async () => undefined,
      runCommand: async () => undefined,
      write: async () => true,
      killActive: async () => undefined,
      clearActive: () => undefined,
      select: () => undefined,
      closeTab: async () => undefined,
      dismissError: () => undefined
    } as unknown as TerminalController
    const html = renderToStaticMarkup(<TerminalPanel controller={controller} />)
    expect(html).toContain('Split')
  })
})
