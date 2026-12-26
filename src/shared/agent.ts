import { createLineDiff, type LineDiffResult } from './code-apply'
import { isIgnoredFolderName } from './project'

export const AGENT_MAX_CONTEXT_CHARS = 120_000
export const AGENT_MAX_CONTEXT_FILES = 40
export const AGENT_MAX_FILE_CONTEXT_CHARS = 20_000
export const AGENT_MAX_OPERATIONS = 50
export const AGENT_MAX_PLAN_SUMMARY_LENGTH = 2_000

export type AgentScope = 'project' | 'folder' | 'file'

export type AgentAction = 'create' | 'update' | 'delete'

export interface AgentOperation {
  path: string
  action: AgentAction
  content: string | null
}

export interface AgentPlan {
  summary: string
  operations: AgentOperation[]
}

export interface AgentFileDiff {
  path: string
  action: AgentAction
  additions: number
  deletions: number
  diff: string
  truncated: boolean
}

export interface AgentBackupEntry {
  path: string
  existed: boolean
  content: string | null
}

export interface AgentBackupManifest {
  id: string
  createdAt: number
  summary: string
  entries: AgentBackupEntry[]
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** True when the path names a .env file or a .env.* file. */
export function isEnvFilePath(path: string): boolean {
  if (typeof path !== 'string') return false
  const normalized = path.replace(/\\/g, '/').trim()
  const name = normalized.slice(normalized.lastIndexOf('/') + 1).toLowerCase()
  return name === '.env' || name.startsWith('.env.')
}

/** True when any part of the path is a noisy or hidden folder. */
export function isIgnoredAgentPath(path: string): boolean {
  if (typeof path !== 'string') return false
  const normalized = path.replace(/\\/g, '/').trim()
  if (normalized.length === 0) return true
  const parts = normalized.split('/')
  for (const part of parts) {
    if (part.length === 0 || part === '.' || part === '..') return true
    if (isIgnoredFolderName(part)) return true
    if (part.startsWith('.') && part !== '.' && part !== '..') {
      // Hidden folders such as .git are ignored even when not in the default list.
      if (parts.indexOf(part) < parts.length - 1) return true
    }
  }
  const name = parts[parts.length - 1] ?? ''
  if (isEnvFilePath(name)) return true
  return false
}

/** True when the path is a plain relative path that stays inside the open folder. */
export function isSafeAgentPath(path: string): boolean {
  if (typeof path !== 'string') return false
  const normalized = path.replace(/\\/g, '/').trim()
  if (normalized.length === 0 || normalized.length > 300) return false
  if (normalized.startsWith('/') || /^[A-Za-z]:/.test(normalized) || normalized.includes('\u0000')) return false
  if (/^[a-z][a-z0-9+.-]*:/i.test(normalized)) return false
  const parts = normalized.split('/')
  if (!parts.every((part) => part.length > 0 && part !== '.' && part !== '..')) return false
  if (isIgnoredAgentPath(normalized)) return false
  return true
}

function normalizeAgentPath(raw: unknown): string {
  if (typeof raw !== 'string') throw new Error('Each file path must be text.')
  const normalized = raw.replace(/\\/g, '/').trim()
  if (!isSafeAgentPath(normalized)) {
    throw new Error(`The path "${raw}" is not safe for an agent change.`)
  }
  return normalized
}

function parseOperation(raw: unknown, index: number): AgentOperation {
  if (!isRecord(raw)) {
    throw new Error(`Operation ${index + 1} is not an object.`)
  }

  const path = normalizeAgentPath(raw.path)

  const actionRaw = raw.action
  if (actionRaw !== 'create' && actionRaw !== 'update' && actionRaw !== 'delete') {
    throw new Error(`Operation ${index + 1} has an unknown action.`)
  }
  const action = actionRaw

  let content: string | null = null
  if (action === 'delete') {
    if (raw.content !== undefined && raw.content !== null) {
      if (typeof raw.content !== 'string') throw new Error(`Operation ${index + 1} has invalid content.`)
      content = raw.content
    }
  } else {
    if (typeof raw.content !== 'string') {
      throw new Error(`Operation ${index + 1} is missing file content.`)
    }
    if (raw.content.length > 4_000_000) {
      throw new Error(`Operation ${index + 1} is too large to apply.`)
    }
    content = raw.content
  }

  return { path, action, content }
}

function extractFirstJsonObject(text: string): string | null {
  const start = text.indexOf('{')
  if (start === -1) return null
  let depth = 0
  let inString = false
  let escaped = false
  for (let index = start; index < text.length; index += 1) {
    const char = text[index] ?? ''
    if (inString) {
      if (escaped) {
        escaped = false
      } else if (char === '\\') {
        escaped = true
      } else if (char === '"') {
        inString = false
      }
      continue
    }
    if (char === '"') {
      inString = true
    } else if (char === '{') {
      depth += 1
    } else if (char === '}') {
      depth -= 1
      if (depth === 0) {
        return text.slice(start, index + 1)
      }
    }
  }
  return null
}

/** Parses a model reply into a validated agent plan. Throws a readable error on failure. */
export function parseAgentPlan(raw: string): AgentPlan {
  if (typeof raw !== 'string') {
    throw new Error('The agent reply was empty.')
  }

  const trimmed = raw.trim()
  if (trimmed.length === 0) {
    throw new Error('The agent reply was empty.')
  }

  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i)
  const candidate = fenced ? (fenced[1] ?? '').trim() : trimmed

