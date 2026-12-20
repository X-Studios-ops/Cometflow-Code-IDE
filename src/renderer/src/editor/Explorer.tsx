import { useEffect, useRef, useState } from 'react'
import {
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  FilePen,
  FilePlus,
  Folder,
  FolderOpen,
  FolderPlus,
  RefreshCw,
  Search,
  Settings2,
  Trash2,
  X
} from 'lucide-react'
import type { OpenedProject, ProjectEntry, ProjectEntryKind } from '@shared/contracts'
import { filterFilePaths, joinRelative, parentDirectory } from '@shared/project'
import type { EditorSelection } from './useEditorWorkspace'
import { FileTypeIcon } from './fileIcons'
import './editor.css'

interface ExplorerProps {
  folder: OpenedProject | null
  tree: Record<string, ProjectEntry[]>
  expanded: ReadonlySet<string>
  selection: EditorSelection | null
  activePath: string | null
  showIgnoredFolders: boolean
  onOpenFolder: () => void
  onCloseFolder: () => void
  onNewFile: (dir: string) => void
  onNewFolder: (dir: string) => void
  onRename: (path: string, kind: ProjectEntryKind) => void
  onDelete: (path: string, kind: ProjectEntryKind) => void
  onRefresh: () => void
  onCollapseAll: () => void
  onSelect: (selection: EditorSelection | null) => void
  onToggleDir: (path: string) => void
  onOpenFile: (path: string) => void
  onSearchFiles: () => Promise<string[]>
  onOpenSettings: () => void
}

interface TreeContext {
  tree: Record<string, ProjectEntry[]>
  expanded: ReadonlySet<string>
  selectedPath: string | null
  activePath: string | null
  onSelect: (selection: EditorSelection) => void
  onToggleDir: (path: string) => void
  onOpenFile: (path: string) => void
  onNewFile: (dir: string) => void
  onNewFolder: (dir: string) => void
  onRename: (path: string, kind: ProjectEntryKind) => void
  onDelete: (path: string, kind: ProjectEntryKind) => void
}

