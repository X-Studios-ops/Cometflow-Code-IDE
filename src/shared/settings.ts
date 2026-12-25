import type { AppSettings, AppTheme, EditorTheme } from './contracts'
import { DEFAULT_POLICIES, PERMISSION_POLICIES, type PermissionPolicies } from './permission-gate'
import {
  DEFAULT_AUTOCOMPLETE_ENABLED,
  DEFAULT_AUTOCOMPLETE_MAX_CHARS,
  clampAutocompleteMaxChars
} from './autocomplete'

export const DEFAULT_OLLAMA_URL = 'http://127.0.0.1:11434'
export const DEFAULT_SYSTEM_PROMPT =
  'You are a thoughtful coding assistant inside Cometflow IDE. Give clear, direct answers. Use short code examples when they help. Say when you are unsure.'
export const DEFAULT_TEMPERATURE = 0.7
export const MIN_TEMPERATURE = 0
export const MAX_TEMPERATURE = 2
export const MAX_SYSTEM_PROMPT_LENGTH = 20_000

export const GITHUB_CLIENT_ID_PATTERN = /^[A-Za-z0-9._-]{6,100}$/

export const DEFAULT_EDITOR_THEME: EditorTheme = 'light'
export const DEFAULT_EDITOR_FONT_SIZE = 13
export const DEFAULT_EDITOR_TAB_SIZE = 2
export const MIN_EDITOR_TAB_SIZE = 1
export const MAX_EDITOR_TAB_SIZE = 8
export const DEFAULT_APP_THEME: AppTheme = 'light'
export const MIN_EDITOR_FONT_SIZE = 10
export const MAX_EDITOR_FONT_SIZE = 28

export function createDefaultSettings(): AppSettings {
  return {
    ollamaUrl: DEFAULT_OLLAMA_URL,
    lowMemoryMode: false,
    reducedMotion: false,
    activityBarOrder: [],
    activityBarHidden: [],
    routing: { localFirst: true },
    selectedModel: null,
    systemPrompt: DEFAULT_SYSTEM_PROMPT,
    temperature: DEFAULT_TEMPERATURE,
    sendOnEnter: true,
    githubClientId: null,
    editorTheme: DEFAULT_EDITOR_THEME,
    appTheme: DEFAULT_APP_THEME,
    editorWordWrap: false,
    editorMinimap: true,
    editorFontSize: DEFAULT_EDITOR_FONT_SIZE,
    editorTabSize: DEFAULT_EDITOR_TAB_SIZE,
    terminalShell: null,
    gitAuthorName: '',
    gitAuthorEmail: '',
    showIgnoredFolders: false,
    autocompleteEnabled: DEFAULT_AUTOCOMPLETE_ENABLED,
    autocompleteModel: null,
    autocompleteMaxChars: DEFAULT_AUTOCOMPLETE_MAX_CHARS,
    formatOnSave: false,
    aiAutoContext: true,
    chatCompression: true,
    agentRetryLimit: 2,
    agentVerificationCommand: 'npm test',
    permissionPolicies: { ...DEFAULT_POLICIES },
    agentPermissions: {
      fileModification: true,
      terminalCommand: true,
      networkRequest: true,
      dependencyInstall: true,
      deploy: true,
      destructiveAlwaysAsk: true
    },
    customKeybindings: [],
    snippets: [
      { prefix: 'fn', name: 'function', body: 'function ${1:name}(${2:params}) {\n  ${3:// body}\n}' },
      { prefix: 'cls', name: 'class', body: 'class ${1:Name} {\n  ${2:// body}\n}' },
      { prefix: 'iface', name: 'interface', body: 'interface ${1:Name} {\n  ${2:// body}\n}' },
      { prefix: 'test', name: 'test', body: 'test("${1:name}", () => {\n  ${2:// body}\n})' },
      { prefix: 'log', name: 'console log', body: 'console.log(${1:value})' }
    ],
    apiHistory: [],
    apiSecrets: {}
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function normalizeOllamaUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null

  let candidate = raw.trim()
  if (candidate.length === 0 || candidate.length > 2048) return null
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(candidate)) {
    candidate = `http://${candidate}`
  }

  try {
    const url = new URL(candidate)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
    if (url.username !== '' || url.password !== '') return null
    if (url.hostname === '') return null

    url.search = ''
    url.hash = ''
    url.pathname = url.pathname.replace(/\/+$/, '')

    return url.toString().replace(/\/+$/, '')
  } catch {
    return null
  }
}

