export interface NotebookCell { cell_type: string; source: string | string[]; outputs?: unknown[] }

export function parseNotebookCells(raw: string): NotebookCell[] {
  try {
    const json = JSON.parse(raw) as { cells?: NotebookCell[] }
    return Array.isArray(json.cells) ? json.cells : []
  } catch {
    return []
  }
}

export function cellSource(cell: NotebookCell): string {
  return Array.isArray(cell.source) ? cell.source.join('') : cell.source
}