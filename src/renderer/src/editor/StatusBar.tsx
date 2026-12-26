import { CircleExclamationPoint, Copy, Map as MapIcon, Moon, Search, Sparkles, SquareTerminal, Sun, TextWrap } from 'lucide-react'
import { useState } from 'react'
import type { EditorTheme } from '@shared/contracts'
import { formatFileSize, languageLabel, type LanguageId } from '@shared/project'
import type { EditorCursor, EditorProblem } from './MonacoEditor'
import './editor.css'

interface StatusBarProps {
  cursor: EditorCursor | null
  language: LanguageId | null
  sizeBytes: number | null
  problems: EditorProblem[]
  problemsOpen: boolean
  searchOpen: boolean
  terminalOpen: boolean
  theme: EditorTheme
  wordWrap: boolean
  minimap: boolean
  hasTab: boolean
  autocompleteEnabled: boolean
  autocompleteAvailable: boolean
  autocompleteTooltip: string
  lspStatus?: string | null
  processMetrics?: { ramBytes: number; cpuPercent: number } | null
  environmentLabel?: string | null
  environmentCommands?: string[]
  onRestartLsp?: () => void
  onToggleAutocomplete: () => void
  onToggleTheme: () => void
  onToggleWordWrap: () => void
  onToggleMinimap: () => void
  onToggleProblems: () => void
  onToggleSearch: () => void
  onToggleTerminal: () => void
}

function problemSummary(problems: EditorProblem[]): string {
  if (problems.length === 0) return 'No problems'

  const errors = problems.filter((problem) => problem.severity === 'error').length
  const warnings = problems.filter((problem) => problem.severity === 'warning').length
  const others = problems.length - errors - warnings

  const parts: string[] = []
  if (errors > 0) parts.push(`${errors} ${errors === 1 ? 'error' : 'errors'}`)
  if (warnings > 0) parts.push(`${warnings} ${warnings === 1 ? 'warning' : 'warnings'}`)
  if (others > 0 || parts.length === 0) parts.push(`${others} ${others === 1 ? 'note' : 'notes'}`)
  return parts.join(', ')
}

export function StatusBar({
  cursor,
  language,
  sizeBytes,
  problems,
  problemsOpen,
  searchOpen,
  terminalOpen,
  theme,
  wordWrap,
  minimap,
  hasTab,
  autocompleteEnabled,
  autocompleteAvailable,
  autocompleteTooltip,
  lspStatus,
  processMetrics,
  environmentLabel,
  environmentCommands,
  onRestartLsp,
  onToggleAutocomplete,
  onToggleTheme,
  onToggleWordWrap,
  onToggleMinimap,
  onToggleProblems,
  onToggleSearch,
  onToggleTerminal
}: StatusBarProps) {
  const hasErrors = problems.some((problem) => problem.severity === 'error')
  const [envOpen, setEnvOpen] = useState(false)

  return (
    <footer className="status-bar" aria-label="Editor status">
      <div className="status-bar__group">
        <span className="status-item status-item--static">
          {hasTab && cursor ? `Ln ${cursor.line}, Col ${cursor.column}` : 'Ln —, Col —'}
        </span>
        <span className="status-item status-item--static">{language ? languageLabel(language) : 'No file'}</span>
        <span className="status-item status-item--static">
          {sizeBytes !== null ? formatFileSize(sizeBytes) : '—'}
        </span>
      </div>

      <div className="status-bar__group">
        <button
          type="button"
          className={`status-item status-item--button status-item--search${searchOpen ? ' status-item--active' : ''}`}
          onClick={onToggleSearch}
          aria-pressed={searchOpen}
          aria-label="Search"
          title="Search across the open folder"
        >
          <Search size={13} aria-hidden="true" />
          <span>Search</span>
        </button>
        <button
          type="button"
          className={`status-item status-item--button status-item--terminal${terminalOpen ? ' status-item--active' : ''}`}
          onClick={onToggleTerminal}
          aria-pressed={terminalOpen}
          aria-label="Terminal"
          title="Show or hide the terminal"
        >
          <SquareTerminal size={13} aria-hidden="true" />
          <span>Terminal</span>
        </button>
        {processMetrics ? (
          <span className="status-item status-item--static status-item--metrics">
            RAM {Math.round(processMetrics.ramBytes / 1024 / 1024)} MB · CPU {processMetrics.cpuPercent.toFixed(1)}%
          </span>
        ) : null}
        {lspStatus ? (
          <button
            type="button"
            className="status-item status-item--button status-item--lsp"
            onClick={onRestartLsp}
            title="Restart language server"
          >
            <span>LSP: {lspStatus.replace(/-/g, ' ')}</span>
          </button>
        ) : null}
        <button
          type="button"
          className={`status-item status-item--button status-item--problems${problemsOpen ? ' status-item--active' : ''}${hasErrors ? ' status-item--error' : ''}`}
          onClick={onToggleProblems}
          aria-pressed={problemsOpen}
          aria-label={`Problems: ${problemSummary(problems)}`}
          title="Show or hide the problems panel"
        >
          <CircleExclamationPoint size={13} aria-hidden="true" />
          <span>{problemSummary(problems)}</span>
        </button>
        <button
          type="button"
          className={`status-item status-item--button status-item--wrap${wordWrap ? ' status-item--active' : ''}`}
          onClick={onToggleWordWrap}
          aria-pressed={wordWrap}
          aria-label="Word wrap"
          title={wordWrap ? 'Word wrap is on' : 'Word wrap is off'}
        >
          <TextWrap size={13} aria-hidden="true" />
          <span>Wrap</span>
        </button>
        <button
          type="button"
          className={`status-item status-item--button status-item--minimap${minimap ? ' status-item--active' : ''}`}
          onClick={onToggleMinimap}
          aria-pressed={minimap}
          aria-label="Minimap"
          title={minimap ? 'Minimap is on' : 'Minimap is off'}
        >
          <MapIcon size={13} aria-hidden="true" />
          <span>Minimap</span>
        </button>
        <button
          type="button"
          className={`status-item status-item--button status-item--autocomplete${autocompleteEnabled && autocompleteAvailable ? ' status-item--active' : ''}`}
          onClick={onToggleAutocomplete}
          aria-pressed={autocompleteEnabled}
          aria-label="Autocomplete"
          title={autocompleteTooltip}
        >
          <Sparkles size={13} aria-hidden="true" />
          <span>{autocompleteEnabled && autocompleteAvailable ? 'Autocomplete' : 'Autocomplete off'}</span>
        </button>
        {environmentLabel ? (
          <div className="status-item status-item--button status-item--env" style={{ position: 'relative' }}>
            <button type="button" title={environmentLabel} onClick={() => setEnvOpen((value) => !value)}>
              {environmentLabel}
            </button>
            {envOpen && (
              <div className="models-dialog" style={{ position: 'absolute', bottom: 28, right: 0, minWidth: 240 }}>
                {(environmentCommands ?? []).map((command, index) => (
                  <div key={index}>
                    <code>{command}</code>
                    <button type="button" onClick={() => void navigator.clipboard.writeText(command)}>
                      <Copy size={12} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : null}
        <button
          type="button"
          className="status-item status-item--button status-item--theme"
          onClick={onToggleTheme}
          title={theme === 'dark' ? 'Switch to the light editor theme' : 'Switch to the dark editor theme'}
        >
          {theme === 'dark' ? (
            <Sun size={13} aria-hidden="true" />
          ) : (
            <Moon size={13} aria-hidden="true" />
          )}
          <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
        </button>
      </div>
    </footer>
  )
}
