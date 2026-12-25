import { BadgeInfo, CircleExclamationPoint, CircleX, X } from 'lucide-react'
import type { EditorProblem } from './MonacoEditor'
import { PanelEmptyState } from '@renderer/ui/EmptyState'
import './editor.css'

export interface LspProblemItem {
  level: 'error' | 'warning' | 'info' | 'hint'
  file: string
  line: number
  message: string
}

interface ProblemsPanelProps {
  problems?: EditorProblem[]
  diagnostics?: LspProblemItem[]
  onSelect?: (problem: EditorProblem) => void
  onOpen?: (item: LspProblemItem) => void
  onClose?: () => void
  onLintProject?: () => void
}

const LEVEL_ICON = {
  error: CircleX,
  warning: CircleExclamationPoint,
  info: BadgeInfo,
  hint: BadgeInfo
} as const

const LEVEL_CLASS: Record<LspProblemItem['level'], string> = {
  error: 'error',
  warning: 'warning',
  info: 'info',
  hint: 'info'
}

/**
 * Shows diagnostics from Monaco's built-in services and from running language
 * servers. Clicking an item opens its file at the reported line.
 */
export function ProblemsPanel({
  problems = [],
  diagnostics = [],
  onSelect,
  onOpen,
  onClose,
  onLintProject
}: ProblemsPanelProps) {
  const lspItems: LspProblemItem[] = diagnostics.length
    ? diagnostics
    : problems.map((problem) => ({
        level: problem.severity === 'warning' ? 'warning' : problem.severity === 'info' ? 'info' : 'error',
        file: problem.path,
        line: problem.line,
        message: problem.message
      }))

  return (
    <section className="problems" aria-label="Problems">
      <header className="problems__head">
        <h2 className="problems__title">
          Problems
          <span className="problems__count">{lspItems.length}</span>
        </h2>
        {onLintProject ? (
          <button
            type="button"
            className="icon-button icon-button--small"
            onClick={onLintProject}
            aria-label="Lint project"
            title="Lint project"
          >
            Lint
          </button>
        ) : null}
        {onClose ? (
          <button
            type="button"
            className="icon-button icon-button--small"
            onClick={onClose}
            aria-label="Close problems panel"
            title="Close problems panel"
          >
            <X size={14} aria-hidden="true" />
          </button>
        ) : null}
      </header>

      {lspItems.length === 0 ? (
        <PanelEmptyState
          title="No problems detected"
          description="Problems appear here when language servers or Monaco's language services find an issue."
          actionLabel={onLintProject ? 'Lint project' : undefined}
          onAction={onLintProject}
        />
      ) : (
        <ul className="problems__list">
          {lspItems.map((item, index) => {
            const Icon = LEVEL_ICON[item.level]
            return (
              <li key={`${item.file}:${item.line}:${index}`}>
                <button
                  type="button"
                  className={`problems__item problems__item--${LEVEL_CLASS[item.level]}`}
                  onClick={() => {
                    if (onOpen) {
                      onOpen(item)
                    } else if (onSelect && problems[index]) {
                      onSelect(problems[index])
                    }
                  }}
                  title={`Open ${item.file} at line ${item.line}`}
                >
                  <Icon size={14} aria-hidden="true" />
                  <span className="problems__message">{item.message}</span>
                  <span className="problems__where">
                    {item.file}:{item.line}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}

      <p className="problems__note">
        Live checks use Monaco&apos;s built-in language services and running language servers.
      </p>
    </section>
  )
}
