import { randomBytes } from 'node:crypto'
import type {
  DeviceFlowPoll,
  DeviceFlowStart,
  GitHubAuthStatus,
  GitHubUser
} from '@shared/contracts'
import { GITHUB_DEVELOPER_SETTINGS_URL, GITHUB_DEVICE_LOGIN_URL } from '@shared/git'
import type { GitHubTokenStore } from './token-store'

export const GITHUB_DEVICE_CODE_URL = 'https://github.com/login/device/code'
export const GITHUB_ACCESS_TOKEN_URL = 'https://github.com/login/oauth/access_token'
export const GITHUB_USER_API_URL = 'https://api.github.com/user'
/** `repo` lets git push and pull private repositories; `read:user` reads the profile. */
export const GITHUB_DEVICE_SCOPE = 'repo read:user'

const REQUEST_TIMEOUT_MS = 15_000
const MAX_AVATAR_BYTES = 1_000_000
const USER_AGENT = 'Cometflow-IDE'

export interface GitHubClientConfig {
  clientId: string | null
  source: 'settings' | 'environment' | null
}

export interface GitHubAuthOptions {
  tokenStore: GitHubTokenStore
  getClientConfig: () => Promise<GitHubClientConfig> | GitHubClientConfig
  /** Test seam for the network calls. */
  fetchImpl?: typeof fetch
  now?: () => number
}

interface PendingFlow {
  deviceCode: string
  clientId: string
  expiresAt: number
  intervalSeconds: number
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function toPositiveInt(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.trunc(value) : fallback
}

function requireString(value: unknown, label: string): string {
  if (typeof value !== 'string' || value.length === 0) {
    throw new Error(`GitHub sent an answer without a ${label}. Try again.`)
  }
  return value
}

/**
 * GitHub sign-in with the OAuth device flow. The user never types a token into
 * the app: GitHub shows them a short code, they approve it in their browser,
 * and the app polls for the access token and stores it encrypted.
 */
export class GitHubAuthService {
  private readonly flows = new Map<string, PendingFlow>()
  private readonly fetchImpl: typeof fetch
  private readonly now: () => number

  constructor(private readonly options: GitHubAuthOptions) {
    this.fetchImpl = options.fetchImpl ?? fetch
    this.now = options.now ?? Date.now
  }

  async status(): Promise<GitHubAuthStatus> {
    const config = await this.options.getClientConfig()
    const stored = await this.options.tokenStore.load()
    return {
      configured: config.clientId !== null,
      configSource: config.clientId !== null ? config.source : null,
      signedIn: stored !== null,
      user: stored?.user ?? null,
      encryptionAvailable: this.options.tokenStore.isEncryptionAvailable(),
      deviceFlowUrl: GITHUB_DEVICE_LOGIN_URL,
      developerSettingsUrl: GITHUB_DEVELOPER_SETTINGS_URL
    }
  }

  /** The saved token for git over HTTPS, or null when signed out. */
  async getToken(): Promise<string | null> {
    const stored = await this.options.tokenStore.load()
    return stored?.token ?? null
  }

  async startDeviceFlow(): Promise<DeviceFlowStart> {
    const config = await this.options.getClientConfig()
    if (!config.clientId) {
      throw new Error(
        'GitHub sign-in is not set up yet. Add a GitHub OAuth client ID in the panel, or set COMETFLOW_GITHUB_CLIENT_ID.'
      )
    }

    const payload = await this.postForm(
      GITHUB_DEVICE_CODE_URL,
      new URLSearchParams({ client_id: config.clientId, scope: GITHUB_DEVICE_SCOPE })
    )
    if (typeof payload.error === 'string') {
      throw new Error(this.describeFlowError(payload.error, payload.error_description))
    }

    const deviceCode = requireString(payload.device_code, 'device code')
    const userCode = requireString(payload.user_code, 'user code')
    const verificationUri = requireString(payload.verification_uri, 'verification link')
    const expiresInSeconds = toPositiveInt(payload.expires_in, 900)
    const intervalSeconds = toPositiveInt(payload.interval, 5)

    const flowId = randomBytes(16).toString('hex')
    this.flows.set(flowId, {
      deviceCode,
      clientId: config.clientId,
      expiresAt: this.now() + expiresInSeconds * 1000,
      intervalSeconds
    })

    return { flowId, userCode, verificationUri, expiresInSeconds, intervalSeconds }
  }

