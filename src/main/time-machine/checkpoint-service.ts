import { createHash, randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { app } from 'electron'
import { checkpointId, isValidCheckpointId, pruneCheckpoints, type Checkpoint } from '@shared/time-machine'

const MAX_CHECKPOINTS = 100
const MAX_BYTES = 200 * 1024 * 1024
const MAX_RELATIVE_PATH_LENGTH = 4096

export type WriteFileImpl = (file: string, data: string | Buffer) => void

export interface CheckpointServiceOptions {
  /** Test seam: overrides Electron's userData folder. */
  userDataDir?: string
  /** Test seam: lets a test simulate a disk write failure. */
  writeFileImpl?: WriteFileImpl
  /** Test seam: lets a test force two checkpoints to share a timestamp. */
  now?: () => number
}

function isInside(root: string, candidate: string): boolean {
  const rel = relative(root, candidate)
  return rel !== '' && rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel)
}

/**
 * Splits a workspace-relative path into safe segments. Returns null for
 * empty, absolute, drive-letter, encoded-separator, dot-only, NUL, or
 * overlong paths so they never reach a filesystem call.
 */
function safeRelativeSegments(input: string): string[] | null {
  if (typeof input !== 'string') return null
  if (input.length === 0 || input.length > MAX_RELATIVE_PATH_LENGTH) return null
  if (input.includes('\0')) return null
  if (input.startsWith('/') || input.startsWith('\\') || /^[a-zA-Z]:/.test(input)) return null
  const segments: string[] = []
  for (const segment of input.replace(/\\/g, '/').split('/')) {
    if (segment === '' || segment === '.' || segment === '..') return null
    if (segment.includes(':')) return null
    let decoded = segment
    try {
      decoded = decodeURIComponent(segment)
    } catch {
      // Keep a literal name when it is not valid percent-encoding.
    }
    if (
      decoded === '.' ||
      decoded === '..' ||
      decoded.includes('/') ||
      decoded.includes('\\') ||
      decoded.includes('\0')
    ) {
      return null
    }
    segments.push(segment)
  }
  return segments.length > 0 ? segments : null
}

function isCheckpointMeta(value: unknown): value is Checkpoint {
  if (typeof value !== 'object' || value === null) return false
  const meta = value as Partial<Checkpoint>
  return (
    typeof meta.id === 'string' &&
    typeof meta.timestamp === 'number' &&
    Number.isFinite(meta.timestamp) &&
    typeof meta.label === 'string' &&
    typeof meta.sizeBytes === 'number' &&
    Number.isFinite(meta.sizeBytes) &&
    meta.sizeBytes >= 0 &&
    Array.isArray(meta.files) &&
    meta.files.every((item) => typeof item === 'string')
  )
}

/** Resolves an existing path and confirms its real path stays inside rootReal. */
function realPathInside(rootReal: string, target: string): string | null {
  try {
    if (!existsSync(target)) return null
    const real = realpathSync(target)
    return isInside(rootReal, real) ? real : null
  } catch {
    return null
  }
}

/** Confirms a target can be written safely inside rootReal, following existing ancestors. */
function isRealTargetInside(rootReal: string, target: string): boolean {
  let current = target
  let missing = false
  while (true) {
    try {
      const real = realpathSync(current)
      if (missing) return real === rootReal || isInside(rootReal, real)
      return isInside(rootReal, real)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') return false
      const parent = dirname(current)
      if (parent === current) return false
      current = parent
      missing = true
    }
  }
}

function readCheckpointMeta(dir: string, expectedId: string): Checkpoint | null {
  try {
    const metaPath = join(dir, 'meta.json')
    const realMeta = realpathSync(metaPath)
    if (!isInside(dir, realMeta)) return null
    const parsed: unknown = JSON.parse(readFileSync(realMeta, 'utf8'))
    if (!isCheckpointMeta(parsed) || parsed.id !== expectedId) return null
    return parsed
  } catch {
    return null
  }
}

function atomicWriteFile(target: string, data: string | Buffer, writeImpl: WriteFileImpl): void {
  const temp = `${target}.tmp-${process.pid}-${randomBytes(6).toString('hex')}`
  try {
    writeImpl(temp, data)
    renameSync(temp, target)
  } catch (error) {
    try {
      rmSync(temp, { force: true })
    } catch {
      // Ignore cleanup errors.
    }
    throw error
  }
}

export class CheckpointService {
  private readonly userDataDir: string | undefined
  private readonly writeFileImpl: WriteFileImpl
  private readonly now: () => number

  constructor(options: CheckpointServiceOptions = {}) {
    this.userDataDir = options.userDataDir
    this.writeFileImpl = options.writeFileImpl ?? ((file, data) => writeFileSync(file, data))
    this.now = options.now ?? (() => Date.now())
  }

  private storeRoot(workspace: string): string {
    const base = this.userDataDir ?? app.getPath('userData')
    const hash = createHash('sha256').update(workspace).digest('hex').slice(0, 16)
    return resolve(base, 'checkpoints', hash)
  }

  list(workspace: string): Checkpoint[] {
    const dir = this.storeRoot(workspace)
    if (!existsSync(dir)) return []
    let realRoot: string
    try {
      realRoot = realpathSync(dir)
    } catch {
      return []
    }
    const result: Checkpoint[] = []
    for (const entry of readdirSync(dir)) {
      if (!isValidCheckpointId(entry)) continue
      const candidate = resolve(dir, entry)
      if (!isInside(dir, candidate)) continue
      const realDir = realPathInside(realRoot, candidate)
      if (!realDir) continue
      const meta = readCheckpointMeta(realDir, entry)
      if (meta) result.push(meta)
    }
    return result.sort((a, b) => b.timestamp - a.timestamp)
  }