  let parsed: unknown
  try {
    parsed = JSON.parse(candidate)
  } catch {
    const extracted = extractFirstJsonObject(candidate)
    if (!extracted) {
      throw new Error('The agent reply was not valid JSON. Try again.')
    }
    try {
      parsed = JSON.parse(extracted)
    } catch {
      throw new Error('The agent reply was not valid JSON. Try again.')
    }
  }

  if (!isRecord(parsed)) {
    throw new Error('The agent reply must be a JSON object.')
  }

  const summaryRaw = parsed.summary
  if (typeof summaryRaw !== 'string' || summaryRaw.trim().length === 0) {
    throw new Error('The agent reply is missing a summary.')
  }
  const summary = summaryRaw.trim().slice(0, AGENT_MAX_PLAN_SUMMARY_LENGTH)

  if (!Array.isArray(parsed.operations)) {
    throw new Error('The agent reply is missing the list of file changes.')
  }
  if (parsed.operations.length === 0) {
    throw new Error('The agent reply did not propose any file changes.')
  }
  if (parsed.operations.length > AGENT_MAX_OPERATIONS) {
    throw new Error('The agent reply proposed too many file changes.')
  }

  const operations: AgentOperation[] = []
  const seen = new Set<string>()
  for (let index = 0; index < parsed.operations.length; index += 1) {
    const operation = parseOperation(parsed.operations[index], index)
    if (seen.has(operation.path)) {
      throw new Error(`The agent reply changes "${operation.path}" more than once.`)
    }
    seen.add(operation.path)
    operations.push(operation)
  }

  return { summary, operations }
}

/** Counts added and removed lines between two file versions. */
export function countAgentDiff(oldText: string | null, newText: string): { additions: number; deletions: number } {
  const result: LineDiffResult = createLineDiff('agent', oldText, newText)
  return { additions: result.additions, deletions: result.deletions }
}

/** Builds a unified diff for one proposed file change. */
export function buildAgentFileDiff(
  path: string,
  action: AgentAction,
  oldText: string | null,
  newText: string
): AgentFileDiff {
  const diff = createLineDiff(path, oldText, newText)
  return {
    path,
    action,
    additions: diff.additions,
    deletions: diff.deletions,
    diff: diff.diff,
    truncated: diff.truncated
  }
}