export function isLoopbackUrl(raw: string): boolean {
  const normalized = normalizeOllamaUrl(raw)
  if (!normalized) return false

  const hostname = new URL(normalized).hostname.toLowerCase()
  return (
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname === '[::1]' ||
    hostname === '::1' ||
    /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(hostname)
  )
}

function clampTemperature(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_TEMPERATURE
  const clamped = Math.min(MAX_TEMPERATURE, Math.max(MIN_TEMPERATURE, value))
  return Math.round(clamped * 100) / 100
}

export function clampEditorTabSize(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_EDITOR_TAB_SIZE
  const clamped = Math.min(MAX_EDITOR_TAB_SIZE, Math.max(MIN_EDITOR_TAB_SIZE, value))
  return Math.round(clamped)
}

export function clampEditorFontSize(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_EDITOR_FONT_SIZE
  const clamped = Math.min(MAX_EDITOR_FONT_SIZE, Math.max(MIN_EDITOR_FONT_SIZE, value))
  return Math.round(clamped)
}

export function normalizeGithubClientId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const trimmed = raw.trim()
  if (trimmed.length === 0 || !GITHUB_CLIENT_ID_PATTERN.test(trimmed)) return null
  return trimmed
}

function sanitizeEditorTheme(value: unknown): EditorTheme {
  return value === 'dark' || value === 'light' ? value : DEFAULT_EDITOR_THEME
}

function sanitizeAppTheme(value: unknown): AppTheme {
  return value === 'light' || value === 'dark' || value === 'system' ? value : DEFAULT_APP_THEME
}

function sanitizePermissionPolicies(value: unknown): PermissionPolicies {
  const defaults = createDefaultSettings().permissionPolicies
  if (!isRecord(value)) return defaults
  const result: PermissionPolicies = { ...defaults }
  for (const key of Object.keys(defaults) as (keyof PermissionPolicies)[]) {
    const candidate = value[key]
    if (typeof candidate === 'string' && (PERMISSION_POLICIES as string[]).includes(candidate)) {
      result[key] = candidate as PermissionPolicies[typeof key]
    }
  }
  return result
}

