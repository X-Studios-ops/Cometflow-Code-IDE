import type { AiProvider, ProviderMessage } from './provider'
import type { LocalModel } from '@shared/contracts'

export interface CloudModel {
  id: string
  label: string
}

export interface ProviderVerification {
  valid: boolean
  message: string
  details: string | null
}

export interface CloudProvider extends AiProvider {
  listModels(signal?: AbortSignal): Promise<CloudModel[]>
  verifyKey(signal?: AbortSignal): Promise<ProviderVerification>
}

export interface FetchImpl {
  (input: string | URL | Request, init?: RequestInit): Promise<Response>
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function textOrNull(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null
}

export function providerMessageToText(messages: ProviderMessage[], role: ProviderMessage['role']): string {
  return messages
    .filter((message) => message.role === role)
    .map((message) => message.content)
    .join('\n\n')
    .trim()
}

export function parseJsonSafe(text: string): unknown {
  if (text.trim().length === 0) return null
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

export function describeHttpError(status: number, detail: string | null): string {
  if (detail && detail.trim().length > 0) return detail.trim().slice(0, 300)
  if (status === 401 || status === 403) return 'The API key was rejected.'
  if (status === 429) return 'The provider rate-limited the request. Try again later.'
  if (status >= 500) return `The provider is unavailable (HTTP ${status}).`
  return `The provider answered with HTTP ${status}.`
}

export function withTimeout(signal: AbortSignal | undefined, ms: number): AbortSignal {
  if (signal) return signal
  return AbortSignal.timeout(ms)
}

// Re-export LocalModel type for provider tests that want to compare shapes.
export type { LocalModel }
