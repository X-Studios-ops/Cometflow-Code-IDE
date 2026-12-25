import { useCallback, useEffect, useRef, useState } from 'react'
import { appendTerminalOutput, type RunCommand } from '@shared/terminal'
import { userMessageFromError } from '@shared/errors'

const MIN_HEIGHT = 140
const MAX_HEIGHT = 620
const DEFAULT_HEIGHT = 260
const MIN_SPLIT_RATIO = 20
const MAX_SPLIT_RATIO = 80
const DEFAULT_SPLIT_RATIO = 50

export type TerminalPane = 'primary' | 'secondary'

export interface TerminalTab {
  id: string
  title: string
  shellLabel: string
  pane: TerminalPane
  output: string
  exited: boolean
  exitCode: number | null
  exitMessage: string | null
}

export interface TerminalStartError {
  message: string
  helpUrl: string | null
}

export interface TerminalController {
  open: boolean
  height: number
  tabs: TerminalTab[]
  activeId: string | null
  activeTab: TerminalTab | null
  activeSecondaryId: string | null
  secondaryTab: TerminalTab | null
  split: boolean
  splitRatio: number
  commands: RunCommand[]
  startError: TerminalStartError | null
  setHeight: (height: number) => void
  setSplitRatio: (ratio: number) => void
  toggle: () => void
  toggleSplit: () => Promise<void>
  close: () => void
  create: (pane?: TerminalPane, command?: string) => Promise<void>
  runCommand: (command: string) => Promise<void>
  write: (data: string, pane?: TerminalPane) => Promise<boolean>
  killActive: (pane?: TerminalPane) => Promise<void>
  clearActive: (pane?: TerminalPane) => void
  select: (id: string) => void
  closeTab: (id: string) => Promise<void>
  closePane: (pane: TerminalPane) => Promise<void>
  dismissError: () => void
}

interface ActiveByPane {
  primary: string | null
  secondary: string | null
}

/**
 * State for the integrated terminal panel: real shell sessions, scrollback,
 * panel height, a resizable split with two independent panes, and the run
 * commands detected for the open folder. Terminals belong to the open folder
 * and reset when it changes.
 */