export function sanitizeSettings(input: unknown): AppSettings {
  const defaults = createDefaultSettings()
  if (!isRecord(input)) return defaults

      const ollamaUrl = normalizeOllamaUrl(input.ollamaUrl) ?? defaults.ollamaUrl
    const lowMemoryMode = typeof input.lowMemoryMode === 'boolean' ? input.lowMemoryMode : defaults.lowMemoryMode
    const reducedMotion = typeof input.reducedMotion === 'boolean' ? input.reducedMotion : defaults.reducedMotion
    const activityBarOrder = Array.isArray(input.activityBarOrder) ? input.activityBarOrder.map(String) : defaults.activityBarOrder
    const activityBarHidden = Array.isArray(input.activityBarHidden) ? input.activityBarHidden.map(String) : defaults.activityBarHidden
    const routing = isRecord(input.routing) ? input.routing as AppSettings['routing'] : defaults.routing

  const selectedModel =
    typeof input.selectedModel === 'string' && input.selectedModel.trim().length > 0
      ? input.selectedModel.trim().slice(0, 200)
      : null

  const systemPrompt =
    typeof input.systemPrompt === 'string'
      ? input.systemPrompt.slice(0, MAX_SYSTEM_PROMPT_LENGTH)
      : defaults.systemPrompt

  return {
    ollamaUrl,
    lowMemoryMode,
    reducedMotion,
    activityBarOrder,
    activityBarHidden,
    routing,
    selectedModel,
    systemPrompt,
    temperature: clampTemperature(input.temperature),
    sendOnEnter: typeof input.sendOnEnter === 'boolean' ? input.sendOnEnter : defaults.sendOnEnter,
    githubClientId: normalizeGithubClientId(input.githubClientId),
    editorTheme: sanitizeEditorTheme(input.editorTheme),
    appTheme: sanitizeAppTheme(input.appTheme),
    editorWordWrap:
      typeof input.editorWordWrap === 'boolean' ? input.editorWordWrap : defaults.editorWordWrap,
    editorMinimap:
      typeof input.editorMinimap === 'boolean' ? input.editorMinimap : defaults.editorMinimap,
    editorFontSize: clampEditorFontSize(input.editorFontSize),
    editorTabSize: clampEditorTabSize(input.editorTabSize),
    terminalShell:
      typeof input.terminalShell === 'string' && input.terminalShell.trim().length > 0
        ? input.terminalShell.trim().slice(0, 200)
        : null,
    gitAuthorName:
      typeof input.gitAuthorName === 'string' ? input.gitAuthorName.trim().slice(0, 200) : '',
    gitAuthorEmail:
      typeof input.gitAuthorEmail === 'string' ? input.gitAuthorEmail.trim().slice(0, 200) : '',
    showIgnoredFolders:
      typeof input.showIgnoredFolders === 'boolean'
        ? input.showIgnoredFolders
        : defaults.showIgnoredFolders,
    autocompleteEnabled:
      typeof input.autocompleteEnabled === 'boolean' ? input.autocompleteEnabled : defaults.autocompleteEnabled,
    autocompleteModel:
      typeof input.autocompleteModel === 'string' && input.autocompleteModel.trim().length > 0
        ? input.autocompleteModel.trim().slice(0, 200)
        : null,
    autocompleteMaxChars: clampAutocompleteMaxChars(input.autocompleteMaxChars),
    formatOnSave: typeof input.formatOnSave === 'boolean' ? input.formatOnSave : defaults.formatOnSave,
    aiAutoContext: typeof input.aiAutoContext === 'boolean' ? input.aiAutoContext : defaults.aiAutoContext,
    chatCompression: typeof input.chatCompression === 'boolean' ? input.chatCompression : defaults.chatCompression,
    agentRetryLimit: typeof input.agentRetryLimit === 'number' ? input.agentRetryLimit : defaults.agentRetryLimit,
    agentVerificationCommand: typeof input.agentVerificationCommand === 'string' || input.agentVerificationCommand === null ? input.agentVerificationCommand : defaults.agentVerificationCommand,
    permissionPolicies: sanitizePermissionPolicies(input.permissionPolicies),
    agentPermissions: isRecord(input.agentPermissions)
      ? {
          fileModification: typeof input.agentPermissions.fileModification === 'boolean' ? input.agentPermissions.fileModification : defaults.agentPermissions.fileModification,
          terminalCommand: typeof input.agentPermissions.terminalCommand === 'boolean' ? input.agentPermissions.terminalCommand : defaults.agentPermissions.terminalCommand,
          networkRequest: typeof input.agentPermissions.networkRequest === 'boolean' ? input.agentPermissions.networkRequest : defaults.agentPermissions.networkRequest,
          dependencyInstall: typeof input.agentPermissions.dependencyInstall === 'boolean' ? input.agentPermissions.dependencyInstall : defaults.agentPermissions.dependencyInstall,
          deploy: typeof input.agentPermissions.deploy === 'boolean' ? input.agentPermissions.deploy : defaults.agentPermissions.deploy,
          destructiveAlwaysAsk: true
        }
      : defaults.agentPermissions,
    customKeybindings: Array.isArray(input.customKeybindings) ? input.customKeybindings.filter(isRecord).map((item) => ({ command: String(item.command ?? ''), key: String(item.key ?? '') })).filter((item) => item.command && item.key) : defaults.customKeybindings,
    snippets: Array.isArray(input.snippets) ? input.snippets.filter(isRecord).map((item) => ({ prefix: String(item.prefix ?? ''), name: String(item.name ?? ''), body: String(item.body ?? '') })).filter((item) => item.prefix && item.body) : defaults.snippets,
    apiHistory: Array.isArray(input.apiHistory) ? input.apiHistory.filter(isRecord).map((item) => ({ method: String(item.method ?? 'GET'), url: String(item.url ?? ''), status: String(item.status ?? ''), time: Number(item.time ?? 0), timestamp: Number(item.timestamp ?? Date.now()) })) : defaults.apiHistory,
    apiSecrets: isRecord(input.apiSecrets) ? Object.fromEntries(Object.entries(input.apiSecrets).map(([key, value]) => [key, String(value)])) : defaults.apiSecrets
  }
}