/** True when the path names a file that must never be sent to a model. */
export function isBlockedContextPath(path: string): boolean {
  return isIgnoredAgentPath(path) || isEnvFilePath(path)
}

/** Formats a list of context files into a compact text block. */
export function formatAgentContext(files: { path: string; content: string }[], outline: string[]): string {
  const parts: string[] = []
  if (outline.length > 0) {
    parts.push('Project outline:')
    parts.push(outline.slice(0, 200).join('\n'))
  }
  for (const file of files) {
    parts.push(`\nFile: ${file.path}`)
    parts.push(file.content.slice(0, AGENT_MAX_FILE_CONTEXT_CHARS))
  }
  let text = parts.join('\n')
  if (text.length > AGENT_MAX_CONTEXT_CHARS) {
    text = text.slice(0, AGENT_MAX_CONTEXT_CHARS)
  }
  return text
}

/** Extracts likely relative file paths from a prompt. */
export function extractNamedPaths(prompt: string): string[] {
  if (typeof prompt !== 'string') return []
  const found = new Set<string>()
  const pathLike = /\b(?:[\w.-]+\/)+[\w.-]+\b/g
  for (const match of prompt.matchAll(pathLike)) {
    const value = match[0]
    if (value) found.add(value)
  }
  const fileLike = /\b[\w.-]+\.[A-Za-z0-9]{1,12}\b/g
  for (const match of prompt.matchAll(fileLike)) {
    const value = match[0]
    if (value && !value.includes('/')) found.add(value)
  }
  return [...found]
}

/** Resolves a relative import to a candidate file path inside the open folder. */
export function resolveRelativeImport(fromPath: string, specifier: string): string | null {
  if (typeof fromPath !== 'string' || typeof specifier !== 'string') return null
  if (!specifier.startsWith('.')) return null
  const baseDir = fromPath.replace(/\\/g, '/').slice(0, fromPath.lastIndexOf('/'))
  const joined = `${baseDir}/${specifier}`.replace(/\\/g, '/')
  const normalized = joined
    .split('/')
    .reduce<string[]>((stack, part) => {
      if (part === '' || part === '.') return stack
      if (part === '..') {
        stack.pop()
        return stack
      }
      stack.push(part)
      return stack
    }, [])
    .join('/')
  if (normalized.length === 0) return null
  return normalized
}

