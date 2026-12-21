import { parseNotebookCells, cellSource } from '@shared/notebook'

export function NotebookViewer({ content }: { content: string }) {
  const cells = parseNotebookCells(content)
  return (
    <div className="notebook-viewer">
      {cells.length === 0 && <p>Could not parse notebook.</p>}
      {cells.map((cell, index) => (
        <div key={index} className="notebook-cell">
          <pre>{cellSource(cell)}</pre>
          {cell.outputs && cell.outputs.length > 0 && <pre className="notebook-output">{JSON.stringify(cell.outputs)}</pre>}
        </div>
      ))}
      <p>Execution requires a Python kernel.</p>
    </div>
  )
}