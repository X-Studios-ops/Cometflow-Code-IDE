import { BadgeInfo, CircleExclamationPoint, CircleX, X } from 'lucide-react'
import type { EditorProblem } from './MonacoEditor'
import { PanelEmptyState } from '@renderer/ui/EmptyState'
import './editor.css'

interface ProblemsPanelProps {
  problems: EditorProblem[]
  onSelect: (problem: EditorProblem) => void
  onClose: () => void
  onLintProject?: () => void
}

const SEVERITY_ICON = {
  error: CircleX,
  warning: CircleExclamationPoint,
  info: BadgeInfo
} as const

/**
 * Shows the real diagnostics that Monaco's bundled language services report
 * for open files. Nothing here is invented: an empty list means no checks found
 * a problem in the files that support live checks.
 */
export function ProblemsPanel({ problems, onSelect, onClose, onLintProject }: ProblemsPanelProps) {
  return (
    <section className="problems" aria-label="Problems">
      <header className="problems__head">
        <h2 className="problems__title">
          Problems
          <span className="problems__count">{problems.length}</span>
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
        <button
          type="button"
          className="icon-button icon-button--small"
          onClick={onClose}
          aria-label="Close problems panel"
          title="Close problems panel"
        >
          <X size={14} aria-hidden="true" />
        </button>
      </header>

      {problems.length === 0 ? (
        <PanelEmptyState
          title="No problems detected"
          description="Problems appear here when Monaco's language services find an issue in an open file."
          actionLabel={onLintProject ? 'Lint project' : undefined}
          onAction={onLintProject}
        />
      ) : (
        <ul className="problems__list">
          {problems.map((problem) => {
            const Icon = SEVERITY_ICON[problem.severity]
            return (
              <li key={`${problem.path}:${problem.line}:${problem.column}:${problem.message}`}>
                <button
                  type="button"
                  className={`problems__item problems__item--${problem.severity}`}
                  onClick={() => onSelect(problem)}
                  title={`Open ${problem.path} at line ${problem.line}`}
                >
                  <Icon size={14} aria-hidden="true" />
                  <span className="problems__message">{problem.message}</span>
                  <span className="problems__where">
                    {problem.path}:{problem.line}:{problem.column}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}

      <p className="problems__note">
        Live checks use Monaco&apos;s built-in language services for TypeScript, JavaScript, JSON,
        CSS, and HTML. Other file types are not checked.
      </p>
    </section>
  )
}