export function useTerminal(folderPath: string | null): TerminalController {
  const [open, setOpen] = useState(false)
  const [height, setHeightState] = useState(DEFAULT_HEIGHT)
  const [split, setSplit] = useState(false)
  const [splitRatio, setSplitRatioState] = useState(DEFAULT_SPLIT_RATIO)
  const [tabs, setTabs] = useState<TerminalTab[]>([])
  const [activeByPane, setActiveByPane] = useState<ActiveByPane>({ primary: null, secondary: null })
  const [commands, setCommands] = useState<RunCommand[]>([])
  const [startError, setStartError] = useState<TerminalStartError | null>(null)
  const counterRef = useRef(0)
  const tabsRef = useRef(tabs)
  const activeByPaneRef = useRef(activeByPane)

  useEffect(() => {
    tabsRef.current = tabs
  }, [tabs])

  useEffect(() => {
    activeByPaneRef.current = activeByPane
  }, [activeByPane])

  // Output and exit events arrive from the main process for every shell.
  useEffect(
    () =>
      window.cometflow.terminal.onEvent((event) => {
        setTabs((current) =>
          current.map((tab) => {
            if (tab.id !== event.id) return tab
            if (event.type === 'data') {
              return { ...tab, output: appendTerminalOutput(tab.output, event.text) }
            }
            return { ...tab, exited: true, exitCode: event.exitCode, exitMessage: event.message }
          })
        )
      }),
    []
  )

  // The shells live in the main process for one folder only, so drop the old tabs.
  useEffect(() => {
    const empty: ActiveByPane = { primary: null, secondary: null }
    tabsRef.current = []
    activeByPaneRef.current = empty
    setTabs([])
    setActiveByPane(empty)
    setSplit(false)
    setSplitRatioState(DEFAULT_SPLIT_RATIO)
    setStartError(null)
    setOpen(false)
    counterRef.current = 0
  }, [folderPath])

  // Offer the project commands that fit the open folder.
  useEffect(() => {
    let cancelled = false
    if (!folderPath) {
      setCommands([])
      return
    }
    window.cometflow.terminal
      .runCommands()
      .then((list) => {
        if (!cancelled) setCommands(list)
      })
      .catch(() => {
        if (!cancelled) setCommands([])
      })
    return () => {
      cancelled = true
    }
  }, [folderPath])

  const setHeight = useCallback((next: number) => {
    setHeightState(Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, Math.round(next))))
  }, [])

  const setSplitRatio = useCallback((next: number) => {
    setSplitRatioState(Math.min(MAX_SPLIT_RATIO, Math.max(MIN_SPLIT_RATIO, Math.round(next))))
  }, [])

  const setActive = useCallback((pane: TerminalPane, id: string | null) => {
    const next = { ...activeByPaneRef.current, [pane]: id }
    activeByPaneRef.current = next
    setActiveByPane(next)
  }, [])

  const create = useCallback(
    async (pane: TerminalPane = 'primary', command?: string): Promise<void> => {
      if (!folderPath) {
        setStartError({ message: 'Open a folder first to start a terminal in it.', helpUrl: null })
        setOpen(true)
        return
      }
      try {
        const result = await window.cometflow.terminal.create()
        if (!result.ok || !result.id) {
          setStartError({
            message: result.message ?? 'The terminal could not start.',
            helpUrl: result.helpUrl
          })
          setOpen(true)
          return
        }
        counterRef.current += 1
        const id = result.id
        const title = `${result.shellLabel ?? 'Shell'} ${counterRef.current}`
        const tab: TerminalTab = {
          id,
          title,
          shellLabel: result.shellLabel ?? 'Shell',
          pane,
          output: '',
          exited: false,
          exitCode: null,
          exitMessage: null
        }
        const nextTabs = [...tabsRef.current, tab]
        tabsRef.current = nextTabs
        setTabs(nextTabs)
        setActive(pane, id)
        setStartError(null)
        setOpen(true)
        if (command) {
          await window.cometflow.terminal.write(id, `${command}\n`)
        }
      } catch (caught) {
        setStartError({ message: userMessageFromError(caught), helpUrl: null })
        setOpen(true)
      }
    },
    [folderPath, setActive]
  )

  const runCommand = useCallback(
    async (command: string): Promise<void> => {
      const active = tabsRef.current.find((tab) => tab.id === activeByPaneRef.current.primary)
      if (active && !active.exited) {
        setOpen(true)
        await window.cometflow.terminal.write(active.id, `${command}\n`)
        return
      }
      await create('primary', command)
    },
    [create]
  )

  const write = useCallback(async (data: string, pane: TerminalPane = 'primary'): Promise<boolean> => {
    const id = activeByPaneRef.current[pane]
    if (!id) return false
    try {
      return await window.cometflow.terminal.write(id, data)
    } catch {
      return false
    }
  }, [])

  const killTab = useCallback(
    async (id: string): Promise<void> => {
      const currentTabs = tabsRef.current
      const removed = currentTabs.find((tab) => tab.id === id)
      if (!removed) return
      const pane = removed.pane
      const nextTabs = currentTabs.filter((tab) => tab.id !== id)
      tabsRef.current = nextTabs
      setTabs(nextTabs)
      if (activeByPaneRef.current[pane] === id) {
        const samePane = nextTabs.filter((tab) => tab.pane === pane)
        setActive(pane, samePane[samePane.length - 1]?.id ?? null)
      }
      try {
        await window.cometflow.terminal.kill(id)
      } catch {
        // The shell may already be gone.
      }
    },
    [setActive]
  )

  const killActive = useCallback(
    async (pane: TerminalPane = 'primary'): Promise<void> => {
      const id = activeByPaneRef.current[pane]
      if (id) await killTab(id)
    },
    [killTab]
  )

  const clearActive = useCallback((pane: TerminalPane = 'primary'): void => {
    const id = activeByPaneRef.current[pane]
    if (!id) return
    const nextTabs = tabsRef.current.map((tab) => (tab.id === id ? { ...tab, output: '' } : tab))
    tabsRef.current = nextTabs
    setTabs(nextTabs)
  }, [])

  const select = useCallback(
    (id: string): void => {
      const tab = tabsRef.current.find((item) => item.id === id)
      if (!tab) return
      setActive(tab.pane, id)
    },
    [setActive]
  )

  const closePane = useCallback(
    async (pane: TerminalPane): Promise<void> => {
      const doomed = tabsRef.current.filter((tab) => tab.pane === pane)
      const nextTabs = tabsRef.current.filter((tab) => tab.pane !== pane)
      tabsRef.current = nextTabs
      setTabs(nextTabs)
      setActive(pane, null)
      if (pane === 'secondary') setSplit(false)
      for (const tab of doomed) {
        try {
          await window.cometflow.terminal.kill(tab.id)
        } catch {
          // The shell may already be gone.
        }
      }
    },
    [setActive]
  )

  const toggleSplit = useCallback(async (): Promise<void> => {
    if (split) {
      setSplit(false)
      return
    }
    setSplit(true)
    setOpen(true)
    if (!tabsRef.current.some((tab) => tab.pane === 'secondary')) {
      await create('secondary')
    }
  }, [split, create])

  const toggle = useCallback(() => {
    if (tabsRef.current.length === 0) {
      void create('primary')
      return
    }
    setOpen((value) => !value)
  }, [create])

  const close = useCallback(() => setOpen(false), [])
  const dismissError = useCallback(() => setStartError(null), [])

  const activeTab = tabs.find((tab) => tab.id === activeByPane.primary && tab.pane === 'primary') ?? null
  const secondaryTab =
    tabs.find((tab) => tab.id === activeByPane.secondary && tab.pane === 'secondary') ?? null

  return {
    open,
    height,
    tabs,
    activeId: activeByPane.primary,
    activeTab,
    activeSecondaryId: activeByPane.secondary,
    secondaryTab,
    split,
    splitRatio,
    commands,
    startError,
    setHeight,
    setSplitRatio,
    toggle,
    toggleSplit,
    close,
    create,
    runCommand,
    write,
    killActive,
    clearActive,
    select,
    closeTab: killTab,
    closePane,
    dismissError
  }
}
