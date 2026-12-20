import {
  File,
  FileArchive,
  FileBraces,
  FileCode,
  FileImage,
  FileTerminal,
  FileText,
  FileType,
  Hash
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { fileCategory, type FileCategory } from '@shared/project'

const ICONS: Record<FileCategory, LucideIcon> = {
  typescript: FileCode,
  javascript: FileCode,
  python: FileCode,
  shell: FileTerminal,
  html: FileType,
  css: Hash,
  json: FileBraces,
  markdown: FileText,
  image: FileImage,
  archive: FileArchive,
  text: FileText,
  other: File
}

/** Colored file icon chosen from the file name, used in the explorer and tabs. */
export function FileTypeIcon({ name, size = 15 }: { name: string; size?: number }) {
  const category = fileCategory(name)
  const Icon = ICONS[category]
  return (
    <span className={`file-icon file-icon--${category}`} aria-hidden="true">
      <Icon size={size} />
    </span>
  )
}