  private allocateId(root: string, base: string): string {
    let id = base
    let suffix = 1
    while (existsSync(resolve(root, id))) {
      suffix += 1
      if (suffix > 1000) throw new Error('Could not create a checkpoint right now.')
      id = `${base}-${suffix}`
    }
    if (!isValidCheckpointId(id)) throw new Error('The checkpoint id is not valid.')
    return id
  }

  create(workspace: string, label: string, files: string[]): Checkpoint {
    const root = this.storeRoot(workspace)
    mkdirSync(root, { recursive: true })
    const timestamp = this.now()
    const id = this.allocateId(root, checkpointId(label, timestamp))
    const realWorkspace = realpathSync(resolve(workspace))
    const tempDir = resolve(root, `.tmp-${id}-${randomBytes(6).toString('hex')}`)
    mkdirSync(tempDir, { recursive: true })
    const filesRoot = join(tempDir, 'files')
    mkdirSync(filesRoot, { recursive: true })
    try {
      const captured: string[] = []
      let sizeBytes = 0
      for (const file of files) {
        const segments = safeRelativeSegments(file)
        if (!segments) continue
        const sourcePath = resolve(realWorkspace, ...segments)
        if (!isInside(realWorkspace, sourcePath)) continue
        if (!isRealTargetInside(realWorkspace, sourcePath)) continue
        let content: Buffer
        try {
          content = readFileSync(sourcePath)
        } catch {
          continue
        }
        const storedPath = resolve(filesRoot, ...segments)
        if (!isInside(filesRoot, storedPath)) continue
        mkdirSync(dirname(storedPath), { recursive: true })
        atomicWriteFile(storedPath, content, this.writeFileImpl)
        sizeBytes += content.length
        captured.push(file)
      }
      const checkpoint: Checkpoint = { id, timestamp, label, files: captured, sizeBytes }
      atomicWriteFile(join(tempDir, 'meta.json'), JSON.stringify(checkpoint), this.writeFileImpl)
      const finalDir = resolve(root, id)
      if (!isInside(root, finalDir)) throw new Error('The checkpoint id is not valid.')
      renameSync(tempDir, finalDir)
      this.prune(workspace, root)
      return checkpoint
    } catch (error) {
      try {
        rmSync(tempDir, { recursive: true, force: true })
      } catch {
        // Ignore cleanup errors.
      }
      throw error
    }
  }

  private prune(workspace: string, root: string): void {
    const current = this.list(workspace)
    const kept = pruneCheckpoints(current, MAX_CHECKPOINTS, MAX_BYTES)
    for (const old of current) {
      if (kept.some((item) => item.id === old.id)) continue
      const target = resolve(root, old.id)
      if (!isInside(root, target)) continue
      rmSync(target, { recursive: true, force: true })
    }
  }

  private resolveCheckpointDir(workspace: string, id: string): { dir: string; meta: Checkpoint } {
    if (!isValidCheckpointId(id)) throw new Error('The checkpoint id is not valid.')
    const root = this.storeRoot(workspace)
    const candidate = resolve(root, id)
    if (!isInside(root, candidate)) throw new Error('The checkpoint id is not valid.')
    if (!existsSync(root) || !existsSync(candidate)) throw new Error('The checkpoint was not found.')
    let realRoot: string
    let realDir: string
    try {
      realRoot = realpathSync(root)
      realDir = realpathSync(candidate)
    } catch {
      throw new Error('The checkpoint was not found.')
    }
    if (!isInside(realRoot, realDir)) throw new Error('The checkpoint id is not valid.')
    const meta = readCheckpointMeta(realDir, id)
    if (!meta) throw new Error('The checkpoint was not found.')
    return { dir: realDir, meta }
  }

  private storedFilePath(dir: string, file: string): string | null {
    const segments = safeRelativeSegments(file)
    if (!segments) return null
    const filesRoot = join(dir, 'files')
    const treePath = resolve(filesRoot, ...segments)
    if (isInside(dir, treePath)) {
      const treeFile = realPathInside(dir, treePath)
      if (treeFile) return treeFile
    }
    // Backwards compatibility: old checkpoints stored files flat with "__".
    const legacyName = file.replace(/[\\/]/g, '__')
    if (legacyName === 'meta.json') return null
    const legacyPath = resolve(dir, legacyName)
    if (!isInside(dir, legacyPath)) return null
    return realPathInside(dir, legacyPath)
  }

  read(workspace: string, checkpointIdValue: string, file: string): string {
    const { dir, meta } = this.resolveCheckpointDir(workspace, checkpointIdValue)
    if (!meta.files.includes(file)) return ''
    const stored = this.storedFilePath(dir, file)
    if (!stored) return ''
    try {
      return readFileSync(stored, 'utf8')
    } catch {
      return ''
    }
  }

  restore(workspace: string, checkpointIdValue: string, files: string[]): string[] {
    const { dir, meta } = this.resolveCheckpointDir(workspace, checkpointIdValue)
    const realWorkspace = realpathSync(resolve(workspace))
    const restored: string[] = []
    for (const file of files) {
      if (!meta.files.includes(file)) continue
      try {
        const segments = safeRelativeSegments(file)
        if (!segments) continue
        const stored = this.storedFilePath(dir, file)
        if (!stored) continue
        const target = resolve(realWorkspace, ...segments)
        if (!isInside(realWorkspace, target)) continue
        if (!isRealTargetInside(realWorkspace, target)) continue
        const content = readFileSync(stored)
        atomicWriteFile(target, content, this.writeFileImpl)
        restored.push(file)
      } catch {
        // Skip files that cannot be restored safely.
      }
    }
    return restored
  }
}
