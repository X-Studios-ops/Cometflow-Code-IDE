import { isIgnoredFolderName } from './project'

function isEnvFilePath(path: string): boolean {
  const name = path.slice(path.lastIndexOf('/') + 1).toLowerCase()
  return name === '.env' || name.startsWith('.env.')
}

export type AICodingTask =
  | 'explain'
  | 'fix'
  | 'refactor'
  | 'generate-from-comment'
  | 'generate-docs'
  | 'suggest-imports'
  | 'explain-diagnostic'

export interface ContextMention {
  type: 'file' | 'folder' | 'selection' | 'terminal'
  value: string
}

/** Context window sizes in characters for known models. */
export const MODEL_CONTEXT_WINDOWS: Record<string, number> = {
  'llama3.2': 128_000,
  'llama3.1': 128_000,
  'qwen2.5-coder': 32_000,
  'deepseek-coder': 16_000,
  'codellama': 16_000,
  'gemma2': 8_000,
  'mistral': 32_000,
  default: 8_000
}

export function getContextWindow(model: string | null): number {
  if (!model) return MODEL_CONTEXT_WINDOWS.default ?? 8000
  const key = Object.keys(MODEL_CONTEXT_WINDOWS).find((name) =>
    model.toLowerCase().includes(name)
  )
  return key ? (MODEL_CONTEXT_WINDOWS[key] ?? MODEL_CONTEXT_WINDOWS.default ?? 8000) : (MODEL_CONTEXT_WINDOWS.default ?? 8000)
}

export function estimateChars(text: string): number {
  return text.length
}

export function promptFits(model: string | null, text: string): boolean {
  return estimateChars(text) <= getContextWindow(model) * 0.85
}

export function isSensitiveContextPath(path: string): boolean {
  if (typeof path !== 'string') return true
  const normalized = path.replace(/\\/g, '/').trim()
  if (normalized.length === 0) return true
  const parts = normalized.split('/')
  if (parts.some((part) => isIgnoredFolderName(part))) return true
  if (parts.some((part) => part.startsWith('.') && part !== '.')) return true
  const name = parts[parts.length - 1] ?? ''
  if (isEnvFilePath(name)) return true
  if (/\.(pem|key|p12|pfx)$/i.test(name)) return true
  return false
}

export function parseContextMentions(text: string): ContextMention[] {
  const mentions: ContextMention[] = []
  const regex = /@(file|folder|selection|terminal)(?::([^\s]+))?/g
  let match: RegExpExecArray | null
  while ((match = regex.exec(text)) !== null) {
    mentions.push({
      type: match[1] as ContextMention['type'],
      value: match[2] ?? ''
    })
  }
  return mentions
}

export function stripContextMentions(text: string): string {
  return text.replace(/@(file|folder|selection|terminal)(?::[^\s]+)?/g, '').trim()
}

export function rankRelevantFiles(
  query: string,
  files: { path: string; content: string }[],
  limit = 4
): string[] {
  const terms = query
    .toLowerCase()
    .split(/[^a-z0-9_]+/)
    .filter((term) => term.length > 2)
  if (terms.length === 0) return []

  const scored = files
    .filter((file) => !isSensitiveContextPath(file.path))
    .map((file) => {
      const haystack = (file.path + '\n' + file.content).toLowerCase()
      let score = 0
      for (const term of terms) {
        if (haystack.includes(term)) score += 1
      }
      return { path: file.path, score }
    })
    .filter((item) => item.score > 0)
    .sort((left, right) => right.score - left.score || left.path.localeCompare(right.path))

  return scored.slice(0, limit).map((item) => item.path)
}

export interface CompressedHistory {
  messages: { role: 'user' | 'assistant'; content: string }[]
  compressed: boolean
}

export function compressChatHistory(
  messages: { role: 'user' | 'assistant'; content: string }[],
  maxChars: number
): CompressedHistory {
  const total = messages.reduce((sum, message) => sum + message.content.length, 0)
  if (total <= maxChars) return { messages, compressed: false }

  const kept: { role: 'user' | 'assistant'; content: string }[] = []
  for (let index = messages.length - 1; index >= 0; index -= 1) {
          const message = messages[index]
      if (!message) break
      if (kept.reduce((sum, item) => sum + item.content.length, 0) + message.content.length > maxChars) break
      kept.unshift(message)
  }

  const dropped = messages.length - kept.length
  if (dropped <= 0) return { messages, compressed: false }

  const summary = `[Earlier context compressed: ${dropped} messages summarized.]`
  return {
    messages: [{ role: 'assistant', content: summary }, ...kept],
    compressed: true
  }
}

export function buildAICodingPrompt(
  task: AICodingTask,
  selection: string,
  filePath: string | null,
  extra?: string
): { system: string; user: string } {
  const fileLine = filePath ? `File: ${filePath}` : 'File: (none)'
  const baseSystem =
    'You are a coding assistant. Be concise. For code changes, return only the replacement code in a fenced block.'

  const taskText: Record<AICodingTask, string> = {
    explain: 'Explain the selected code in plain language.',
    fix: 'Fix the bug in the selected code. Return the corrected code in a fenced block.',
    refactor: 'Refactor the selected code for clarity and maintainability. Return the new code in a fenced block.',
    'generate-from-comment': 'Generate the function described by the comment. Return only code in a fenced block.',
    'generate-docs': 'Generate documentation comments for the selected code. Return only the documented code in a fenced block.',
    'suggest-imports': 'Suggest missing imports for the selected code. Return only import statements.',
    'explain-diagnostic': 'Explain the diagnostic or error and suggest a fix.'
  }

  const user = [taskText[task], fileLine, extra ? `Context: ${extra}` : '', 'Selection:', selection.trim()]
    .filter(Boolean)
    .join('\n\n')

  return { system: baseSystem, user }
}
export interface ModelProfile {
  chatModel: string | null
  taskModels: {
    autocomplete: string | null
    explain: string | null
    agent: string | null
  }
}

export function createDefaultModelProfile(): ModelProfile {
  return {
    chatModel: null,
    taskModels: { autocomplete: null, explain: null, agent: null }
  }
}

export function mergeModelProfile(base: ModelProfile, override: Partial<ModelProfile>): ModelProfile {
  return {
    chatModel: override.chatModel ?? base.chatModel,
    taskModels: {
      autocomplete: override.taskModels?.autocomplete ?? base.taskModels.autocomplete,
      explain: override.taskModels?.explain ?? base.taskModels.explain,
      agent: override.taskModels?.agent ?? base.taskModels.agent
    }
  }
}

export function extractFencedCode(text: string): string | null {
  const match = text.match(/```[^`\n]*\n([\s\S]*?)```/)
  if (!match) return null
  return (match[1] ?? '').replace(/\n$/, '')
}

export function replaceSelection(source: string, selection: string, replacement: string): string {
  if (selection.trim().length === 0) return source
  const index = source.indexOf(selection)
  if (index === -1) return source
  return source.slice(0, index) + replacement + source.slice(index + selection.length)
}

export function trimContextFiles(
  files: { path: string; content: string }[],
  maxChars: number
): { included: { path: string; content: string }[]; dropped: number } {
  const included: { path: string; content: string }[] = []
  let used = 0
  for (const file of files) {
    if (used + file.content.length > maxChars) {
      return { included, dropped: files.length - included.length }
    }
    included.push(file)
    used += file.content.length
  }
  return { included, dropped: 0 }
}
