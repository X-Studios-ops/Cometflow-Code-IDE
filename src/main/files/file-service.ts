import { lstat, mkdir, open, readdir, readFile, realpath, rename, rm, stat, writeFile } from 'node:fs/promises'
import { access } from 'node:fs/promises'
import { constants } from 'node:fs'
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import type {
  FileSearchResult,
  OpenedFile,
  OpenedProject,
  ProjectEntry,
  SavedFile
} from '@shared/contracts'
import { createLineDiff, type ApplyPreview } from '@shared/code-apply'
import {
  BINARY_SNIFF_BYTES,
  MAX_SAVE_LENGTH,
  MAX_SEARCH_RESULTS,
  baseName,
  bytesLookBinary,
  fileGuardMessage,
  isEditableFileSize,
  shouldShowEntry,
  validateEntryName
} from '@shared/project'

/** True for errors that came from Node's file system, which carry a `code`. */
function isFsError(error: unknown): error is NodeJS.ErrnoException {
  return typeof error === 'object' && error !== null && typeof (error as NodeJS.ErrnoException).code === 'string'
}

function describeFsError(error: unknown, label: string): string {
  const code = isFsError(error) ? error.code : undefined
  switch (code) {
    case 'ENOENT':
      return `"${label}" no longer exists. Refresh the explorer and try again.`
    case 'EEXIST':
      return `A file or folder named "${label}" already exists here.`
    case 'EACCES':
    case 'EPERM':
      return `Windows denied access to "${label}".`
    case 'EBUSY':
      return `"${label}" is open in another program. Close it and try again.`
    case 'ENOTEMPTY':
      return `"${label}" is not empty.`
    case 'ENOSPC':
      return 'The disk is full. Free some space and try again.'
    case 'EISDIR':
      return `"${label}" is a folder, not a file.`
    case 'ENOTDIR':
      return `"${label}" is not a folder.`
    case 'EROFS':
      return 'The folder is on a read-only drive.'
    default:
      return `Could not complete the file operation for "${label}".`
  }
}

/** Rethrows our own messages as they are, and turns file-system errors into plain text. */
function rethrow(error: unknown, label: string): never {
  if (error instanceof Error && !isFsError(error)) throw error
  throw new Error(describeFsError(error, label))
}

async function pathExists(target: string): Promise<boolean> {
  try {
    await access(target, constants.F_OK)
    return true
  } catch {
    return false
  }
}

/**
 * All disk access for the editor happens here. The renderer only sends paths
 * relative to the open folder, and every path is checked to stay inside that
 * folder (including symlinks) before anything is read or written.
 */
export class ProjectFiles {
  private root: string | null = null

  /** Opens a folder by its absolute path. Returns the resolved real path. */
  async open(folderPath: string): Promise<OpenedProject> {
    const resolved = resolve(folderPath)
    let info
    try {
      info = await stat(resolved)
    } catch (error) {
      rethrow(error, folderPath)
    }
    if (!info.isDirectory()) throw new Error('That path is not a folder.')

    let real: string
    try {
      real = await realpath(resolved)
    } catch (error) {
      rethrow(error, folderPath)
    }

    this.root = real
    return { path: real, name: basename(real) || real }
  }

  close(): void {
    this.root = null
  }

  get rootPath(): string | null {
    return this.root
  }

  private requireRoot(): string {
    if (!this.root) throw new Error('Open a folder first.')
    return this.root
  }

  /**
   * Resolves a relative path to an absolute path inside the open folder.
   * This is the single helper used by every file operation: it checks the
   * lexical path and the real path (including symlinks and junctions) before
   * anything is read or written. A path that resolves outside the open folder,
   * or a symlink/junction loop, is refused.
   */
  private async resolveInside(relativePath: string, allowRoot: boolean): Promise<string> {
    const root = this.requireRoot()
    if (relativePath.includes('\0') || isAbsolute(relativePath) || /^[a-zA-Z]:/.test(relativePath)) {
      throw new Error('That path is not allowed.')
    }

    const target = resolve(root, relativePath)
    const rel = relative(root, target)
    if (rel !== '' && (rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel))) {
      throw new Error('That path is outside the open folder.')
    }
    if (rel === '' && !allowRoot) throw new Error('Choose a file or folder first.')

