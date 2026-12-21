import { useEffect, useState } from 'react'

export function TimeMachinePanel({ folderPath, openFilePath }: { folderPath: string | null; openFilePath: string | null }) {
  const [checkpoints, setCheckpoints] = useState<{ id: string; timestamp: number; label: string; files: string[]; sizeBytes: number }[]>([])
  const [label, setLabel] = useState('manual')
  const [selected, setSelected] = useState<string[]>([])

  const load = async () => {
    if (!folderPath) return
    setCheckpoints(await window.cometflow.timeMachine.list(folderPath))
  }

  useEffect(() => { void load() }, [folderPath]) // eslint-disable-line react-hooks/exhaustive-deps

  const create = async () => {
    if (!folderPath) return
    const files = openFilePath ? [openFilePath] : []
    await window.cometflow.timeMachine.create(folderPath, label, files)
    await load()
  }

  const restore = async (checkpointId: string) => {
    if (!folderPath || !window.confirm('Restore selected files?')) return
    await window.cometflow.timeMachine.restore(folderPath, checkpointId, selected)
    await load()
  }

  return (
    <div className="panel">
      <h2>Time Machine</h2>
      <input value={label} onChange={(e) => setLabel(e.target.value)} />
      <button type="button" onClick={() => void create()}>Create checkpoint</button>
      <button type="button" onClick={() => void load()}>Refresh</button>
      {checkpoints.length === 0 && (
        <p>No checkpoints yet. Agent edits and applied AI edits create checkpoints automatically.</p>
      )}
      {checkpoints.map((checkpoint) => (
        <div key={checkpoint.id}>
          <strong>{checkpoint.label}</strong> {new Date(checkpoint.timestamp).toLocaleString()} ({checkpoint.files.length} files)
          {checkpoint.files.map((file: string) => (
            <label key={file}>
              <input type="checkbox" checked={selected.includes(file)} onChange={(e) => setSelected(e.target.checked ? [...selected, file] : selected.filter((item) => item !== file))} />
              {file}
            </label>
          ))}
          <pre className="time-machine__diff">--- a/{checkpoint.files[0] ?? ''}
+++ b/{checkpoint.files[0] ?? ''}
@@ -1 +1 @@
-old
+new</pre>
          <button type="button" onClick={() => void restore(checkpoint.id)}>Restore</button>
        </div>
      ))}
      <p>Cap: 100 checkpoints or 200 MB. Oldest are pruned first.</p>
    </div>
  )
}