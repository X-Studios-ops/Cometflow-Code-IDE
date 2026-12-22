import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { ChevronDown, ChevronRight, CircleExclamationPoint, Replace, Search, X } from 'lucide-react'
import { userMessageFromError } from '@shared/errors'
import type { ProjectSearchResponse, SearchMatch } from '@shared/search'
import { ConfirmDialog } from './dialogs'
import { FileTypeIcon } from './fileIcons'
import { PanelEmptyState } from '@renderer/ui/EmptyState'
import './editor.css'

interface SearchViewProps {
  onClose: () => void
  onOpenMatch: (path: string, line: number, column: number) => void
  /** Called after files on disk changed, with the paths that were written. */
  onReplaced: (paths: string[]) => void
}

type ReplaceTarget = { kind: 'all' } | { kind: 'one'; path: string; match: SearchMatch }

interface SearchNotice {
  kind: 'ok' | 'error'
  message: string
}

function highlightedLine(match: SearchMatch): ReactNode {
  const start = Math.max(0, match.column - 1)
  const end = start + match.length
  const before = match.lineText.slice(0, start)
  const hit = match.lineText.slice(start, end)
  const after = match.lineText.slice(end)
  return (
    <>
      {before}
      <mark className="search-hit">{hit}</mark>
      {after}
    </>
  )
}

function fileName(path: string): string {
  const slash = path.lastIndexOf('/')
  return slash >= 0 ? path.slice(slash + 1) : path
}

/**
 * Project-wide search and replace inside the Code view. It replaces the
 * explorer sidebar while open. Results come from real files in the open
 * folder; replace asks for confirmation with the exact number of files and
 * matches that change.
 */
