import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { Search } from 'lucide-react'
import { fuzzyMatch } from '@shared/project'
import './editor.css'

export interface QuickPickItem {
  id: string
  label: string
  detail?: string
  hint?: string
  icon?: ReactNode
  /** Extra text used for matching, when the label alone is not enough. */
  searchText?: string
}

interface QuickPickProps {
  ariaLabel: string
  placeholder: string
  emptyText: string
  loading?: boolean
  items: QuickPickItem[]
  /** Optional custom ordering. Defaults to a fuzzy match on label and detail. */
  rank?: (items: QuickPickItem[], query: string) => QuickPickItem[]
  onPick: (item: QuickPickItem) => void
  onClose: () => void
}

const MAX_VISIBLE = 80

function defaultRank(items: QuickPickItem[], query: string): QuickPickItem[] {
  const trimmed = query.trim()
  if (trimmed.length === 0) return items

  const scored: { item: QuickPickItem; score: number }[] = []
  for (const item of items) {
    const text = item.searchText ?? `${item.label} ${item.detail ?? ''}`
    const score = fuzzyMatch(text, trimmed)
    if (score !== null) scored.push({ item, score })
  }
  scored.sort((left, right) => right.score - left.score)
  return scored.map((entry) => entry.item)
}

/**
 * The shared overlay for quick open (Ctrl+P) and the command palette
 * (Ctrl+Shift+P): a search field, a ranked list, and full keyboard control.
 */
export function QuickPick({
  ariaLabel,
  placeholder,
  emptyText,
  loading = false,
  items,
  rank,
  onPick,
  onClose
}: QuickPickProps) {
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const listId = useId()

  const results = useMemo(() => {
    const ranked = rank ? rank(items, query) : defaultRank(items, query)
    return ranked.slice(0, MAX_VISIBLE)
  }, [items, query, rank])

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  useEffect(() => {
    setActive(0)
  }, [query, items])

  const activeIndex = results.length === 0 ? -1 : Math.min(active, results.length - 1)

  useEffect(() => {
    if (activeIndex < 0) return
    document.getElementById(`${listId}-${activeIndex}`)?.scrollIntoView({ block: 'nearest' })
  }, [activeIndex, listId])

  const move = (delta: number): void => {
    if (results.length === 0) return
    const next = (activeIndex + delta + results.length) % results.length
    setActive(next)
  }

  return (
    <div
      className="quick-pick"
      role="dialog"
      aria-label={ariaLabel}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className="quick-pick__panel">
        <div className="quick-pick__field">
          <Search size={15} aria-hidden="true" />
          <input
            ref={inputRef}
            className="quick-pick__input"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'ArrowDown') {
                event.preventDefault()
                move(1)
              } else if (event.key === 'ArrowUp') {
                event.preventDefault()
                move(-1)
              } else if (event.key === 'Enter') {
                event.preventDefault()
                const picked = results[activeIndex]
                if (picked) onPick(picked)
              } else if (event.key === 'Escape') {
                event.preventDefault()
                onClose()
              } else if (event.key === 'Tab') {
                event.preventDefault()
              }
            }}
            placeholder={placeholder}
            aria-label={ariaLabel}
            aria-controls={listId}
            role="combobox"
            aria-expanded={results.length > 0}
            aria-activedescendant={activeIndex >= 0 ? `${listId}-${activeIndex}` : undefined}
            spellCheck={false}
            autoComplete="off"
          />
          <span className="quick-pick__count" aria-hidden="true">
            {loading ? '…' : results.length}
          </span>
        </div>

        <div className="quick-pick__list" role="listbox" id={listId} aria-label={ariaLabel}>
          {loading ? (
            <p className="quick-pick__empty">Loading…</p>
          ) : results.length === 0 ? (
            <p className="quick-pick__empty">{emptyText}</p>
          ) : (
            results.map((item, index) => (
              <button
                key={item.id}
                id={`${listId}-${index}`}
                type="button"
                role="option"
                aria-selected={index === activeIndex}
                className={`quick-pick__item${index === activeIndex ? ' quick-pick__item--active' : ''}`}
                onMouseMove={() => {
                  if (index !== activeIndex) setActive(index)
                }}
                onClick={() => onPick(item)}
              >
                {item.icon && <span className="quick-pick__icon">{item.icon}</span>}
                <span className="quick-pick__text">
                  <span className="quick-pick__label">{item.label}</span>
                  {item.detail && <span className="quick-pick__detail">{item.detail}</span>}
                </span>
                {item.hint && <kbd className="quick-pick__hint">{item.hint}</kbd>}
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  )
}
