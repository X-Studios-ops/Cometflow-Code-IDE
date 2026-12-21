import { OpenAiCompatibleProvider } from './openai-compatible'

export const OPENAI_BASE_URL = 'https://api.openai.com/v1'

export class OpenAIProvider extends OpenAiCompatibleProvider {
  constructor(apiKey: string, fetchImpl?: (input: string | URL | Request, init?: RequestInit) => Promise<Response>) {
    super({ id: 'openai', label: 'OpenAI', baseUrl: OPENAI_BASE_URL, apiKey, fetchImpl })
  }
}
