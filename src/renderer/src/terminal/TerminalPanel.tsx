import { useEffect, useRef, useState, type FormEvent } from 'react'
import { CircleExclamationPoint, ExternalLink, Play, Plus, Trash2, X } from 'lucide-react'
import type { TerminalController } from './useTerminal'
import { PanelEmptyState } from '@renderer/ui/EmptyState'
import './terminal.css'

interface TerminalPanelProps {
  controller: TerminalController
}

/**
 * The bottom terminal panel: shell tabs, real shell input and output, Run
 * buttons for the command lines found in the folder, and a drag handle to
 * change the panel height. The shell runs in the main process inside the open
 * folder; this view only sends input text and shows output.
 */
export function TerminalPanel({ controller }: TerminalPanelProps) {
  const { tabs, activeId, activeTab, open, height } = controller
  const [input, setInput] = useState('')
  const [history, setHistory] = useState<string[]>([])
  const [historyIndex, setHistoryIndex] = useState<number | null>(null)
  const outputRef = useRef<HTMLPreElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const dragRef = useRef<{ startY: number; startHeight: number } | null>(null)
  const outputLength = activeTab?.output.length ?? 0
  const exited = activeTab?.exited ?? false

  // Keep the latest output in view unless the user scrolled up to read.
  useEffect(() => {
    const element = outputRef.current
    if (!element) return
    const nearBottom = element.scrollHeight - element.scrollTop - element.clientHeight < 80
    if (nearBottom || outputLength > 0) {
      if (nearBottom) element.scrollTop = element.scrollHeight
    }
  }, [outputLength, activeId])

  // Focus the input when a tab is created or switched.
  useEffect(() => {
    if (open && !exited) inputRef.current?.focus()
  }, [open, activeId, exited])

  // Drag the top edge to resize the panel.
  useEffect(() => {
    const handleMove = (event: PointerEvent): void => {
      const drag = dragRef.current
      if (!drag) return
      controller.setHeight(drag.startHeight - (event.clientY - drag.startY))
    }
    const handleUp = (): void => {
      dragRef.current = null
    }
    window.addEventListener('pointermove', handleMove)
    window.addEventListener('pointerup', handleUp)
    return () => {
      window.removeEventListener('pointermove', handleMove)
      window.removeEventListener('pointerup', handleUp)
    }
  }, [controller])

  if (!open) return null

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault()
    if (exited || !activeId) return
    const line = input
    setInput('')
    setHistoryIndex(null)
    if (line.trim().length > 0) {
      setHistory((current) => [...current.slice(-99), line])
    }
    await controller.write(`${line}\n`)
  }

  const recallHistory = (direction: -1 | 1): void => {
    if (history.length === 0) return
    const currentIndex = historyIndex === null ? history.length : historyIndex
    const nextIndex = Math.min(history.length, Math.max(0, currentIndex + direction))
    if (nextIndex === history.length) {
      setHistoryIndex(null)
      setInput('')
      return
    }
    setHistoryIndex(nextIndex)
    setInput(history[nextIndex] ?? '')
  }

  return (
    <section className="terminal-panel" aria-label="Terminal" style={{ height }}>
      <div
        className="terminal-panel__resize"
        role="separator"
        aria-orientation="horizontal"
        aria-label="Resize terminal panel"
        onPointerDown={(event) => {
          dragRef.current = { startY: event.clientY, startHeight: height }
          event.currentTarget.setPointerCapture?.(event.pointerId)
        }}
      />

      <header className="terminal-panel__head">
        <div className="terminal-tabs" role="tablist" aria-label="Terminal tabs">
          {tabs.map((tab) => (
            <div
              key={tab.id}
              className={`terminal-tab${tab.id === activeId ? ' terminal-tab--active' : ''}${tab.exited ? ' terminal-tab--exited' : ''}`}
            >
              <button
                type="button"
                role="tab"
                aria-selected={tab.id === activeId}
                className="terminal-tab__label"
                title={tab.exited ? `${tab.title} (stopped)` : tab.title}
                onClick={() => controller.select(tab.id)}
              >
                {tab.shellLabel} {tab.exited ? '· stopped' : ''}
              </button>
              <button
                type="button"
                className="terminal-tab__close"
                aria-label={`Close ${tab.title}`}
                title="Stop and close this terminal"
                onClick={() => void controller.closeTab(tab.id)}
              >
                <X size={12} aria-hidden="true" />
              </button>
            </div>
          ))}
          <button
            type="button"
            className="terminal-icon-button"
            title="New terminal"
            aria-label="New terminal"
            onClick={() => void controller.create()}
          >
            <Plus size={14} aria-hidden="true" />
          </button>
        </div>

        <div className="terminal-panel__tools">
          {controller.commands.map((command) => (
            <button
              key={command.id}
              type="button"
              className="terminal-run"
              title={command.description}
              onClick={() => void controller.runCommand(command.command)}
            >
              <Play size={12} aria-hidden="true" />
              {command.label}
            </button>
          ))}
          <button
            type="button"
            className="terminal-icon-button"
            title="Clear the terminal view"
            aria-label="Clear the terminal view"
            disabled={!activeTab}
            onClick={controller.clearActive}
          >
            <Trash2 size={14} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="terminal-icon-button"
            title="Stop this terminal"
            aria-label="Stop this terminal"
            disabled={!activeId}
            onClick={() => void controller.killActive()}
          >
            <X size={14} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="terminal-icon-button"
            title="Hide the terminal panel (shells keep running)"
            aria-label="Hide the terminal panel"
            onClick={controller.close}
          >
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      </header>

      <div className="terminal-panel__body">
        {controller.startError && (
          <div className="terminal-error" role="alert">
            <CircleExclamationPoint size={16} aria-hidden="true" />
            <div className="terminal-error__text">
              <strong>Terminal could not start</strong>
              <span>{controller.startError.message}</span>
              {controller.startError.helpUrl && (
                <button
                  type="button"
                  className="terminal-error__link"
                  onClick={() =>
                    void window.cometflow.app
                      .openExternal(controller.startError?.helpUrl ?? '')
                      .catch(() => undefined)
                  }
                >
                  <ExternalLink size={13} aria-hidden="true" />
                  Get help with the shell
                </button>
              )}
            </div>
            <button
              type="button"
              className="terminal-icon-button"
              aria-label="Dismiss"
              onClick={controller.dismissError}
            >
              <X size={14} aria-hidden="true" />
            </button>
          </div>
        )}

        {!activeTab && tabs.length === 0 && !controller.startError && (
          <PanelEmptyState
            title="No terminal is open"
            description="Start a shell in the open folder to run commands and see their output."
            actionLabel="New terminal"
            onAction={() => void controller.create()}
          />
        )}

        {activeTab && (
          <>
            <pre className="terminal-output" ref={outputRef} aria-label="Terminal output" tabIndex={0}>
              {activeTab.output.length > 0 ? activeTab.output : activeTab.exited ? '' : 'Shell started.\n'}
              {activeTab.exited && (
                <span className="terminal-output__exit">
                  {'\n'}
                  {activeTab.exitMessage ??
                    `Shell exited${activeTab.exitCode !== null ? ` with code ${activeTab.exitCode}` : ''}.`}
                  {'\n'}
                </span>
              )}
            </pre>
            {!exited && (
              <form className="terminal-input-row" onSubmit={(event) => void submit(event)}>
                <span className="terminal-input-row__prompt" aria-hidden="true">
                  $
                </span>
                <input
                  ref={inputRef}
                  className="terminal-input"
                  type="text"
                  value={input}
                  placeholder="Type a command and press Enter"
                  aria-label="Terminal command"
                  autoComplete="off"
                  spellCheck={false}
                  onChange={(event) => {
                    setInput(event.target.value)
                    setHistoryIndex(null)
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'ArrowUp') {
                      event.preventDefault()
                      recallHistory(-1)
                    } else if (event.key === 'ArrowDown') {
                      event.preventDefault()
                      recallHistory(1)
                    } else if (event.ctrlKey && event.key.toLowerCase() === 'l') {
                      event.preventDefault()
                      controller.clearActive()
                    }
                  }}
                />
              </form>
            )}
          </>
        )}
      </div>
    </section>
  )
}