  async pollDeviceFlow(flowId: string): Promise<DeviceFlowPoll> {
    const flow = this.flows.get(flowId)
    if (!flow) {
      return this.pollMessage('error', 'This sign-in attempt has ended. Start again to get a new code.')
    }
    if (this.now() > flow.expiresAt) {
      this.flows.delete(flowId)
      return this.pollMessage('expired', 'The code expired. Start the sign-in again to get a new code.')
    }

    let payload: Record<string, unknown>
    try {
      payload = await this.postForm(
        GITHUB_ACCESS_TOKEN_URL,
        new URLSearchParams({
          client_id: flow.clientId,
          device_code: flow.deviceCode,
          grant_type: 'urn:ietf:params:oauth:grant-type:device_code'
        })
      )
    } catch (error) {
      return this.pollMessage(
        'error',
        error instanceof Error ? error.message : 'GitHub did not answer. Try again.'
      )
    }

    const errorCode = typeof payload.error === 'string' ? payload.error : null
    if (errorCode !== null) {
      switch (errorCode) {
        case 'authorization_pending':
          return { state: 'pending', message: null, intervalSeconds: null, user: null }
        case 'slow_down': {
          const next = toPositiveInt(payload.interval, flow.intervalSeconds + 5)
          flow.intervalSeconds = next
          return { state: 'slow_down', message: null, intervalSeconds: next, user: null }
        }
        case 'expired_token':
          this.flows.delete(flowId)
          return this.pollMessage('expired', 'The code expired. Start the sign-in again to get a new code.')
        case 'access_denied':
          this.flows.delete(flowId)
          return this.pollMessage('denied', 'Sign-in was cancelled on GitHub.')
        default:
          this.flows.delete(flowId)
          return this.pollMessage('error', this.describeFlowError(errorCode, payload.error_description))
      }
    }

    const token = typeof payload.access_token === 'string' ? payload.access_token : ''
    this.flows.delete(flowId)
    if (token.length === 0) {
      return this.pollMessage('error', 'GitHub did not return a sign-in token. Try again.')
    }

    try {
      const user = await this.fetchUser(token)
      await this.options.tokenStore.save(token, user)
      return { state: 'complete', message: `Signed in as ${user.login}.`, intervalSeconds: null, user }
    } catch (error) {
      return this.pollMessage(
        'error',
        error instanceof Error ? error.message : 'GitHub sign-in could not be saved. Try again.'
      )
    }
  }

  cancelDeviceFlow(flowId: string): void {
    this.flows.delete(flowId)
  }

  dispose(): void {
    this.flows.clear()
  }

  async signOut(): Promise<GitHubAuthStatus> {
    await this.options.tokenStore.clear()
    return this.status()
  }

  private pollMessage(state: DeviceFlowPoll['state'], message: string): DeviceFlowPoll {
    return { state, message, intervalSeconds: null, user: null }
  }

  private describeFlowError(code: string, description: unknown): string {
    switch (code) {
      case 'device_flow_disabled':
        return 'Device flow is not enabled for this GitHub OAuth app. Turn on Device Flow in the app settings on GitHub, then try again.'
      case 'unauthorized_client':
      case 'incorrect_client_credentials':
        return 'GitHub did not accept the OAuth client ID. Check the client ID in the panel or in COMETFLOW_GITHUB_CLIENT_ID.'
      case 'unsupported_grant_type':
        return 'GitHub did not accept the sign-in request. Try again.'
      case 'access_denied':
        return 'Sign-in was cancelled on GitHub.'
      case 'expired_token':
        return 'The code expired. Start the sign-in again to get a new code.'
      case 'slow_down':
        return 'GitHub asked the app to slow down. Try again in a moment.'
      default:
        break
    }
    if (typeof description === 'string' && description.trim().length > 0) {
      return `GitHub sign-in failed: ${description.trim()}.`
    }
    return 'GitHub sign-in failed. Try again.'
  }

  private async postForm(url: string, body: URLSearchParams): Promise<Record<string, unknown>> {
    let response: Response
    try {
      response = await this.fetchImpl(url, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/x-www-form-urlencoded',
          'User-Agent': USER_AGENT
        },
        body: body.toString(),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
      })
    } catch {
      throw new Error('Could not reach GitHub. Check your internet connection and try again.')
    }
    if (!response.ok) throw new Error(`GitHub answered with error ${response.status}. Try again.`)

    let data: unknown
    try {
      data = await response.json()
    } catch {
      throw new Error('GitHub sent an answer that could not be read.')
    }
    return isRecord(data) ? data : {}
  }

  private async fetchUser(token: string): Promise<GitHubUser> {
    let response: Response
    try {
      response = await this.fetchImpl(GITHUB_USER_API_URL, {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/vnd.github+json',
          'User-Agent': USER_AGENT,
          'X-GitHub-Api-Version': '2022-11-28'
        },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
      })
    } catch {
      throw new Error(
        'Signed in to GitHub, but your profile could not be loaded. Check your internet connection and try again.'
      )
    }
    if (!response.ok) {
      throw new Error(`Signed in to GitHub, but your profile could not be loaded (error ${response.status}). Try again.`)
    }

    let data: unknown
    try {
      data = await response.json()
    } catch {
      throw new Error('Signed in to GitHub, but your profile could not be read. Try again.')
    }
    if (!isRecord(data) || typeof data.login !== 'string' || data.login.length === 0) {
      throw new Error('Signed in to GitHub, but your profile did not include a user name.')
    }

    const login = data.login
    const name = typeof data.name === 'string' && data.name.trim().length > 0 ? data.name.trim() : null
    const htmlUrl =
      typeof data.html_url === 'string' && data.html_url.startsWith('https://github.com/')
        ? data.html_url
        : `https://github.com/${login}`
    const avatarDataUrl = await this.fetchAvatar(data.avatar_url)

    return { login, name, avatarDataUrl, htmlUrl }
  }

  /** Downloads the avatar in the main process so the renderer can show it as a data URL. */
  private async fetchAvatar(rawUrl: unknown): Promise<string | null> {
    if (typeof rawUrl !== 'string' || !rawUrl.startsWith('https://')) return null
    try {
      const response = await this.fetchImpl(rawUrl, {
        headers: { 'User-Agent': USER_AGENT },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
      })
      if (!response.ok) return null
      const type = (response.headers.get('content-type') ?? '').split(';')[0]?.trim().toLowerCase() ?? ''
      if (!type.startsWith('image/')) return null
      const buffer = Buffer.from(await response.arrayBuffer())
      if (buffer.byteLength === 0 || buffer.byteLength > MAX_AVATAR_BYTES) return null
      return `data:${type};base64,${buffer.toString('base64')}`
    } catch {
      return null
    }
  }
}
