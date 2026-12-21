export type ProviderKind = 'local' | 'cloud'

export interface ProviderDefinition {
  id: string
  label: string
  kind: ProviderKind
  baseUrl: string
  authType: 'none' | 'api-key' | 'oauth'
}

export const PROVIDERS: ProviderDefinition[] = [
  { id: 'ollama', label: 'Ollama', kind: 'local', baseUrl: 'http://localhost:11434', authType: 'none' },
  { id: 'lmstudio', label: 'LM Studio', kind: 'local', baseUrl: 'http://localhost:1234', authType: 'none' },
  { id: 'openai-compatible', label: 'OpenAI-compatible', kind: 'local', baseUrl: 'http://localhost:8000', authType: 'none' },
  { id: 'llamacpp', label: 'llama.cpp server', kind: 'local', baseUrl: 'http://localhost:8080', authType: 'none' },
  { id: 'gemini', label: 'Gemini', kind: 'cloud', baseUrl: 'https://generativelanguage.googleapis.com', authType: 'api-key' },
  { id: 'openai', label: 'OpenAI', kind: 'cloud', baseUrl: 'https://api.openai.com', authType: 'api-key' },
  { id: 'anthropic', label: 'Anthropic', kind: 'cloud', baseUrl: 'https://api.anthropic.com', authType: 'api-key' },
  { id: 'openrouter', label: 'OpenRouter', kind: 'cloud', baseUrl: 'https://openrouter.ai/api', authType: 'api-key' }
]

export function parseOpenAIModels(payload: unknown): string[] {
  if (!payload || typeof payload !== 'object') return []
  const data = (payload as { data?: unknown }).data
  if (!Array.isArray(data)) return []
  return data.map((item) => (item && typeof item === 'object' ? String((item as { id?: unknown }).id ?? '') : '')).filter(Boolean)
}

export type FitBadge = 'comfortable' | 'tight' | 'too-heavy'

export function estimateFit(modelSizeBytes: number, ramBytes: number, vramBytes: number | null): FitBadge {
  if (ramBytes <= 0) return 'too-heavy'
  const memory = vramBytes && vramBytes > 0 ? Math.max(ramBytes, vramBytes) : ramBytes
  const ratio = modelSizeBytes / memory
  if (ratio < 0.5) return 'comfortable'
  if (ratio < 0.8) return 'tight'
  return 'too-heavy'
}

export function formatTokensPerSecond(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return 'n/a'
  return `${value.toFixed(1)} tok/s`
}

export interface RoutingConfig {
  chat?: string
  autocomplete?: string
  explain?: string
  agent?: string
  review?: string
  fallback?: Record<string, string>
  localFirst?: boolean
}

export function resolveRouting(task: string, routing: RoutingConfig, available: string[], cloudAllowed: boolean): string | null {
  const chosen = routing[task as keyof RoutingConfig]
  if (typeof chosen === 'string' && available.includes(chosen)) {
    const isCloud = chosen.startsWith('cloud:')
    if (isCloud && !cloudAllowed) {
      // fall through to fallback or null
    } else {
      return chosen
    }
  }
  const fallback = routing.fallback?.[task]
  if (fallback && available.includes(fallback)) return fallback
  if (routing.localFirst) {
    const local = available.find((model) => !model.startsWith('cloud:'))
    if (local) return local
  }
  return null
}