import { useEffect, useRef, useState, type FormEvent } from 'react'
import { CircleExclamationPoint, ExternalLink, Play, Plus, Trash2, X } from 'lucide-react'
import type { TerminalController, TerminalPane, TerminalTab } from './useTerminal'
import { PanelEmptyState } from '@renderer/ui/EmptyState'
import './terminal.css'

interface TerminalPanelProps {
  controller: TerminalController
}

interface TerminalPaneViewProps {
  controller: TerminalController
  pane: TerminalPane
  tabs: TerminalTab[]
  activeTab: TerminalTab | null
  split: boolean
}

function TerminalPaneView({ controller, pane, tabs, activeTab, split }: TerminalPaneViewProps) {
  const [input, setInput] = useState('')
  const [history, setHistory] = useState<string[]>([])
  const [historyIndex, setHistoryIndex] = useState<number | null>(null)
  const outputRef = useRef<HTMLPreElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const outputLength = activeTab?.output.length ?? 0
  const exited = activeTab?.exited ?? false
  const paneTabs = tabs.filter((tab) => tab.pane === pane)
  const primary = pane === 'primary'
  const activeId = activeTab?.id ?? null

  useEffect(() => {
    const element = outputRef.current
    if (!element) return
    const nearBottom = element.scrollHeight - element.scrollTop - element.clientHeight < 80
    if (nearBottom) element.scrollTop = element.scrollHeight
  }, [outputLength, activeId])

  useEffect(() => {
    if (controller.open && !exited) inputRef.current?.focus()
  }, [controller.open, activeId, exited])

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault()
    if (exited || !activeId) return
    const line = input
    setInput('')
    setHistoryIndex(null)
    if (line.trim().length > 0) {
      setHistory((current) => [...current.slice(-99), line])
    }
    await controller.write(`${line}\n`, pane)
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
    <div className={`terminal-pane${primary ? '' : ' terminal-pane--secondary'}`} onClick={() => { if (!exited) inputRef.current?.focus() }}>
      <div className="terminal-pane__head">
        <div className="terminal-tabs" role="tablist" aria-label={primary ? 'Terminal tabs' : 'Terminal tabs (split)'}>
          {paneTabs.map((tab) => (
            <div key={tab.id} className={`terminal-tab${tab.id === activeId ? ' terminal-tab--active' : ''}${tab.exited ? ' terminal-tab--exited' : ''}`}>
              <button type="button" role="tab" aria-selected={tab.id === activeId} className="terminal-tab__label" title={tab.exited ? `${tab.title} (stopped)` : tab.title} onClick={() => controller.select(tab.id)}>
                {tab.shellLabel} {tab.exited ? '· stopped' : ''}
              </button>
              <button type="button" className="terminal-tab__close" aria-label={`Close ${tab.title}`} title="Stop and close this terminal" onClick={() => void controller.closeTab(tab.id)}>
                <X size={12} aria-hidden="true" />
              </button>
            </div>
          ))}
          <button type="button" className="terminal-icon-button" title={primary ? 'New terminal' : 'New terminal in the split pane'} aria-label={primary ? 'New terminal' : 'New split terminal'} onClick={() => void controller.create(pane)}>
            <Plus size={14} aria-hidden="true" />
          </button>
        </div>
        <div className="terminal-panel__tools">
          <button type="button" className="terminal-icon-button" title="Clear this pane" aria-label={primary ? 'Clear the terminal view' : 'Clear the split terminal view'} disabled={!activeTab} onClick={() => controller.clearActive(pane)}>
            <Trash2 size={14} aria-hidden="true" />
          </button>
          <button type="button" className="terminal-icon-button" title="Stop this shell" aria-label={primary ? 'Stop this terminal' : 'Stop the split terminal'} disabled={!activeId} onClick={() => void controller.killActive(pane)}>
            <X size={14} aria-hidden="true" />
          </button>
          {!primary && (
            <button type="button" className="terminal-icon-button" title="Close this pane (the other shell keeps running)" aria-label="Close split pane" onClick={() => void controller.closePane('secondary')}>
              <X size={14} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
      {!activeTab && paneTabs.length === 0 && !controller.startError && (
        <PanelEmptyState
          title={primary ? 'No terminal is open' : 'No shell in this pane'}
          description={primary ? 'Start a shell in the open folder to run commands and see their output.' : 'This pane has its own shell and tabs.'}
          actionLabel="New terminal"
          onAction={() => void controller.create(pane)}
        />
      )}
      {activeTab && (
        <>
          <pre className="terminal-output" ref={outputRef} aria-label={primary ? 'Terminal output' : 'Terminal output (split)'} tabIndex={0}>
            {activeTab.output.length > 0 ? activeTab.output : activeTab.exited ? '' : 'Shell started.\n'}
            {activeTab.exited && (
              <span className="terminal-output__exit">
                {'\n'}
                {activeTab.exitMessage ?? `Shell exited${activeTab.exitCode !== null ? ` with code ${activeTab.exitCode}` : ''}.`}
                {'\n'}
              </span>
            )}
          </pre>
          {!exited && (
            <form className="terminal-input-row" onSubmit={(event) => void submit(event)}>
              <span className="terminal-input-row__prompt" aria-hidden="true">$</span>
              <input ref={inputRef} className="terminal-input" type="text" value={input} placeholder="Type a command and press Enter" aria-label={primary ? 'Terminal command' : 'Terminal command (split)'} autoComplete="off" spellCheck={false} onChange={(event) => { setInput(event.target.value); setHistoryIndex(null) }} onKeyDown={(event) => { if (event.key === 'ArrowUp') { event.preventDefault(); recallHistory(-1) } else if (event.key === 'ArrowDown') { event.preventDefault(); recallHistory(1) } else if (event.ctrlKey && event.key.toLowerCase() === 'l') { event.preventDefault(); controller.clearActive(pane) } }} />
            </form>
          )}
        </>
      )}
      {split && !primary && !activeTab && paneTabs.length > 0 && (
        <p className="terminal-empty">Choose a tab or start a new terminal.</p>
      )}
    </div>
  )
}

export function TerminalPanel({ controller }: TerminalPanelProps) {
  const { tabs, activeTab, secondaryTab, split, splitRatio, height } = controller
  const dragRef = useRef<{ startY: number; startHeight: number } | null>(null)
  const splitDragRef = useRef<{ startX: number; startRatio: number; width: number } | null>(null)
  const splitRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const handleMove = (event: PointerEvent): void => {
      const drag = dragRef.current
      if (drag) {
        controller.setHeight(drag.startHeight - (event.clientY - drag.startY))
        return
      }
      const splitDrag = splitDragRef.current
      if (splitDrag && splitDrag.width > 0) {
        const delta = ((event.clientX - splitDrag.startX) / splitDrag.width) * 100
        controller.setSplitRatio(splitDrag.startRatio + delta)
      }
    }
    const handleUp = (): void => {
      dragRef.current = null
      splitDragRef.current = null
    }
    window.addEventListener('pointermove', handleMove)
    window.addEventListener('pointerup', handleUp)
    return () => {
      window.removeEventListener('pointermove', handleMove)
      window.removeEventListener('pointerup', handleUp)
    }
  }, [controller])

  if (!controller.open) return null

  return (
    <section className="terminal-panel" aria-label="Terminal" style={{ height }}>
      <div className="terminal-panel__resize" role="separator" aria-orientation="horizontal" aria-label="Resize terminal panel" onPointerDown={(event) => { dragRef.current = { startY: event.clientY, startHeight: height }; event.currentTarget.setPointerCapture?.(event.pointerId) }} />
      <header className="terminal-panel__head">
        <div className="terminal-panel__title">
          <strong>Terminal</strong>
          {split && <span className="terminal-panel__hint">Two shells</span>}
        </div>
        <div className="terminal-panel__tools">
          {controller.commands.map((command) => (
            <button key={command.id} type="button" className="terminal-run" title={command.description} onClick={() => void controller.runCommand(command.command)}>
              <Play size={12} aria-hidden="true" />
              {command.label}
            </button>
          ))}
          <button type="button" className="terminal-icon-button terminal-icon-button--text" title={split ? 'Close the split pane' : 'Split terminal: add a second shell'} aria-label="Split terminal" aria-pressed={split} onClick={() => void controller.toggleSplit()}>
            Split
          </button>
          <button type="button" className="terminal-icon-button" title="Hide the terminal panel (shells keep running)" aria-label="Hide the terminal panel" onClick={controller.close}>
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
                <button type="button" className="terminal-error__link" onClick={() => void window.cometflow.app.openExternal(controller.startError?.helpUrl ?? '').catch(() => undefined)}>
                  <ExternalLink size={13} aria-hidden="true" />
                  Get help with the shell
                </button>
              )}
            </div>
            <button type="button" className="terminal-icon-button" aria-label="Dismiss" onClick={controller.dismissError}>
              <X size={14} aria-hidden="true" />
            </button>
          </div>
        )}
        <div className={`terminal-split${split ? ' terminal-split--on' : ''}`} ref={splitRef}>
          <div className="terminal-split__pane" style={{ flex: split ? `${splitRatio} 1 0%` : '1 1 0%' }}>
            <TerminalPaneView controller={controller} pane="primary" tabs={tabs} activeTab={activeTab} split={split} />
          </div>
          {split && (
            <>
              <div
                className="terminal-split__divider"
                role="separator"
                aria-orientation="vertical"
                aria-label="Resize split terminal panes"
                onPointerDown={(event) => {
                  const width = splitRef.current?.getBoundingClientRect().width ?? 0
                  splitDragRef.current = { startX: event.clientX, startRatio: splitRatio, width }
                  event.currentTarget.setPointerCapture?.(event.pointerId)
                }}
              />
              <div className="terminal-split__pane" style={{ flex: `${100 - splitRatio} 1 0%` }}>
                <TerminalPaneView controller={controller} pane="secondary" tabs={tabs} activeTab={secondaryTab} split={split} />
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  )
}