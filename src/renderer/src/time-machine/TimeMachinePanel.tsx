import { useEffect, useState } from 'react'
import { History } from 'lucide-react'
import {
  Button,
  Card,
  EmptyState,
  Notice,
  PanelHeader,
  TextInput
} from '@renderer/ui'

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

  if (!folderPath) {
    return (
      <div className="ds-panel time-machine panel">
        <PanelHeader title="Time Machine" subtitle="Open a folder to use Time Machine." />
        <EmptyState
          icon={<History size={20} />}
          title="No folder open"
          hint="Time Machine needs a folder to list checkpoints."
        />
      </div>
    )
  }

  if (loading) {
    return (
      <div className="ds-panel time-machine panel">
        <PanelHeader title="Time Machine" subtitle="Loading checkpoints..." />
        <Notice tone="info">Loading checkpoints...</Notice>
      </div>
    )
  }

  if (error) {
    return (
      <div className="ds-panel time-machine panel">
        <PanelHeader title="Time Machine" subtitle="Checkpoint list unavailable." />
        <Notice tone="error">{error}</Notice>
        <Button size="sm" onClick={() => void load()}>Retry</Button>
      </div>
    )
  }

  return (
    <div className="ds-panel time-machine panel">
      <PanelHeader
        title="Time Machine"
        subtitle={`${checkpoints.length} of 100 checkpoints, ${(totalBytes / 1024 / 1024).toFixed(2)} of 200 MB used.`}
        actions={
          <Button size="sm" onClick={() => void load()}>Refresh</Button>
        }
      />
      <div className="ds-toolbar">
        <TextInput value={label} onChange={(event) => setLabel(event.target.value)} placeholder="Checkpoint label" aria-label="Checkpoint label" />
        <Button size="sm" onClick={() => { if (folderPath) void window.cometflow.timeMachine.create(folderPath, label, openFilePath ? [openFilePath] : []).then(load) }}>Create checkpoint</Button>
      </div>
      {checkpoints.length === 0 && (
        <EmptyState
          icon={<History size={20} />}
          title="No checkpoints yet"
          hint="Agent edits and applied AI edits create checkpoints automatically."
        />
      )}
      {checkpoints.length > 0 && (
        <Card>
          <h3 style={{ margin: 0 }}>Timeline</h3>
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
        </Card>
      )}
      {selectedCheckpoint && (
        <Card>
          <h3 style={{ margin: 0 }}>Diff for selected checkpoint</h3>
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
              <Button size="sm" onClick={() => setConfirmRestore(true)}>Restore selected</Button>
            ) : (
              <>
                <Button size="sm" variant="danger" onClick={() => void restore()}>Confirm restore</Button>
                <Button size="sm" variant="secondary" onClick={() => setConfirmRestore(false)}>Cancel</Button>
              </>
            )}
          </div>
        </Card>
      )}
      <Card>
        <h3 style={{ margin: 0 }}>Compare</h3>
        <div className="ds-toolbar">
          <select className="ds-select" value={compareA ?? ''} onChange={(e) => setCompareA(e.target.value || null)} aria-label="Compare A">
            <option value="">A</option>
            {checkpoints.map((checkpoint) => <option key={checkpoint.id} value={checkpoint.id}>{checkpoint.label}</option>)}
          </select>
          <select className="ds-select" value={compareB ?? ''} onChange={(e) => setCompareB(e.target.value || null)} aria-label="Compare B">
            <option value="">B</option>
            {checkpoints.map((checkpoint) => <option key={checkpoint.id} value={checkpoint.id}>{checkpoint.label}</option>)}
          </select>
        </div>
      </Card>
      {openFilePath && (
        <Card>
          <h3 style={{ margin: 0 }}>File history: {openFilePath}</h3>
          {history.length === 0 && <p className="time-machine__empty">No checkpoints for this file.</p>}
          {history.map((checkpoint) => (
            <div key={checkpoint.id} className="time-machine__history-row">
              <strong>{checkpoint.label}</strong>
              <span>{new Date(checkpoint.timestamp).toLocaleString()}</span>
              <Button size="sm" onClick={() => void window.cometflow.timeMachine.restore(folderPath, checkpoint.id, [openFilePath]).then(load)}>Restore file</Button>
            </div>
          ))}
        </Card>
      )}
    </div>
  )
}
