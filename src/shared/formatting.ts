import type { LanguageId } from './project'

export type FormatterKind = 'prettier' | 'black' | 'yapf'

export interface FormatterPlan {
  kind: FormatterKind
  command: string
  args: string[]
}

export function detectFormatter(language: LanguageId, availableCommands: ReadonlySet<string>): FormatterPlan | null {
  const prettierLanguages: readonly LanguageId[] = ['typescript', 'javascript', 'json', 'css', 'markdown', 'html']

  if (prettierLanguages.includes(language)) {
    if (!availableCommands.has('prettier')) return null
    return { kind: 'prettier', command: 'prettier', args: ['--stdin-filepath', '{path}'] }
  }

  if (language === 'python') {
    if (availableCommands.has('black')) {
      return { kind: 'black', command: 'black', args: ['--quiet', '-'] }
    }
    if (availableCommands.has('yapf')) {
      return { kind: 'yapf', command: 'yapf', args: [] }
    }
    return null
  }

  return null
}

export function formatterMissingMessage(language: LanguageId): string {
  if (language === 'python') {
    return 'No Python formatter found. Install black or yapf, or turn off format on save.'
  }
  return 'No formatter found for this file type.'
}
