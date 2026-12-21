import type { DeployProvider, DeployTokenStatus, DeployTokenView } from '@shared/contracts'
import type { JsonFile } from '../storage/json-file'
import type { SecretCipher } from '../github/token-store'

export const DEPLOY_PROVIDERS: readonly DeployProvider[] = ['vercel', 'cloudflare']

const STORE_VERSION = 1
const MAX_TOKEN_LENGTH = 4096

type VerificationState = 'unverified' | 'valid' | 'invalid'

interface StoredTokens {
  version: number
  tokens: Record<DeployProvider, string | null>
  verified: Record<DeployProvider, VerificationState>
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function emptyTokens(): Record<DeployProvider, string | null> {
  return { vercel: null, cloudflare: null }
}

function emptyVerified(): Record<DeployProvider, VerificationState> {
  return { vercel: 'unverified', cloudflare: 'unverified' }
}

function sanitizeStored(raw: unknown): StoredTokens | null {
  if (!isRecord(raw) || raw.version !== STORE_VERSION) return null
  const tokensRaw = isRecord(raw.tokens) ? raw.tokens : {}
  const verifiedRaw = isRecord(raw.verified) ? raw.verified : {}

  const tokens = emptyTokens()
  const verified = emptyVerified()

  for (const provider of DEPLOY_PROVIDERS) {
    const value = tokensRaw[provider]
    tokens[provider] = typeof value === 'string' && value.length > 0 ? value : null

    const state = verifiedRaw[provider]
    verified[provider] =
      state === 'valid' || state === 'invalid' || state === 'unverified' ? state : 'unverified'
  }

  return { version: STORE_VERSION, tokens, verified }
}

function maskToken(token: string): string {
  if (token.length <= 4) return '••••'
  return `••••${token.slice(-4)}`
}

export class DeployTokenStore {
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

  async loadToken(provider: DeployProvider): Promise<string | null> {
    if (!this.isEncryptionAvailable()) return null
    const stored = await this.readStored()
    const encrypted = stored?.tokens[provider]
    if (!encrypted) return null
    try {
      const token = this.cipher.decrypt(Buffer.from(encrypted, 'base64'))
      if (token.length === 0 || token.length > MAX_TOKEN_LENGTH) return null
      return token
    } catch {
      return null
    }
  }

  async saveToken(provider: DeployProvider, token: string): Promise<void> {
    const trimmed = token.trim()
    if (trimmed.length === 0 || trimmed.length > MAX_TOKEN_LENGTH) {
      throw new Error('The deploy token is not valid.')
    }
    if (!this.isEncryptionAvailable()) {
      throw new Error('This computer does not offer secure storage, so deploy tokens cannot be saved.')
    }

    const stored = (await this.readStored()) ?? {
      version: STORE_VERSION,
      tokens: emptyTokens(),
      verified: emptyVerified()
    }
    const encrypted = this.cipher.encrypt(trimmed).toString('base64')
    stored.tokens[provider] = encrypted
    stored.verified[provider] = 'unverified'
    await this.file.write(stored)
  }

  async removeToken(provider: DeployProvider): Promise<void> {
    const stored = (await this.readStored()) ?? {
      version: STORE_VERSION,
      tokens: emptyTokens(),
      verified: emptyVerified()
    }
    stored.tokens[provider] = null
    stored.verified[provider] = 'unverified'
    await this.file.write(stored)
  }

  async markVerified(provider: DeployProvider, valid: boolean): Promise<void> {
    const stored = (await this.readStored()) ?? {
      version: STORE_VERSION,
      tokens: emptyTokens(),
      verified: emptyVerified()
    }
    stored.verified[provider] = valid ? 'valid' : 'invalid'
    await this.file.write(stored)
  }

  async status(provider: DeployProvider): Promise<DeployTokenView> {
    const token = await this.loadToken(provider)
    if (!token) {
      return { provider, status: 'not_set', masked: null, verified: false }
    }

    const stored = await this.readStored()
    const state = stored?.verified[provider] ?? 'unverified'
    const status: DeployTokenStatus =
      state === 'valid' ? 'valid' : state === 'invalid' ? 'invalid' : 'saved'

    return {
      provider,
      status,
      masked: maskToken(token),
      verified: state !== 'unverified'
    }
  }

  async statuses(): Promise<DeployTokenView[]> {
    const result: DeployTokenView[] = []
    for (const provider of DEPLOY_PROVIDERS) {
      result.push(await this.status(provider))
    }
    return result
  }

  private async readStored(): Promise<StoredTokens | null> {
    const raw = await this.file.read()
    return sanitizeStored(raw)
  }
}

export function maskDeployToken(token: string): string {
  return maskToken(token)
}