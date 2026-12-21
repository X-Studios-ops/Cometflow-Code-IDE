import { describe, expect, it } from 'vitest'
import { parseNotebookCells, cellSource } from './notebook'

describe('notebook', () => {
  it('parses cells', () => {
    const cells = parseNotebookCells(JSON.stringify({ cells: [{ cell_type: 'code', source: ['print(1)'] }] }))
    expect(cells).toHaveLength(1)
    expect(cellSource(cells[0]!)).toBe('print(1)')
  })
})