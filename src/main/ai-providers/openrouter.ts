import { OpenAiCompatibleProvider } from './openai-compatible'

export const OPENROUTER_BASE_URL = 'https://openrouter.ai/api/v1'

export class OpenRouterProvider extends OpenAiCompatibleProvider {
  constructor(apiKey: string, fetchImpl?: (input: string | URL | Request, init?: RequestInit) => Promise<Response>) {
    super({ id: 'openrouter', label: 'OpenRouter', baseUrl: OPENROUTER_BASE_URL, apiKey, fetchImpl })
  }
}
