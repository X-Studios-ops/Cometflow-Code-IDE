import type { LocalModel } from '@shared/contracts'

export interface ProviderProbe {
  online: boolean
  version: string | null
  models: LocalModel[]
  error: string | null
}

export interface ProviderMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

export interface ProviderChatRequest {
  model: string
  messages: ProviderMessage[]
  temperature: number
}

/**
 * The contract every local model provider must follow. Ollama is the first
 * implementation. Other local runtimes can be added without changing the UI.
 */
export interface AiProvider {
  readonly id: string
  readonly label: string
  readonly baseUrl: string
  /** Checks that the provider is reachable and lists its installed models. */
  probe(): Promise<ProviderProbe>
  /** Streams a chat reply. Calls onDelta for each text fragment. */
  streamChat(
    request: ProviderChatRequest,
    signal: AbortSignal,
    onDelta: (content: string) => void
  ): Promise<void>
}
