import { useEffect, useState } from 'react'
import './time-machine.css'

interface Checkpoint { id: string; timestamp: number; label: string; files: string[]; sizeBytes: number }

function diffText(before: string, after: string): string {
  const beforeLines = before.split('\n')
  const afterLines = after.split('\n')
  const lines: string[] = []
  const max = Math.max(beforeLines.length, afterLines.length)
  for (let i = 0; i < max; i += 1) {
    if (beforeLines[i] !== afterLines[i]) {
      if (beforeLines[i] !== undefined) lines.push(`- ${beforeLines[i]}`)
      if (afterLines[i] !== undefined) lines.push(`+ ${afterLines[i]}`)
    }
  }
  return lines.join('\n')
}

export function TimeMachinePanel({ folderPath, openFilePath }: { folderPath: string | null; openFilePath: string | null }) {
  const [checkpoints, setCheckpoints] = useState<Checkpoint[]>([])
  const [label, setLabel] = useState('manual')
  const [selectedCheckpoint, setSelectedCheckpoint] = useState<string | null>(null)
  const [selectedFiles, setSelectedFiles] = useState<string[]>([])
  const [compareA, setCompareA] = useState<string | null>(null)
  const [compareB, setCompareB] = useState<string | null>(null)
  const [diffs, setDiffs] = useState<Record<string, string>>({})
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [confirmRestore, setConfirmRestore] = useState(false)

  const load = async () => {
    if (!folderPath) return
    setLoading(true)
    setError(null)
    try {
      setCheckpoints(await window.cometflow.timeMachine.list(folderPath))
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not load checkpoints.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { void load() }, [folderPath]) // eslint-disable-line react-hooks/exhaustive-deps

  const loadDiffs = async (checkpointId: string, files: string[]) => {
    if (!folderPath) return
    const next: Record<string, string> = {}
    for (const file of files) {
      const before = await window.cometflow.timeMachine.read(folderPath, checkpointId, file)
      let after = ''
      try { after = (await window.cometflow.project.readFile(file)).content ?? '' } catch { /* ignore */ }
      next[file] = diffText(String(before ?? ''), after)
    }
    setDiffs(next)
  }

  const selectCheckpoint = (checkpoint: Checkpoint) => {
    setSelectedCheckpoint(checkpoint.id)
    setSelectedFiles(checkpoint.files)
    void loadDiffs(checkpoint.id, checkpoint.files)
  }

  const restore = async () => {
    if (!folderPath || !selectedCheckpoint) return
    await window.cometflow.timeMachine.restore(folderPath, selectedCheckpoint, selectedFiles)
    setConfirmRestore(false)
    await load()
  }

  const totalBytes = checkpoints.reduce((sum, checkpoint) => sum + checkpoint.sizeBytes, 0)
  const history = openFilePath ? checkpoints.filter((checkpoint) => checkpoint.files.includes(openFilePath)) : []

  if (!folderPath) return <div className="panel time-machine"><header className="time-machine__head"><h2>Time Machine</h2><p className="time-machine__sub">Open a folder to use Time Machine.</p></header></div>
  if (loading) return <div className="panel time-machine"><header className="time-machine__head"><h2>Time Machine</h2><p className="time-machine__sub">Loading checkpoints...</p></header></div>
  if (error) return <div className="panel time-machine"><header className="time-machine__head"><h2>Time Machine</h2><p className="time-machine__sub">{error}</p></header><button type="button" className="btn btn--small" onClick={() => void load()}>Retry</button></div>

  return (
    <div className="panel time-machine">
      <header className="time-machine__head">
        <div>
          <h2 className="time-machine__title">Time Machine</h2>
          <p className="time-machine__sub">{checkpoints.length} of 100 checkpoints, {(totalBytes / 1024 / 1024).toFixed(2)} of 200 MB used.</p>
        </div>
        <div className="time-machine__actions">
          <button type="button" className="btn btn--small" onClick={() => void load()}>Refresh</button>
        </div>
      </header>

      <div className="time-machine__create">
        <input className="time-machine__input" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Checkpoint label" />
        <button type="button" className="btn btn--primary btn--small" onClick={() => { if (folderPath) void window.cometflow.timeMachine.create(folderPath, label, openFilePath ? [openFilePath] : []).then(load) }}>Create checkpoint</button>
      </div>

      {checkpoints.length === 0 && <p className="time-machine__empty">No checkpoints yet. Agent edits and applied AI edits create checkpoints automatically.</p>}

      <div className="time-machine__list">
        {checkpoints.map((checkpoint) => (
          <div
            key={checkpoint.id}
            className={`time-machine__row${selectedCheckpoint === checkpoint.id ? ' time-machine__row--selected' : ''}`}
            onClick={() => selectCheckpoint(checkpoint)}
          >
            <div className="time-machine__checkpoint-head">
              <strong>{checkpoint.label}</strong>
              <span className="time-machine__checkpoint-meta">{new Date(checkpoint.timestamp).toLocaleString()} · {checkpoint.files.length} files</span>
            </div>
            <div className="time-machine__checkpoint-files">{checkpoint.files.join(', ')}</div>
          </div>
        ))}
      </div>

      {selectedCheckpoint && (
        <section className="time-machine__detail">
          <h3 className="time-machine__section-title">Diff</h3>
          <div className="time-machine__files">
            {selectedFiles.map((file) => (
              <label key={file} className="time-machine__file-toggle">
                <input type="checkbox" checked={selectedFiles.includes(file)} onChange={(e) => setSelectedFiles(e.target.checked ? [...selectedFiles, file] : selectedFiles.filter((item) => item !== file))} />
                <span>{file}</span>
              </label>
            ))}
          </div>
          {Object.entries(diffs).map(([file, diff]) => (
            <div key={file} className="time-machine__diff-block">
              <div className="time-machine__diff-file">{file}</div>
              <pre className="time-machine__diff">{(diff || 'No changes').split('\n').map((line, i) => (
                <span key={i} className={line.startsWith('+') ? 'diff-add' : line.startsWith('-') ? 'diff-remove' : ''}>{line}{'\n'}</span>
              ))}</pre>
            </div>
          ))}
          <div className="time-machine__restore">
            {!confirmRestore ? (
              <button type="button" className="btn btn--primary btn--small" onClick={() => setConfirmRestore(true)}>Restore selected</button>
            ) : (
              <>
                <button type="button" className="btn btn--danger btn--small" onClick={() => void restore()}>Confirm restore</button>
                <button type="button" className="btn btn--small" onClick={() => setConfirmRestore(false)}>Cancel</button>
              </>
            )}
          </div>
        </section>
      )}

      <section className="time-machine__compare">
        <h3 className="time-machine__section-title">Compare</h3>
        <div className="time-machine__compare-controls">
          <select className="time-machine__select" value={compareA ?? ''} onChange={(e) => setCompareA(e.target.value || null)}><option value="">A</option>{checkpoints.map((checkpoint) => <option key={checkpoint.id} value={checkpoint.id}>{checkpoint.label}</option>)}</select>
          <select className="time-machine__select" value={compareB ?? ''} onChange={(e) => setCompareB(e.target.value || null)}><option value="">B</option>{checkpoints.map((checkpoint) => <option key={checkpoint.id} value={checkpoint.id}>{checkpoint.label}</option>)}</select>
        </div>
      </section>

      {openFilePath && (
        <section className="time-machine__history">
          <h3 className="time-machine__section-title">File history: {openFilePath}</h3>
          {history.length === 0 && <p className="time-machine__empty">No checkpoints for this file.</p>}
          {history.map((checkpoint) => (
            <div key={checkpoint.id} className="time-machine__history-row">
              <strong>{checkpoint.label}</strong>
              <span>{new Date(checkpoint.timestamp).toLocaleString()}</span>
              <button type="button" className="btn btn--small" onClick={() => void window.cometflow.timeMachine.restore(folderPath, checkpoint.id, [openFilePath]).then(load)}>Restore file</button>
            </div>
          ))}
        </section>
      )}
    </div>
  )
}
