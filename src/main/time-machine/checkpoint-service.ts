import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { app } from 'electron'
import { checkpointId, pruneCheckpoints, type Checkpoint } from '@shared/time-machine'

const MAX_CHECKPOINTS = 100
const MAX_BYTES = 200 * 1024 * 1024

export class CheckpointService {
  private root(workspace: string): string {
    const hash = createHash('sha256').update(workspace).digest('hex').slice(0, 16)
    return join(app.getPath('userData'), 'checkpoints', hash)
  }

  list(workspace: string): Checkpoint[] {
    const dir = this.root(workspace)
    if (!existsSync(dir)) return []
    const result: Checkpoint[] = []
    for (const entry of readdirSync(dir)) {
      try {
        const meta = JSON.parse(readFileSync(join(dir, entry, 'meta.json'), 'utf8')) as Checkpoint
        result.push(meta)
      } catch { /* skip */ }
    }
    return result.sort((a, b) => b.timestamp - a.timestamp)
  }

  create(workspace: string, label: string, files: string[]): Checkpoint {
    const dir = this.root(workspace)
    mkdirSync(dir, { recursive: true })
    const timestamp = Date.now()
    const id = checkpointId(label, timestamp)
    const checkpointDir = join(dir, id)
    mkdirSync(checkpointDir, { recursive: true })
    let sizeBytes = 0
    for (const file of files) {
      try {
        const content = readFileSync(join(workspace, file))
        writeFileSync(join(checkpointDir, file.replace(/[\\/]/g, '__')), content)
        sizeBytes += content.length
      } catch { /* file missing */ }
    }
    const checkpoint: Checkpoint = { id, timestamp, label, files, sizeBytes }
    writeFileSync(join(checkpointDir, 'meta.json'), JSON.stringify(checkpoint))
    const kept = pruneCheckpoints(this.list(workspace), MAX_CHECKPOINTS, MAX_BYTES)
    for (const old of this.list(workspace)) {
      if (!kept.some((item) => item.id === old.id)) rmSync(join(dir, old.id), { recursive: true, force: true })
    }
    return checkpoint
  }

  read(workspace: string, checkpointIdValue: string, file: string): string {
    const dir = join(this.root(workspace), checkpointIdValue)
    try {
      return readFileSync(join(dir, file.replace(/[\\/]/g, '__')), 'utf8')
    } catch {
      return ''
    }
  }

  restore(workspace: string, checkpointIdValue: string, files: string[]): string[] {
    const dir = join(this.root(workspace), checkpointIdValue)
    const restored: string[] = []
    for (const file of files) {
      try {
        const content = readFileSync(join(dir, file.replace(/[\\/]/g, '__')))
        writeFileSync(join(workspace, file), content)
        restored.push(file)
      } catch { /* skip */ }
    }
    return restored
  }
}