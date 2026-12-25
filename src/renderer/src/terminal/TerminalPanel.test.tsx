import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { TerminalPanel } from './TerminalPanel'
import type { TerminalController, TerminalTab } from './useTerminal'

function makeController(overrides: Partial<TerminalController> = {}): TerminalController {
  return {
    open: true,
    height: 200,
    tabs: [],
    activeId: null,
    activeTab: null,
    activeSecondaryId: null,
    secondaryTab: null,
    split: false,
    splitRatio: 50,
    commands: [],
    startError: null,
    setHeight: () => undefined,
    setSplitRatio: () => undefined,
    toggle: () => undefined,
    toggleSplit: async () => undefined,
    close: () => undefined,
    create: async () => undefined,
    runCommand: async () => undefined,
    write: async () => true,
    killActive: async () => undefined,
    clearActive: () => undefined,
    select: () => undefined,
    closeTab: async () => undefined,
    closePane: async () => undefined,
    dismissError: () => undefined,
    ...overrides
  }
}

const primaryTab: TerminalTab = {
  id: 'shell-a',
  title: 'bash 1',
  shellLabel: 'bash',
  pane: 'primary',
  output: 'left output',
  exited: false,
  exitCode: null,
  exitMessage: null
}

const secondaryTab: TerminalTab = {
  id: 'shell-b',
  title: 'bash 2',
  shellLabel: 'bash',
  pane: 'secondary',
  output: 'right output',
  exited: false,
  exitCode: null,
  exitMessage: null
}

describe('TerminalPanel', () => {
  it('renders the split control', () => {
    const html = renderToStaticMarkup(<TerminalPanel controller={makeController()} />)
    expect(html).toContain('Split')
  })

  it('renders two independent panes with their own tabs, output, and input when split', () => {
    const html = renderToStaticMarkup(
      <TerminalPanel
        controller={makeController({
          split: true,
          splitRatio: 40,
          tabs: [primaryTab, secondaryTab],
          activeId: primaryTab.id,
          activeTab: primaryTab,
          activeSecondaryId: secondaryTab.id,
          secondaryTab
        })}
      />
    )
    expect(html).toContain('Terminal tabs (split)')
    expect(html).toContain('Terminal output (split)')
    expect(html).toContain('left output')
    expect(html).toContain('right output')
    expect(html).toContain('Terminal command (split)')
    expect(html).toContain('aria-label="Close split pane"')
    expect(html).toContain('aria-label="Resize split terminal panes"')
  })
})
