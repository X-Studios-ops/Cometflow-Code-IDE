import { useCallback, useEffect, useRef, useState } from 'react'
import type { RunCommand } from '@shared/terminal'
import { userMessageFromError } from '@shared/errors'

/** Keep each tab's scrollback bounded so long-running builds cannot grow memory forever. */
const MAX_OUTPUT_CHARS = 200_000
const MIN_HEIGHT = 140
const MAX_HEIGHT = 620
const DEFAULT_HEIGHT = 260

export interface TerminalTab {
  id: string
  title: string
  shellLabel: string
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
  commands: RunCommand[]
  startError: TerminalStartError | null
  setHeight: (height: number) => void
  toggle: () => void
  close: () => void
  create: (command?: string) => Promise<void>
  runCommand: (command: string) => Promise<void>
  write: (data: string) => Promise<boolean>
  killActive: () => Promise<void>
  clearActive: () => void
  select: (id: string) => void
  closeTab: (id: string) => Promise<void>
  dismissError: () => void
}

function appendOutput(current: string, text: string): string {
  const next = current + text
  if (next.length <= MAX_OUTPUT_CHARS) return next
  return `… earlier output was dropped …\n${next.slice(next.length - MAX_OUTPUT_CHARS)}`
}

/**
 * State for the integrated terminal panel: shell instances, scrollback,
 * panel height, and the run commands detected for the open folder. Terminals
 * belong to the open folder and reset when it changes.
 */
export function useTerminal(folderPath: string | null): TerminalController {
  const [open, setOpen] = useState(false)
  const [height, setHeightState] = useState(DEFAULT_HEIGHT)
  const [tabs, setTabs] = useState<TerminalTab[]>([])
  const [activeId, setActiveId] = useState<string | null>(null)
  const [commands, setCommands] = useState<RunCommand[]>([])
  const [startError, setStartError] = useState<TerminalStartError | null>(null)
  const counterRef = useRef(0)
  const tabsRef = useRef(tabs)
  const activeIdRef = useRef(activeId)

  useEffect(() => {
    tabsRef.current = tabs
  }, [tabs])

  useEffect(() => {
    activeIdRef.current = activeId
  }, [activeId])

  // Output and exit events arrive from the main process for every shell.
  useEffect(
    () =>
      window.cometflow.terminal.onEvent((event) => {
        setTabs((current) =>
          current.map((tab) => {
            if (tab.id !== event.id) return tab
            if (event.type === 'data') {
              const previous = ((window as unknown) as { __cometflowTerminalOutput?: string }).__cometflowTerminalOutput ?? ''
              ;((window as unknown) as { __cometflowTerminalOutput?: string }).__cometflowTerminalOutput = appendOutput(previous, event.text)
              return { ...tab, output: appendOutput(tab.output, event.text) }
            }
            return { ...tab, exited: true, exitCode: event.exitCode, exitMessage: event.message }
          })
        )
      }),
    []
  )

  // The shells live in the main process for one folder only, so drop the old tabs.
  useEffect(() => {
    setTabs([])
    setActiveId(null)
    setStartError(null)
    setOpen(false)
    ;((window as unknown) as { __cometflowTerminalOutput?: string }).__cometflowTerminalOutput = ''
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

  const create = useCallback(
    async (command?: string): Promise<void> => {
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
        setStartError(null)
        setTabs((current) => [
          ...current,
          {
            id,
            title,
            shellLabel: result.shellLabel ?? 'Shell',
            output: '',
            exited: false,
            exitCode: null,
            exitMessage: null
          }
        ])
        setActiveId(id)
        setOpen(true)
        if (command) {
          await window.cometflow.terminal.write(id, `${command}\n`)
        }
      } catch (caught) {
        setStartError({ message: userMessageFromError(caught), helpUrl: null })
        setOpen(true)
      }
    },
    [folderPath]
  )

  const runCommand = useCallback(
    async (command: string): Promise<void> => {
      const active = tabsRef.current.find((tab) => tab.id === activeIdRef.current)
      if (active && !active.exited) {
        setOpen(true)
        await window.cometflow.terminal.write(active.id, `${command}\n`)
        return
      }
      await create(command)
    },
    [create]
  )

  const write = useCallback(async (data: string): Promise<boolean> => {
    const id = activeIdRef.current
    if (!id) return false
    try {
      return await window.cometflow.terminal.write(id, data)
    } catch {
      return false
    }
  }, [])

  const killTab = useCallback(async (id: string): Promise<void> => {
    setTabs((current) => {
      const next = current.filter((tab) => tab.id !== id)
      if (activeIdRef.current === id) {
        const nextActive = next[next.length - 1]?.id ?? null
        activeIdRef.current = nextActive
        setActiveId(nextActive)
      }
      return next
    })
    try {
      await window.cometflow.terminal.kill(id)
    } catch {
      // The shell may already be gone.
    }
  }, [])

  const killActive = useCallback(async (): Promise<void> => {
    const id = activeIdRef.current
    if (id) await killTab(id)
  }, [killTab])

  const clearActive = useCallback(() => {
    const id = activeIdRef.current
    if (!id) return
    setTabs((current) => current.map((tab) => (tab.id === id ? { ...tab, output: '' } : tab)))
  }, [])

  const select = useCallback((id: string) => {
    setActiveId(id)
  }, [])

  const toggle = useCallback(() => {
    if (tabsRef.current.length === 0) {
      void create()
      return
    }
    setOpen((value) => !value)
  }, [create])

  const close = useCallback(() => setOpen(false), [])
  const dismissError = useCallback(() => setStartError(null), [])

  const activeTab = tabs.find((tab) => tab.id === activeId) ?? null

  return {
    open,
    height,
    tabs,
    activeId,
    activeTab,
    commands,
    startError,
    setHeight,
    toggle,
    close,
    create,
    runCommand,
    write,
    killActive,
    clearActive,
    select,
    closeTab: killTab,
    dismissError
  }
}