    // Resolve the real path before the check so symlinks, junctions and loops
    // cannot escape the open folder. Walk up to the nearest existing ancestor
    // so that a missing leaf file can still be checked against its parent.
    let current = target
    let real: string
    while (true) {
      try {
        real = await realpath(current)
        break
      } catch (error) {
        if (isFsError(error) && error.code === 'ENOENT') {
          const parent = dirname(current)
          if (parent === current) {
            real = current
            break
          }
          current = parent
          continue
        }
        // Symlink/junction loops and other resolution failures are refused.
        throw new Error('That path is outside the open folder.', { cause: error })
      }
    }
    const realRel = relative(root, real)
    if (realRel !== '' && (realRel === '..' || realRel.startsWith(`..${sep}`) || isAbsolute(realRel))) {
      throw new Error('That path is outside the open folder.')
    }
    return target
  }

  private toRelative(target: string): string {
    const root = this.requireRoot()
    return relative(root, target).split(sep).join('/')
  }

  private displayName(relativePath: string): string {
    return baseName(relativePath) || relativePath
  }

  /** Lists one folder, folders first, then files, both sorted by name. */
  async list(relativePath: string, includeIgnored: boolean): Promise<ProjectEntry[]> {
    const dir = await this.resolveInside(relativePath, true)

    try {
      const dirents = await readdir(dir, { withFileTypes: true })
      const entries: ProjectEntry[] = []

      for (const dirent of dirents) {
        let kind: ProjectEntry['kind']
        if (dirent.isDirectory()) {
          kind = 'directory'
        } else if (dirent.isFile()) {
          kind = 'file'
        } else if (dirent.isSymbolicLink()) {
          try {
            kind = (await stat(join(dir, dirent.name))).isDirectory() ? 'directory' : 'file'
          } catch {
            continue
          }
        } else {
          continue
        }

        const entry: ProjectEntry = { name: dirent.name, kind }
        if (!shouldShowEntry(entry, includeIgnored)) continue
        entries.push(entry)
      }

      entries.sort((left, right) => {
        if (left.kind !== right.kind) return left.kind === 'directory' ? -1 : 1
        return left.name.localeCompare(right.name, undefined, { numeric: true, sensitivity: 'base' })
      })
      return entries
    } catch (error) {
      rethrow(error, this.displayName(relativePath) || 'folder')
    }
  }

  /** Reads a text file, with guards for large files, binaries, and non-UTF-8 text. */
  async readFile(relativePath: string): Promise<OpenedFile> {
    const target = await this.resolveInside(relativePath, false)
    const name = this.displayName(relativePath)

    try {
      const info = await stat(target)
      if (!info.isFile()) throw new Error('That is a folder, not a file.')

      if (!isEditableFileSize(info.size)) {
        throw new Error(fileGuardMessage(name, 'too-large', info.size))
      }

      const file = await open(target, 'r')
      try {
        const sample = new Uint8Array(BINARY_SNIFF_BYTES)
        const { bytesRead } = await file.read(sample, 0, BINARY_SNIFF_BYTES, 0)
        if (bytesLookBinary(sample.subarray(0, bytesRead))) {
          throw new Error(fileGuardMessage(name, 'binary', info.size))
        }

        const buffer = await file.readFile()
        let content: string
        try {
          content = new TextDecoder('utf-8', { fatal: true }).decode(buffer)
        } catch {
          throw new Error(fileGuardMessage(name, 'not-text', buffer.byteLength))
        }

        return { path: this.toRelative(target), content, size: buffer.byteLength }
      } finally {
        await file.close()
      }
    } catch (error) {
      rethrow(error, name)
    }
  }

  /** Writes editor text to an existing file and returns its new size on disk. */
  async writeFile(relativePath: string, content: string): Promise<SavedFile> {
    const target = await this.resolveInside(relativePath, false)
    const name = this.displayName(relativePath)
    if (content.length > MAX_SAVE_LENGTH) {
      throw new Error('The file is too large to save from the editor.')
    }

    try {
      const info = await stat(target)
      if (!info.isFile()) throw new Error('That is a folder, not a file.')

      await writeFile(target, content, 'utf8')
      const saved = await stat(target)
      return { path: this.toRelative(target), size: saved.size }
    } catch (error) {
      rethrow(error, name)
    }
  }

  /**
   * Builds a diff preview for writing AI-supplied text to a file, without
   * writing anything. A missing file is previewed as a new file when its
   * folder already exists inside the open folder.
   */
  async previewWrite(relativePath: string, content: string): Promise<ApplyPreview> {
    const target = await this.resolveInside(relativePath, false)
    const name = this.displayName(relativePath)
    const normalized = this.toRelative(target)
    if (content.length > MAX_SAVE_LENGTH) {
      throw new Error('The code is too large to write from the chat.')
    }

    let exists = false
    let oldText: string | null = null
    let missing = false
    try {
      const info = await lstat(target)
      exists = true
      if (!info.isFile() && !info.isSymbolicLink()) throw new Error('That is a folder, not a file.')
      const real = await stat(target)
      if (!real.isFile()) throw new Error('That is a folder, not a file.')
      if (!isEditableFileSize(real.size)) {
        throw new Error(`"${name}" is too large to compare here. Open it in the editor instead.`)
      }
      const buffer = await readFile(target)
      if (bytesLookBinary(buffer.subarray(0, BINARY_SNIFF_BYTES))) {
        throw new Error(`"${name}" looks like a binary file. AI code is only applied to text files.`)
      }
      try {
        oldText = new TextDecoder('utf-8', { fatal: true }).decode(buffer)
      } catch {
        throw new Error(`"${name}" is not saved as UTF-8 text, so AI code cannot be applied to it.`)
      }
    } catch (error) {
      if (isFsError(error) && error.code === 'ENOENT') {
        missing = true
      } else {
        rethrow(error, name)
      }
    }

    if (missing) {
      const parent = dirname(target)
      const parentRelative = dirname(relativePath) === '.' ? '' : dirname(relativePath)
      const parentName = this.displayName(parentRelative) || 'folder'
      try {
        await this.resolveInside(parentRelative, true)
        const parentInfo = await stat(parent)
        if (!parentInfo.isDirectory()) throw new Error(`"${parentName}" is not a folder.`)
      } catch (error) {
        rethrow(error, parentName)
      }
    }

    const diff = createLineDiff(normalized, oldText, content)
    return {
      path: normalized,
      exists,
      additions: diff.additions,
      deletions: diff.deletions,
      diff: diff.diff,
      truncated: diff.truncated
    }
  }

  /** Writes AI-supplied text to an existing file or creates a new file inside the open folder. */
  async applyWrite(relativePath: string, content: string): Promise<SavedFile> {
    const target = await this.resolveInside(relativePath, false)
    const name = this.displayName(relativePath)
    if (content.length > MAX_SAVE_LENGTH) {
      throw new Error('The code is too large to write from the chat.')
    }

    try {
      if (await pathExists(target)) {
        const info = await stat(target)
        if (!info.isFile()) throw new Error('That is a folder, not a file.')
        await writeFile(target, content, 'utf8')
      } else {
        const parent = dirname(target)
        const parentRelative = dirname(relativePath) === '.' ? '' : dirname(relativePath)
        const parentName = this.displayName(parentRelative) || 'folder'
        try {
          await this.resolveInside(parentRelative, true)
          const parentInfo = await stat(parent)
          if (!parentInfo.isDirectory()) throw new Error(`"${parentName}" is not a folder.`)
        } catch (error) {
          rethrow(error, parentName)
        }
        await writeFile(target, content, { encoding: 'utf8', flag: 'wx' })
      }
      const saved = await stat(target)
      return { path: this.toRelative(target), size: saved.size }
    } catch (error) {
      rethrow(error, name)
    }
  }

  /** Creates an empty file inside the chosen folder. */
  async createFile(parentRelative: string, rawName: string): Promise<{ path: string }> {
    const nameError = validateEntryName(rawName)
    if (nameError) throw new Error(nameError)
    const name = rawName.trim()

    const parent = await this.resolveInside(parentRelative, true)
    try {
      const info = await stat(parent)
      if (!info.isDirectory()) throw new Error('You can only create files inside a folder.')

      const target = join(parent, name)
      if (await pathExists(target)) {
        throw new Error(`A file or folder named "${name}" already exists here.`)
      }
      await writeFile(target, '', { encoding: 'utf8', flag: 'wx' })
      return { path: this.toRelative(target) }
    } catch (error) {
      rethrow(error, name)
    }
  }

  /** Creates a new folder inside the chosen folder. */
  async createFolder(parentRelative: string, rawName: string): Promise<{ path: string }> {
    const nameError = validateEntryName(rawName)
    if (nameError) throw new Error(nameError)
    const name = rawName.trim()

    const parent = await this.resolveInside(parentRelative, true)
    try {
      const info = await stat(parent)
      if (!info.isDirectory()) throw new Error('You can only create folders inside a folder.')

      const target = join(parent, name)
      if (await pathExists(target)) {
        throw new Error(`A file or folder named "${name}" already exists here.`)
      }
      await mkdir(target)
      return { path: this.toRelative(target) }
    } catch (error) {
      rethrow(error, name)
    }
  }

  /** Renames a file or folder in place and returns its new relative path. */
  async rename(relativePath: string, rawName: string): Promise<{ path: string }> {
    const nameError = validateEntryName(rawName)
    if (nameError) throw new Error(nameError)
    const newName = rawName.trim()

    const target = await this.resolveInside(relativePath, false)
    const currentName = basename(target)
    try {
      if (!(await pathExists(target))) {
        throw new Error(`"${currentName}" no longer exists. Refresh the explorer and try again.`)
      }
      if (currentName === newName) return { path: this.toRelative(target) }

      const destination = join(dirname(target), newName)
      const sameIgnoringCase = currentName.toLowerCase() === newName.toLowerCase()
      if (!sameIgnoringCase && (await pathExists(destination))) {
        throw new Error(`A file or folder named "${newName}" already exists here.`)
      }

      await rename(target, destination)
      return { path: this.toRelative(destination) }
    } catch (error) {
      rethrow(error, newName)
    }
  }

  /** Deletes a file, or a folder and everything inside it. */
  async remove(relativePath: string): Promise<void> {
    const target = await this.resolveInside(relativePath, false)
    const name = this.displayName(relativePath)

    try {
      await rm(target, { recursive: true, force: false })
    } catch (error) {
      rethrow(error, name)
    }
  }

  /** Walks the open folder and returns every file path for quick open and filters. */
  async searchFiles(includeIgnored: boolean): Promise<FileSearchResult> {
    const root = this.requireRoot()
    const files: string[] = []
    let truncated = false

    const stack: string[] = ['']
    while (stack.length > 0 && !truncated) {
      const current = stack.pop() ?? ''
      const dir = current === '' ? root : join(root, current)

      let dirents
      try {
        dirents = await readdir(dir, { withFileTypes: true })
      } catch {
        // A folder we cannot read is skipped; the rest of the tree still works.
        continue
      }

      for (const dirent of dirents) {
        const relativePath = current === '' ? dirent.name : `${current}/${dirent.name}`
        if (dirent.isDirectory()) {
          if (!shouldShowEntry({ name: dirent.name, kind: 'directory' }, includeIgnored)) continue
          stack.push(relativePath)
        } else if (dirent.isFile()) {
          if (files.length >= MAX_SEARCH_RESULTS) {
            truncated = true
            break
          }
          files.push(relativePath)
        }
      }
    }

    files.sort((left, right) => left.localeCompare(right))
    return { files, truncated }
  }
}