/** One folder level of the tree. Folders load their children only when opened. */
function TreeBranch({ dir, depth, ctx }: { dir: string; depth: number; ctx: TreeContext }) {
  const entries = ctx.tree[dir]
  if (!entries) return null
  if (entries.length === 0 && depth === 0) {
    return <p className="explorer__empty">This folder is empty.</p>
  }

  return (
    <div role={depth === 0 ? 'tree' : 'group'} aria-label={depth === 0 ? 'Files' : undefined}>
      {entries.map((entry) => {
        const path = joinRelative(dir, entry.name)
        const isDirectory = entry.kind === 'directory'
        const isExpanded = isDirectory && ctx.expanded.has(path)
        const isSelected = ctx.selectedPath === path
        const isActive = !isDirectory && ctx.activePath === path

        const rowClass = [
          'explorer__row',
          isDirectory ? 'explorer__row--dir' : '',
          isSelected ? 'explorer__row--selected' : '',
          isActive ? 'explorer__row--active' : ''
        ]
          .filter(Boolean)
          .join(' ')

        return (
          <div key={path} className="explorer__node">
            <div
              className={rowClass}
              style={{ paddingLeft: `${8 + depth * 14}px` }}
              role="treeitem"
              aria-expanded={isDirectory ? isExpanded : undefined}
              aria-selected={isSelected}
            >
              <button
                type="button"
                className="explorer__row-main"
                title={path}
                onClick={() => {
                  ctx.onSelect({ path, kind: entry.kind })
                  if (isDirectory) ctx.onToggleDir(path)
                  else ctx.onOpenFile(path)
                }}
              >
                <span
                  className={`explorer__chevron${isDirectory ? '' : ' explorer__chevron--hidden'}`}
                  aria-hidden="true"
                >
                  {isExpanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                </span>
                {isDirectory ? (
                  <span className="file-icon file-icon--folder" aria-hidden="true">
                    {isExpanded ? <FolderOpen size={15} /> : <Folder size={15} />}
                  </span>
                ) : (
                  <FileTypeIcon name={entry.name} />
                )}
                <span className="explorer__name">{entry.name}</span>
              </button>

              <div className="explorer__actions">
                {isDirectory && (
                  <>
                    <button
                      type="button"
                      className="explorer__action"
                      title="New file inside"
                      aria-label={`New file in ${entry.name}`}
                      onClick={() => ctx.onNewFile(path)}
                    >
                      <FilePlus size={13} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="explorer__action"
                      title="New folder inside"
                      aria-label={`New folder in ${entry.name}`}
                      onClick={() => ctx.onNewFolder(path)}
                    >
                      <FolderPlus size={13} aria-hidden="true" />
                    </button>
                  </>
                )}
                <button
                  type="button"
                  className="explorer__action"
                  title="Rename"
                  aria-label={`Rename ${entry.name}`}
                  onClick={() => ctx.onRename(path, entry.kind)}
                >
                  <FilePen size={13} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="explorer__action explorer__action--danger"
                  title="Delete"
                  aria-label={`Delete ${entry.name}`}
                  onClick={() => ctx.onDelete(path, entry.kind)}
                >
                  <Trash2 size={13} aria-hidden="true" />
                </button>
              </div>
            </div>

            {isDirectory && isExpanded && <TreeBranch dir={path} depth={depth + 1} ctx={ctx} />}
          </div>
        )
      })}
    </div>
  )
}

/** The Code-mode sidebar: folder header, toolbar, filter box, and file tree. */
export function Explorer({
  folder,
  tree,
  expanded,
  selection,
  activePath,
  showIgnoredFolders,
  onOpenFolder,
  onCloseFolder,
  onNewFile,
  onNewFolder,
  onRename,
  onDelete,
  onRefresh,
  onCollapseAll,
  onSelect,
  onToggleDir,
  onOpenFile,
  onSearchFiles,
  onOpenSettings
}: ExplorerProps) {
  const [query, setQuery] = useState('')
  const [matches, setMatches] = useState<string[] | null>(null)
  const [searching, setSearching] = useState(false)
  const requestRef = useRef(0)

  const folderPath = folder?.path ?? null
  useEffect(() => {
    setQuery('')
    setMatches(null)
    setSearching(false)
  }, [folderPath])

  useEffect(() => {
    const trimmed = query.trim()
    if (trimmed.length === 0) {
      setMatches(null)
      setSearching(false)
      return
    }

    const sequence = ++requestRef.current
    setSearching(true)
    const timer = window.setTimeout(() => {
      void onSearchFiles().then((files) => {
        if (sequence !== requestRef.current) return
        setMatches(filterFilePaths(files, trimmed, 200))
        setSearching(false)
      })
    }, 140)

    return () => window.clearTimeout(timer)
  }, [query, onSearchFiles])

  const targetDirectory = selection
    ? selection.kind === 'directory'
      ? selection.path
      : parentDirectory(selection.path)
    : ''

  const ctx: TreeContext = {
    tree,
    expanded,
    selectedPath: selection?.path ?? null,
    activePath,
    onSelect,
    onToggleDir,
    onOpenFile,
    onNewFile,
    onNewFolder,
    onRename,
    onDelete
  }

  const isFiltering = matches !== null || query.trim().length > 0

  return (
    <aside className="sidebar sidebar--explorer" aria-label="Explorer">
      <div className="explorer__head">
        <h2 className="sidebar__label explorer__title">Explorer</h2>
        {folder && (
          <div className="explorer__tools">
            <button
              type="button"
              className="icon-button icon-button--small"
              title="New file"
              aria-label="New file"
              onClick={() => onNewFile(targetDirectory)}
            >
              <FilePlus size={15} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="icon-button icon-button--small"
              title="New folder"
              aria-label="New folder"
              onClick={() => onNewFolder(targetDirectory)}
            >
              <FolderPlus size={15} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="icon-button icon-button--small"
              title="Refresh explorer"
              aria-label="Refresh explorer"
              onClick={onRefresh}
            >
              <RefreshCw size={14} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="icon-button icon-button--small"
              title="Collapse folders"
              aria-label="Collapse folders"
              onClick={onCollapseAll}
            >
              <ChevronsDownUp size={14} aria-hidden="true" />
            </button>
          </div>
        )}
      </div>

      {!folder ? (
        <div className="explorer__welcome">
          <p className="explorer__welcome-title">No folder open</p>
          <p className="explorer__welcome-copy">
            Open a folder to browse its files and edit them in the editor.
          </p>
          <button type="button" className="btn btn--primary" onClick={onOpenFolder}>
            <FolderOpen size={16} aria-hidden="true" />
            Open Folder
          </button>
        </div>
      ) : (
        <>
          <div className="explorer__folder">
            <button
              type="button"
              className="explorer__folder-button"
              title={`${folder.path} — click to open another folder`}
              onClick={onOpenFolder}
            >
              <FolderOpen size={15} aria-hidden="true" />
              <span className="explorer__folder-name">{folder.name}</span>
            </button>
            <button
              type="button"
              className="icon-button icon-button--small"
              title="Close folder"
              aria-label="Close folder"
              onClick={onCloseFolder}
            >
              <X size={14} aria-hidden="true" />
            </button>
          </div>

          <div className="explorer__filter">
            <Search size={14} aria-hidden="true" />
            <input
              className="explorer__filter-input"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape' && query.length > 0) {
                  event.preventDefault()
                  setQuery('')
                }
              }}
              placeholder="Filter files"
              aria-label="Filter files by name"
              spellCheck={false}
              autoComplete="off"
            />
            {query.length > 0 && (
              <button
                type="button"
                className="explorer__filter-clear"
                onClick={() => setQuery('')}
                aria-label="Clear filter"
                title="Clear filter"
              >
                <X size={13} aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="explorer__tree">
            {isFiltering ? (
              searching && !matches ? (
                <p className="explorer__empty">Searching…</p>
              ) : matches && matches.length > 0 ? (
                <>
                  <p className="explorer__count">
                    {matches.length} {matches.length === 1 ? 'file' : 'files'}
                  </p>
                  <ul className="explorer__matches">
                    {matches.map((path) => {
                      const slash = path.lastIndexOf('/')
                      const name = slash === -1 ? path : path.slice(slash + 1)
                      const dir = slash === -1 ? '' : path.slice(0, slash)
                      return (
                        <li key={path}>
                          <button
                            type="button"
                            className={`explorer__match${activePath === path ? ' explorer__match--active' : ''}`}
                            title={path}
                            onClick={() => onOpenFile(path)}
                          >
                            <FileTypeIcon name={name} />
                            <span className="explorer__match-text">
                              <span className="explorer__match-name">{name}</span>
                              {dir && <span className="explorer__match-dir">{dir}</span>}
                            </span>
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                </>
              ) : (
                <p className="explorer__empty">
                  {searching ? 'Searching…' : 'No files match this filter.'}
                </p>
              )
            ) : (
              <>
                <TreeBranch dir="" depth={0} ctx={ctx} />
                {!showIgnoredFolders && (
                  <p className="explorer__hint">
                    node_modules, .git, dist, and build are hidden. Turn them on in Settings.
                  </p>
                )}
              </>
            )}
          </div>
        </>
      )}

      <div className="sidebar__footer">
        <button type="button" className="sidebar__settings" onClick={onOpenSettings}>
          <Settings2 size={17} aria-hidden="true" />
          <span>Settings</span>
        </button>
        <p className="sidebar__credit">Built by X Studios Ops</p>
      </div>
    </aside>
  )
}
