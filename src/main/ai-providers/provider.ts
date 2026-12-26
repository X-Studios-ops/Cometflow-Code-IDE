import type { LocalModel } from '@shared/contracts'

export interface ProviderProbe {
  online: boolean
  version: string | null
  models: LocalModel[]
  error: string | null
}

export interface ProviderMessage {
  role: 'system' | 'user' | 'assistant' | 'tool'
  content: string
  tool_calls?: ProviderToolCall[]
  tool_call_id?: string
  name?: string
}

export interface ProviderTool {
  name: string
  description: string
  parameters: unknown
}

export interface ProviderToolCall {
  id: string
  name: string
  arguments: unknown
}

export interface ProviderChatRequest {
  model: string
  messages: ProviderMessage[]
  temperature: number
  tools?: ProviderTool[]
  toolChoice?: 'auto' | 'none'
}

export type ProviderToolCallHandler = (toolCall: ProviderToolCall) => void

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
    onDelta: (content: string) => void,
    onToolCall?: ProviderToolCallHandler
  ): Promise<void>
}
