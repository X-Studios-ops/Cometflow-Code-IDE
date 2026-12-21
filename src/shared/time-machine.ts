export interface Checkpoint {
  id: string
  timestamp: number
  label: string
  files: string[]
  sizeBytes: number
}

export function checkpointId(label: string, timestamp: number): string {
  return `${timestamp}-${label.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`
}

export function pruneCheckpoints(checkpoints: Checkpoint[], maxCount: number, maxBytes: number): Checkpoint[] {
  const sorted = [...checkpoints].sort((a, b) => b.timestamp - a.timestamp)
  const kept: Checkpoint[] = []
  let bytes = 0
  for (const checkpoint of sorted) {
    if (kept.length >= maxCount) break
    if (bytes + checkpoint.sizeBytes > maxBytes && kept.length > 0) break
    kept.push(checkpoint)
    bytes += checkpoint.sizeBytes
  }
  return kept
}

export function restoreFileList(checkpoint: Checkpoint, selected: string[]): string[] {
  return checkpoint.files.filter((file) => selected.includes(file))
}

export function diffSummary(a: Checkpoint, b: Checkpoint): { added: number; removed: number; changed: number } {
  const aSet = new Set(a.files)
  const bSet = new Set(b.files)
  let added = 0
  let removed = 0
  let changed = 0
  for (const file of b.files) {
    if (!aSet.has(file)) added += 1
    else changed += 1
  }
  for (const file of a.files) {
    if (!bSet.has(file)) removed += 1
  }
  return { added, removed, changed }
}