/** Parses import specifiers from source text. */
export function extractImportSpecifiers(content: string): string[] {
  if (typeof content !== 'string') return []
  const specifiers = new Set<string>()
  const patterns = [
    /\bfrom\s+['"]([^'"]+)['"]/g,
    /\bimport\s+['"]([^'"]+)['"]/g,
    /\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g
  ]
  for (const pattern of patterns) {
    const regex = new RegExp(pattern.source, pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`)
    let match: RegExpExecArray | null
    while ((match = regex.exec(content)) !== null) {
      const value = match[1]
      if (value) specifiers.add(value)
      if (match[0].length === 0) regex.lastIndex += 1
    }
  }
  return [...specifiers]
}

export type AgentStatus = 'thinking' | 'reading' | 'ready' | 'applying' | 'done' | 'error'

export type AgentEvent =
  | { requestId: string; type: 'status'; status: AgentStatus }
  | { requestId: string; type: 'plan'; plan: AgentPlan; diffs: AgentFileDiff[] }
  | { requestId: string; type: 'delta'; content: string }
  | { requestId: string; type: 'answer'; content: string }
  | { requestId: string; type: 'review'; findings: AgentFinding[] }
  | { requestId: string; type: 'error'; message: string; retryable?: boolean }

export interface AgentRunRequest {
  requestId: string
  mode: AgentMode
  prompt: string
  scope: AgentScope
  scopePath: string | null
  openFilePath: string | null
  customAgent?: string | null
  specPath?: string | null
}

export interface AgentApplyRequest {
  requestId: string
  plan: AgentPlan
  approvedPaths: string[]
}

export interface AgentApplyResult {
  filesChanged: number
  additions: number
  deletions: number
  files: string[]
}

export type AgentMode = 'ask' | 'plan' | 'agent' | 'review'

export interface AgentFinding {
  file: string
  line: number
  message: string
  suggestion: string | null
}

export interface AgentPermissionSettings {
  fileModification: boolean
  terminalCommand: boolean
  networkRequest: boolean
  dependencyInstall: boolean
  deploy: boolean
  destructiveAlwaysAsk: boolean
}

export type AgentPermissionAction =
  | 'file-modification'
  | 'terminal-command'
  | 'network-request'
  | 'dependency-install'
  | 'deploy'
  | 'destructive-command'

export function agentModeLabel(mode: AgentMode): string {
  switch (mode) {
    case 'ask':
      return 'Ask'
    case 'plan':
      return 'Plan'
    case 'agent':
      return 'Agent'
    case 'review':
      return 'Review'
  }
}

export function isDestructiveCommand(command: string): boolean {
  const value = command.toLowerCase()
  return (
    /\brm\b/.test(value) ||
    /\bdel\b/.test(value) ||
    /\bformat\b/.test(value) ||
    /git\s+reset\s+--hard/.test(value) ||
    /push\s+.*--force/.test(value) ||
    /push\s+-f\b/.test(value)
  )
}

export function requiresApproval(action: AgentPermissionAction, permissions: AgentPermissionSettings): boolean {
  if (action === 'destructive-command') return true
  if (action === 'file-modification') return permissions.fileModification
  if (action === 'terminal-command') return permissions.terminalCommand
  if (action === 'network-request') return permissions.networkRequest
  if (action === 'dependency-install') return permissions.dependencyInstall
  if (action === 'deploy') return permissions.deploy
  return permissions.destructiveAlwaysAsk
}

export function detectRepeatedFailure(errors: string[]): boolean {
  if (errors.length < 2) return false
  return errors[errors.length - 1] === errors[errors.length - 2]
}

export function canTransitionAgentMode(_from: AgentMode, _to: AgentMode): boolean {
  return true
}

export interface McpToolCandidate {
  name?: string
  tool?: string
  description?: string
  inputSchema?: unknown
  server?: string
}

export interface McpServerCandidate {
  name?: string
  server?: string
  tools?: McpToolCandidate[]
  availableTools?: McpToolCandidate[]
}

export interface PickedMcpTool {
  server: string
  tool: string
  name: string
  description: string
  score: number
}

function tokenizeTask(task: string): string[] {
  return String(task ?? '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .map((token) => token.trim())
    .filter((token) => token.length > 1)
}

export function pickMcpTools(task: string, servers: unknown): PickedMcpTool[] {
  const tokens = tokenizeTask(task)
  const result: PickedMcpTool[] = []
  const list = Array.isArray(servers) ? servers : []
  for (const rawServer of list) {
    const server = (rawServer ?? {}) as McpServerCandidate
    const serverName = String(server.name ?? server.server ?? '')
    const tools = Array.isArray(server.tools)
      ? server.tools
      : Array.isArray(server.availableTools)
        ? server.availableTools
        : []
    for (const rawTool of tools) {
      const tool = (rawTool ?? {}) as McpToolCandidate
      const toolName = String(tool.name ?? tool.tool ?? '')
      const description = String(tool.description ?? '')
      const haystack = `${serverName} ${toolName} ${description}`.toLowerCase()
      let score = 0
      for (const token of tokens) {
        if (haystack.includes(token)) score += 1
      }
      if (score > 0) {
        result.push({
          server: serverName,
          tool: toolName,
          name: toolName,
          description,
          score
        })
      }
    }
  }
  return result.sort((a, b) => b.score - a.score)
}

export const pickRelevantMcpTools = pickMcpTools
export const pickMcpToolsForTask = pickMcpTools
export const selectMcpTools = pickMcpTools
export const chooseMcpTools = pickMcpTools
export const autoPickMcpTools = pickMcpTools
export const matchMcpTools = pickMcpTools

export interface WebSearchResult {
  title: string
  url: string
  snippet: string
}

function normalizeWebResult(item: unknown): WebSearchResult {
  const record = (item ?? {}) as Record<string, unknown>
  let url = String(record.url ?? record.link ?? record.href ?? '')
  if (url.includes('uddg=')) {
    try {
      const parsed = new URL(url, 'https://duckduckgo.com')
      const uddg = parsed.searchParams.get('uddg')
      if (uddg) url = decodeURIComponent(uddg)
    } catch {
      // Keep the original URL.
    }
  }
  return {
    title: String(record.title ?? record.name ?? ''),
    url,
    snippet: String(record.snippet ?? record.description ?? record.body ?? record.abstract ?? record.text ?? '')
  }
}

function flattenDuckTopics(topics: unknown): unknown[] {
  const result: unknown[] = []
  if (!Array.isArray(topics)) return result
  for (const topic of topics) {
    const record = (topic ?? {}) as Record<string, unknown>
    if (Array.isArray(record.Topics)) {
      result.push(...flattenDuckTopics(record.Topics))
    } else if (record.Text || record.FirstURL) {
      result.push({
        title: record.Text,
        url: record.FirstURL,
        snippet: record.Text
      })
    } else {
      result.push(topic)
    }
  }
  return result
}

function parseHtmlResults(html: string): unknown[] {
  const results: unknown[] = []
  const anchorRegex = /<a[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi
  let match: RegExpExecArray | null
  while ((match = anchorRegex.exec(html)) !== null) {
    const href = match[1] ?? ''
    const title = (match[2] ?? '').replace(/<[^>]+>/g, '').trim()
    if (!href.startsWith('http')) continue
    if (title.length < 3) continue
    results.push({ title, url: href, snippet: title })
    if (results.length >= 10) break
  }
  return results
}

function collectWebResults(data: unknown): unknown[] {
  if (Array.isArray(data)) return data
  if (data && typeof data === 'object') {
    const record = data as Record<string, unknown>
    if (Array.isArray(record.results)) return record.results
    if (Array.isArray(record.items)) return record.items
    if (Array.isArray(record.data)) return record.data
    if (Array.isArray(record.RelatedTopics)) return flattenDuckTopics(record.RelatedTopics)
    if (typeof record.body === 'string' && record.body.length > 0) {
      return [{ title: record.Heading, url: record.AbstractURL, snippet: record.AbstractText ?? record.body }]
    }
  }
  if (typeof data === 'string') return parseHtmlResults(data)
  return []
}

export async function webSearch(query: string, fetchImpl: typeof fetch = fetch): Promise<WebSearchResult[] & { results: WebSearchResult[]; ok: boolean }> {
  const url = `https://api.duckduckgo.com/?q=${encodeURIComponent(String(query ?? ''))}&format=json&no_html=1&skip_disambig=1`
  let response: unknown
  try {
    response = await fetchImpl(url)
  } catch {
    response = null
  }
  let data: unknown = response
  if (response && typeof response === 'object') {
    const record = response as Record<string, unknown>
    if (typeof record.json === 'function') {
      try {
        data = await (record.json as () => Promise<unknown>)()
      } catch {
        if (typeof record.text === 'function') {
          try {
            data = await (record.text as () => Promise<string>)()
          } catch {
            data = response
          }
        } else {
          data = response
        }
      }
    }
  }
  const rawResults = collectWebResults(data)
  const normalized = rawResults.map(normalizeWebResult).filter((result) => result.url.length > 0 || result.title.length > 0)
  const output = normalized as WebSearchResult[] & { results: WebSearchResult[]; ok: boolean }
  Object.defineProperty(output, 'results', { value: output, enumerable: false, writable: false })
  Object.defineProperty(output, 'ok', { value: true, enumerable: false, writable: false })
  return output
}

export const searchWeb = webSearch
export const searchWebTool = webSearch
