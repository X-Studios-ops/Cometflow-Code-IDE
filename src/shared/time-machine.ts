export interface Checkpoint {
  id: string
  timestamp: number
  label: string
  files: string[]
  sizeBytes: number
}

export const MAX_CHECKPOINT_ID_LENGTH = 128
const CHECKPOINT_ID_PATTERN = /^\d{1,16}-[a-z0-9-]{0,80}$/

/** Accepts only the generated checkpoint id shape: digits, a dash, and lowercase slug characters. */
export function isValidCheckpointId(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= MAX_CHECKPOINT_ID_LENGTH &&
    CHECKPOINT_ID_PATTERN.test(value)
  )
}

export function checkpointId(label: string, timestamp: number): string {
  const slug =
    String(label ?? '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 64)
      .replace(/-+$/g, '') || 'checkpoint'
  return `${Math.trunc(timestamp)}-${slug}`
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
