import type { GitHubUser } from '@shared/contracts'
import type { JsonFile } from '../storage/json-file'

/** Encrypts and decrypts the GitHub token with the operating system's secure storage. */
export interface SecretCipher {
  isAvailable: () => boolean
  encrypt: (plainText: string) => Buffer
  decrypt: (encrypted: Buffer) => string
}

export interface StoredAuth {
  token: string
  user: GitHubUser
}

const STORE_VERSION = 1
const MAX_TOKEN_LENGTH = 512
const MAX_AVATAR_DATA_URL_LENGTH = 1_500_000

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Checks a stored or API user profile and fills in safe defaults. */
export function sanitizeGitHubUser(raw: unknown): GitHubUser | null {
  if (!isRecord(raw)) return null

  const login = typeof raw.login === 'string' ? raw.login.trim().slice(0, 100) : ''
  if (login.length === 0) return null

  const name =
    typeof raw.name === 'string' && raw.name.trim().length > 0 ? raw.name.trim().slice(0, 200) : null

  const htmlUrl =
    typeof raw.htmlUrl === 'string' && /^https:\/\/github\.com\/[A-Za-z0-9._-]+$/.test(raw.htmlUrl)
      ? raw.htmlUrl
      : `https://github.com/${login}`

  const avatarDataUrl =
    typeof raw.avatarDataUrl === 'string' &&
    /^data:image\/[a-z0-9.+-]+;base64,/.test(raw.avatarDataUrl) &&
    raw.avatarDataUrl.length <= MAX_AVATAR_DATA_URL_LENGTH
      ? raw.avatarDataUrl
      : null

  return { login, name, avatarDataUrl, htmlUrl }
}

/**
 * Stores the GitHub token and profile in github-auth.json. The token is only
 * written in encrypted form; if the system has no secure storage, nothing is
 * saved and the caller gets a clear error.
 */
export class GitHubTokenStore {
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

  async save(token: string, user: GitHubUser): Promise<void> {
    if (token.length === 0 || token.length > MAX_TOKEN_LENGTH) {
      throw new Error('GitHub returned an invalid sign-in token.')
    }
    if (!this.isEncryptionAvailable()) {
      throw new Error(
        'This computer does not offer secure storage, so the GitHub sign-in cannot be saved.'
      )
    }
    const safeUser = sanitizeGitHubUser(user)
    if (!safeUser) throw new Error('GitHub returned an invalid user profile.')

    const encrypted = this.cipher.encrypt(token).toString('base64')
    await this.file.write({ version: STORE_VERSION, token: encrypted, user: safeUser })
  }

  /** Returns the saved sign-in, or null when it is missing, damaged, or cannot be decrypted. */
  async load(): Promise<StoredAuth | null> {
    if (!this.isEncryptionAvailable()) return null

    const raw = await this.file.read()
    if (!isRecord(raw) || raw.version !== STORE_VERSION) return null
    if (typeof raw.token !== 'string' || raw.token.length === 0) return null

    const user = sanitizeGitHubUser(raw.user)
    if (!user) return null

    try {
      const token = this.cipher.decrypt(Buffer.from(raw.token, 'base64'))
      if (token.length === 0 || token.length > MAX_TOKEN_LENGTH) return null
      return { token, user }
    } catch {
      return null
    }
  }

  async clear(): Promise<void> {
    await this.file.write({ version: STORE_VERSION, token: null, user: null })
  }
}
