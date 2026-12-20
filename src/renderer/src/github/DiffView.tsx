import type { GitDiffPreview } from '@shared/contracts'
import './github.css'

interface DiffViewProps {
  preview: GitDiffPreview | null
  loading: boolean
  error: string | null
}

/** Keeps the DOM small for very large diffs; the note below explains the cut. */
const MAX_RENDER_LINES = 4000

function lineClass(line: string): string {
  if (
    line.startsWith('diff ') ||
    line.startsWith('index ') ||
    line.startsWith('--- ') ||
    line.startsWith('+++ ') ||
    line.startsWith('new file') ||
    line.startsWith('deleted file') ||
    line.startsWith('similarity ') ||
    line.startsWith('rename ') ||
    line.startsWith('Binary files') ||
    line.startsWith('GIT binary patch')
  ) {
    return 'git-diff__line git-diff__line--meta'
  }
  if (line.startsWith('@@')) return 'git-diff__line git-diff__line--hunk'
  if (line.startsWith('+')) return 'git-diff__line git-diff__line--add'
  if (line.startsWith('-')) return 'git-diff__line git-diff__line--del'
  return 'git-diff__line'
}

/** Shows the real unified diff for one changed file. */
export function DiffView({ preview, loading, error }: DiffViewProps) {
  if (loading) {
    return (
      <div className="git-detail__state" role="status">
        Loading diff…
      </div>
    )
  }
  if (error) {
    return (
      <div className="git-detail__state git-detail__state--error" role="alert">
        {error}
      </div>
    )
  }
  if (!preview) return null

  if (preview.binary) {
    return <div className="git-detail__state">This is a binary file. There is no text diff to show.</div>
  }
  if (preview.diff.trim().length === 0) {
    return (
      <div className="git-detail__state">
        {preview.truncated
          ? 'This file is too large to preview here. Open it in the editor to see the changes.'
          : 'Git reported no text changes for this file. It may be a rename, a mode change, or an empty file.'}
      </div>
    )
  }

  const lines = preview.diff.split(/\r?\n/)
  const shown = lines.slice(0, MAX_RENDER_LINES)

  return (
    <div className="git-diff" role="region" aria-label={`Diff for ${preview.path}`}>
      <pre className="git-diff__pre">
        {shown.map((line, index) => (
          <span key={index} className={lineClass(line)}>
            {line.length > 0 ? line : ' '}
            {'\n'}
          </span>
        ))}
      </pre>
      {(preview.truncated || lines.length > MAX_RENDER_LINES) && (
        <p className="git-diff__note">
          This preview is shortened. The full change is in git and on disk.
        </p>
      )}
    </div>
  )
}