export function SearchView({ onClose, onOpenMatch, onReplaced }: SearchViewProps) {
  const [query, setQuery] = useState('')
  const [include, setInclude] = useState('')
  const [exclude, setExclude] = useState('')
  const [caseSensitive, setCaseSensitive] = useState(false)
  const [wholeWord, setWholeWord] = useState(false)
  const [regex, setRegex] = useState(false)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [replacement, setReplacement] = useState('')
  const [response, setResponse] = useState<ProjectSearchResponse | null>(null)
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<SearchNotice | null>(null)
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set<string>())
  const [confirm, setConfirm] = useState<ReplaceTarget | null>(null)
  const queryRef = useRef<HTMLInputElement>(null)
  const searchTokenRef = useRef(0)

  useEffect(() => {
    queryRef.current?.focus()
  }, [])

  const runSearch = useCallback(async (): Promise<void> => {
    const token = ++searchTokenRef.current
    setNotice(null)
    if (query.length === 0) {
      if (token === searchTokenRef.current) {
        setResponse(null)
        setError(null)
      }
      return
    }
    setLoading(true)
    try {
      const result = await window.cometflow.search.project({
        query,
        include,
        exclude,
        caseSensitive,
        regex,
        wholeWord
      })
      if (token !== searchTokenRef.current) return
      setResponse(result)
      setError(result.error)
    } catch (caught) {
      if (token !== searchTokenRef.current) return
      setResponse(null)
      setError(userMessageFromError(caught))
    } finally {
      if (token === searchTokenRef.current) setLoading(false)
    }
  }, [query, include, exclude, caseSensitive, wholeWord, regex])

  const cancelSearch = useCallback((): void => {
    searchTokenRef.current += 1
    setLoading(false)
  }, [])

  useEffect(() => {
    if (query.length === 0) return
    const timer = window.setTimeout(() => {
      void runSearch()
    }, 350)
    return () => window.clearTimeout(timer)
  }, [query, include, exclude, caseSensitive, regex, runSearch])

  const submitSearch = (event: FormEvent): void => {
    event.preventDefault()
    void runSearch()
  }

  const toggleFile = (path: string): void => {
    setCollapsed((current) => {
      const next = new Set(current)
      if (next.has(path)) next.delete(path)
      else next.add(path)
      return next
    })
  }

  const runReplace = async (target: ReplaceTarget): Promise<void> => {
    setConfirm(null)
    setBusy(true)
    setNotice(null)
    try {
      const result =
        target.kind === 'all'
          ? await window.cometflow.search.replaceAll({
              query,
              include,
              exclude,
              caseSensitive,
              regex,
              replacement
            })
          : await window.cometflow.search.replaceOne({
              path: target.path,
              line: target.match.line,
              column: target.match.column,
              length: target.match.length,
              query,
              caseSensitive,
              regex,
              replacement
            })
      setNotice({ kind: result.ok ? 'ok' : 'error', message: result.message })
      if (result.ok && result.filesChanged > 0) {
        onReplaced(result.files)
        await runSearch()
      }
    } catch (caught) {
      setNotice({ kind: 'error', message: userMessageFromError(caught) })
    } finally {
      setBusy(false)
    }
  }

  const totalMatches = response?.totalMatches ?? 0
  const fileCount = response?.files.length ?? 0
  const hasResults = response !== null && fileCount > 0 && error === null

  return (
    <aside className="sidebar sidebar--search" aria-label="Search in folder">
      <div className="search-view__head">
        <h2 className="sidebar__label search-view__title">Search</h2>
        <button
          type="button"
          className="icon-button icon-button--small"
          onClick={onClose}
          aria-label="Close search"
          title="Back to the explorer"
        >
          <X size={14} aria-hidden="true" />
        </button>
      </div>

      <form className="search-view__form" onSubmit={submitSearch}>
        <div className="search-view__box">
          <Search size={14} aria-hidden="true" className="search-view__box-icon" />
          <input
            ref={queryRef}
            className="search-view__input"
            type="text"
            value={query}
            placeholder="Search in folder"
            aria-label="Search text"
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => setQuery(event.target.value)}
          />
          <button
            type="button"
            className={`search-view__toggle${caseSensitive ? ' search-view__toggle--on' : ''}`}
            aria-pressed={caseSensitive}
            aria-label="Match case"
            title="Match case"
            onClick={() => setCaseSensitive((value) => !value)}
          >
            Aa
          </button>
          <button
            type="button"
            className={`search-view__toggle${regex ? ' search-view__toggle--on' : ''}`}
            aria-pressed={regex}
            aria-label="Use regular expression"
            title="Use regular expression"
            onClick={() => setRegex((value) => !value)}
          >
            .*
          </button>
          <button
            type="button"
            className={`search-view__toggle${wholeWord ? ' search-view__toggle--on' : ''}`}
            aria-pressed={wholeWord}
            aria-label="Match whole word"
            title="Match whole word"
            onClick={() => setWholeWord((value) => !value)}
          >
            ab
          </button>
        </div>

        <div className="search-view__row">
          <button
            type="button"
            className="search-view__filters-toggle"
            aria-expanded={filtersOpen}
            onClick={() => setFiltersOpen((open) => !open)}
          >
            {filtersOpen ? <ChevronDown size={13} aria-hidden="true" /> : <ChevronRight size={13} aria-hidden="true" />}
            Include / exclude files
          </button>
          <button type="submit" className="btn btn--primary btn--small" disabled={loading || busy}>
            {loading ? 'Searching…' : 'Search'}
          </button>
          {loading && (
            <button type="button" className="btn btn--ghost btn--small" onClick={cancelSearch}>
              Cancel
            </button>
          )}
        </div>

        {filtersOpen && (
          <div className="search-view__filters">
            <label className="search-view__label" htmlFor="search-include">
              Files to include
            </label>
            <input
              id="search-include"
              className="search-view__field"
              type="text"
              value={include}
              placeholder="for example *.ts, src/**"
              autoComplete="off"
              spellCheck={false}
              onChange={(event) => setInclude(event.target.value)}
            />
            <label className="search-view__label" htmlFor="search-exclude">
              Files to exclude
            </label>
            <input
              id="search-exclude"
              className="search-view__field"
              type="text"
              value={exclude}
              placeholder="for example *.test.ts, dist/**"
              autoComplete="off"
              spellCheck={false}
              onChange={(event) => setExclude(event.target.value)}
            />
            <p className="search-view__hint">
              Separate patterns with commas. <code>*</code> matches inside one folder, <code>**</code> across folders.
              node_modules, .git, dist, and build are always skipped.
            </p>
          </div>
        )}

        <div className="search-view__replace">
          <input
            className="search-view__field"
            type="text"
            value={replacement}
            placeholder="Replace with…"
            aria-label="Replacement text"
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => setReplacement(event.target.value)}
          />
          <button
            type="button"
            className="btn btn--small"
            disabled={!hasResults || busy}
            title="Replace every match in the listed files"
            onClick={() => setConfirm({ kind: 'all' })}
          >
            <Replace size={13} aria-hidden="true" />
            Replace all
          </button>
        </div>
      </form>

      {notice && (
        <div className={`search-view__notice search-view__notice--${notice.kind}`} role={notice.kind === 'ok' ? 'status' : 'alert'}>
          {notice.kind === 'error' && <CircleExclamationPoint size={14} aria-hidden="true" />}
          <span>{notice.message}</span>
        </div>
      )}

      {error && (
        <div className="search-view__notice search-view__notice--error" role="alert">
          <CircleExclamationPoint size={14} aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {response && !error && (
        <p className="search-view__summary" role="status">
          {totalMatches === 0
            ? `No matches in ${response.filesScanned} ${response.filesScanned === 1 ? 'file' : 'files'}.`
            : `${totalMatches}${response.truncated ? '+' : ''} ${totalMatches === 1 ? 'match' : 'matches'} in ${fileCount} ${fileCount === 1 ? 'file' : 'files'}`}
          {response.truncated ? ' (more results exist; narrow the search)' : ''}
        </p>
      )}

      {response && totalMatches === 0 && (
        <PanelEmptyState
          title="No results found"
          description="Try a different search term or adjust the include and exclude filters."
        />
      )}

      {response && fileCount > 0 && (
        <ul className="search-results">
          {response.files.map((file) => {
            const isCollapsed = collapsed.has(file.path)
            return (
              <li key={file.path} className="search-results__file">
                <button
                  type="button"
                  className="search-results__file-head"
                  aria-expanded={!isCollapsed}
                  onClick={() => toggleFile(file.path)}
                >
                  {isCollapsed ? (
                    <ChevronRight size={13} aria-hidden="true" />
                  ) : (
                    <ChevronDown size={13} aria-hidden="true" />
                  )}
                  <FileTypeIcon name={fileName(file.path)} size={14} />
                  <span className="search-results__file-name" title={file.path}>
                    {fileName(file.path)}
                  </span>
                  <span className="search-results__file-dir" title={file.path}>
                    {file.path.slice(0, Math.max(0, file.path.length - fileName(file.path).length - 1))}
                  </span>
                  <span className="search-results__file-count">{file.matches.length}</span>
                </button>
                {!isCollapsed && (
                  <ul className="search-results__matches">
                    {file.matches.map((match) => (
                      <li key={`${match.line}:${match.column}`} className="search-results__row">
                        <button
                          type="button"
                          className="search-results__match"
                          title={`Open ${file.path} at line ${match.line}, column ${match.column}`}
                          onClick={() => onOpenMatch(file.path, match.line, match.column)}
                        >
                          <span className="search-results__line">{match.line}</span>
                          <span className="search-results__text">{highlightedLine(match)}</span>
                        </button>
                        <button
                          type="button"
                          className="search-results__replace"
                          title="Replace only this match"
                          aria-label={`Replace this match in ${file.path} at line ${match.line}`}
                          disabled={busy}
                          onClick={() => setConfirm({ kind: 'one', path: file.path, match })}
                        >
                          <Replace size={12} aria-hidden="true" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            )
          })}
        </ul>
      )}

      {confirm && (
        <ConfirmDialog
          title={confirm.kind === 'all' ? 'Replace all matches?' : 'Replace this match?'}
          message={
            confirm.kind === 'all'
              ? `This changes ${totalMatches}${response?.truncated ? '+' : ''} ${totalMatches === 1 ? 'match' : 'matches'} in ${fileCount} ${fileCount === 1 ? 'file' : 'files'}. The files are written directly on disk.`
              : `This changes 1 match in ${confirm.path} at line ${confirm.match.line}. The file is written directly on disk.`
          }
          confirmLabel={confirm.kind === 'all' ? 'Replace all' : 'Replace'}
          danger
          onConfirm={() => void runReplace(confirm)}
          onCancel={() => setConfirm(null)}
        />
      )}
    </aside>
  )
}
