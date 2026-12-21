import type { ApiKeyProvider, ApiKeyStatus, ApiKeyView } from '@shared/contracts'
import type { JsonFile } from '../storage/json-file'
import type { SecretCipher } from '../github/token-store'

export const API_KEY_PROVIDERS: readonly ApiKeyProvider[] = [
  'gemini',
  'openai',
  'anthropic',
  'openrouter'
]

const STORE_VERSION = 1
const MAX_KEY_LENGTH = 4096

type VerificationState = 'unverified' | 'valid' | 'invalid'

interface StoredKeys {
  version: number
  keys: Record<ApiKeyProvider, string | null>
  verified: Record<ApiKeyProvider, VerificationState>
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function emptyKeys(): Record<ApiKeyProvider, string | null> {
  return { gemini: null, openai: null, anthropic: null, openrouter: null }
}

function emptyVerified(): Record<ApiKeyProvider, VerificationState> {
  return { gemini: 'unverified', openai: 'unverified', anthropic: 'unverified', openrouter: 'unverified' }
}

function sanitizeStored(raw: unknown): StoredKeys | null {
  if (!isRecord(raw) || raw.version !== STORE_VERSION) return null
  const keysRaw = isRecord(raw.keys) ? raw.keys : {}
  const verifiedRaw = isRecord(raw.verified) ? raw.verified : {}

  const keys = emptyKeys()
  const verified = emptyVerified()

  for (const provider of API_KEY_PROVIDERS) {
    const value = keysRaw[provider]
    keys[provider] = typeof value === 'string' && value.length > 0 ? value : null

    const state = verifiedRaw[provider]
    verified[provider] =
      state === 'valid' || state === 'invalid' || state === 'unverified' ? state : 'unverified'
  }

  return { version: STORE_VERSION, keys, verified }
}

function maskKey(key: string): string {
  if (key.length <= 4) return '••••'
  return `••••${key.slice(-4)}`
}

export class ApiKeyStore {
  constructor(
    private readonly file: JsonFile,
    private readonly cipher: SecretCipher
  ) {}

  isEncryptionAvailable(): boolean {
    try {
      return this.cipher.isAvailable()
    } catch {
      return false
    }
  }

  async loadKey(provider: ApiKeyProvider): Promise<string | null> {
    if (!this.isEncryptionAvailable()) return null
    const stored = await this.readStored()
    const encrypted = stored?.keys[provider]
    if (!encrypted) return null
    try {
      const key = this.cipher.decrypt(Buffer.from(encrypted, 'base64'))
      if (key.length === 0 || key.length > MAX_KEY_LENGTH) return null
      return key
    } catch {
      return null
    }
  }

  async saveKey(provider: ApiKeyProvider, key: string): Promise<void> {
    const trimmed = key.trim()
    if (trimmed.length === 0 || trimmed.length > MAX_KEY_LENGTH) {
      throw new Error('The API key is not valid.')
    }
    if (!this.isEncryptionAvailable()) {
      throw new Error('This computer does not offer secure storage, so API keys cannot be saved.')
    }

    const stored = (await this.readStored()) ?? { version: STORE_VERSION, keys: emptyKeys(), verified: emptyVerified() }
    const encrypted = this.cipher.encrypt(trimmed).toString('base64')
    stored.keys[provider] = encrypted
    stored.verified[provider] = 'unverified'
    await this.file.write(stored)
  }

  async removeKey(provider: ApiKeyProvider): Promise<void> {
    const stored = (await this.readStored()) ?? { version: STORE_VERSION, keys: emptyKeys(), verified: emptyVerified() }
    stored.keys[provider] = null
    stored.verified[provider] = 'unverified'
    await this.file.write(stored)
  }

  async markVerified(provider: ApiKeyProvider, valid: boolean): Promise<void> {
    const stored = (await this.readStored()) ?? { version: STORE_VERSION, keys: emptyKeys(), verified: emptyVerified() }
    stored.verified[provider] = valid ? 'valid' : 'invalid'
    await this.file.write(stored)
  }

  async status(provider: ApiKeyProvider): Promise<ApiKeyView> {
    const key = await this.loadKey(provider)
    if (!key) {
      return { provider, status: 'not_set', masked: null, verified: false }
    }

    const stored = await this.readStored()
    const state = stored?.verified[provider] ?? 'unverified'
    const status: ApiKeyStatus =
      state === 'valid' ? 'valid' : state === 'invalid' ? 'invalid' : 'saved'

    return {
      provider,
      status,
      masked: maskKey(key),
      verified: state !== 'unverified'
    }
  }

  async statuses(): Promise<ApiKeyView[]> {
    const result: ApiKeyView[] = []
    for (const provider of API_KEY_PROVIDERS) {
      result.push(await this.status(provider))
    }
    return result
  }

  private async readStored(): Promise<StoredKeys | null> {
    const raw = await this.file.read()
    return sanitizeStored(raw)
  }
}

export function maskApiKey(key: string): string {
  return maskKey(key)
}
