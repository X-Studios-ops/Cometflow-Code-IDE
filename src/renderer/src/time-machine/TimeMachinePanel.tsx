import { useEffect, useState } from 'react'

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
      next[file] = diffText(before, after)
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

  if (!folderPath) return <div className="panel"><h2>Time Machine</h2><p>Open a folder to use Time Machine.</p></div>
  if (loading) return <div className="panel"><h2>Time Machine</h2><p>Loading checkpoints...</p></div>
  if (error) return <div className="panel"><h2>Time Machine</h2><p>{error}</p><button type="button" onClick={() => void load()}>Retry</button></div>

  return (
    <div className="panel">
      <h2>Time Machine</h2>
      <p>{checkpoints.length} of 100 checkpoints, {(totalBytes / 1024 / 1024).toFixed(2)} of 200 MB used.</p>
      <input value={label} onChange={(e) => setLabel(e.target.value)} />
      <button type="button" onClick={() => { if (folderPath) void window.cometflow.timeMachine.create(folderPath, label, openFilePath ? [openFilePath] : []).then(load) }}>Create checkpoint</button>
      <button type="button" onClick={() => void load()}>Refresh</button>

      {checkpoints.length === 0 && <p>No checkpoints yet. Agent edits and applied AI edits create checkpoints automatically.</p>}

      {checkpoints.map((checkpoint) => (
        <div key={checkpoint.id} className="time-machine__row" onClick={() => selectCheckpoint(checkpoint)} style={{ cursor: 'pointer', border: selectedCheckpoint === checkpoint.id ? '1px solid #4af' : '1px solid #ccc', margin: '6px 0', padding: '6px' }}>
          <strong>{checkpoint.label}</strong> {new Date(checkpoint.timestamp).toLocaleString()} ({checkpoint.files.length} files)
          <div>{checkpoint.files.join(', ')}</div>
        </div>
      ))}

      {selectedCheckpoint && (
        <div>
          <h3>Diff</h3>
          {selectedFiles.map((file) => (
            <label key={file}>
              <input type="checkbox" checked={selectedFiles.includes(file)} onChange={(e) => setSelectedFiles(e.target.checked ? [...selectedFiles, file] : selectedFiles.filter((item) => item !== file))} />
              {file}
            </label>
          ))}
          {Object.entries(diffs).map(([file, diff]) => <pre key={file}>{file}\n{diff || 'No changes'}</pre>)}
          {!confirmRestore ? (
            <button type="button" onClick={() => setConfirmRestore(true)}>Restore selected</button>
          ) : (
            <span>
              <button type="button" onClick={() => void restore()}>Confirm restore</button>
              <button type="button" onClick={() => setConfirmRestore(false)}>Cancel</button>
            </span>
          )}
        </div>
      )}

      <div>
        <h3>Compare</h3>
        <select value={compareA ?? ''} onChange={(e) => setCompareA(e.target.value || null)}><option value="">A</option>{checkpoints.map((checkpoint) => <option key={checkpoint.id} value={checkpoint.id}>{checkpoint.label}</option>)}</select>
        <select value={compareB ?? ''} onChange={(e) => setCompareB(e.target.value || null)}><option value="">B</option>{checkpoints.map((checkpoint) => <option key={checkpoint.id} value={checkpoint.id}>{checkpoint.label}</option>)}</select>
      </div>

      {openFilePath && (
        <div>
          <h3>File history: {openFilePath}</h3>
          {history.length === 0 && <p>No checkpoints for this file.</p>}
          {history.map((checkpoint) => (
            <div key={checkpoint.id}>
              <strong>{checkpoint.label}</strong> {new Date(checkpoint.timestamp).toLocaleString()}
              <button type="button" onClick={() => void window.cometflow.timeMachine.restore(folderPath, checkpoint.id, [openFilePath]).then(load)}>Restore file</button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}