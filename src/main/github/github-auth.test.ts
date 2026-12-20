import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { JsonFile } from '../storage/json-file'
import { GitHubAuthService, type GitHubClientConfig } from './github-auth'
import { GitHubTokenStore, type SecretCipher } from './token-store'

class FakeCipher implements SecretCipher {
  isAvailable(): boolean {
    return true
  }

  encrypt(plainText: string): Buffer {
    return Buffer.from(`enc:${plainText}`, 'utf8')
  }

  decrypt(encrypted: Buffer): string {
    const text = encrypted.toString('utf8')
    if (!text.startsWith('enc:')) throw new Error('cannot decrypt')
    return text.slice(4)
  }
}

interface FetchCall {
  url: string
  method: string
  body: string | null
  authorization: string | null
}

type Route = (call: FetchCall) => Response | Promise<Response>

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' }
  })
}

const AVATAR_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

let base: string
let store: GitHubTokenStore
let calls: FetchCall[]
let routes: Record<string, Route>
let clientConfig: GitHubClientConfig
let currentTime: number
let auth: GitHubAuthService

function createAuth(): GitHubAuthService {
  const fetchImpl = (async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    const headers = new Headers(init?.headers)
    const call: FetchCall = {
      url,
      method: init?.method ?? 'GET',
      body: typeof init?.body === 'string' ? init.body : null,
      authorization: headers.get('authorization')
    }
    calls.push(call)

    if (url === 'https://avatars.githubusercontent.com/u/1') {
      return routes.avatar ? routes.avatar(call) : new Response(AVATAR_BYTES, { headers: { 'content-type': 'image/png' } })
    }
    const route = routes[url]
    if (!route) throw new Error(`Unexpected request: ${url}`)
    return route(call)
  }) as typeof fetch

  return new GitHubAuthService({
    tokenStore: store,
    getClientConfig: () => clientConfig,
    fetchImpl,
    now: () => currentTime
  })
}

const USER_RESPONSE = {
  login: 'octocat',
  name: 'The Octocat',
  avatar_url: 'https://avatars.githubusercontent.com/u/1',
  html_url: 'https://github.com/octocat'
}

beforeEach(async () => {
  base = await mkdtemp(join(tmpdir(), 'cometflow-github-'))
  store = new GitHubTokenStore(new JsonFile(join(base, 'github-auth.json')), new FakeCipher())
  calls = []
  routes = {
    'https://github.com/login/device/code': () =>
      jsonResponse({
        device_code: 'device-code-123',
        user_code: 'ABCD-1234',
        verification_uri: 'https://github.com/login/device',
        expires_in: 900,
        interval: 5
      }),
    'https://github.com/login/oauth/access_token': () =>
      jsonResponse({ error: 'authorization_pending', error_description: 'Waiting for approval' }),
    'https://api.github.com/user': (call) => {
      if (call.authorization !== 'Bearer gho_test_token') {
        return jsonResponse({ message: 'Bad credentials' }, 401)
      }
      return jsonResponse(USER_RESPONSE)
    }
  }
  clientConfig = { clientId: 'Ov23liTestClientId', source: 'settings' }
  currentTime = 1_000_000
  auth = createAuth()
})

afterEach(async () => {
  auth.dispose()
  await rm(base, { recursive: true, force: true })
})

describe('GitHubAuthService status and setup', () => {
  it('reports when no client ID is configured', async () => {
    clientConfig = { clientId: null, source: null }
    const status = await auth.status()
    expect(status).toEqual({
      configured: false,
      configSource: null,
      signedIn: false,
      user: null,
      encryptionAvailable: true,
      deviceFlowUrl: 'https://github.com/login/device'
    })
    await expect(auth.startDeviceFlow()).rejects.toThrow(/OAuth client ID/)
    expect(calls).toHaveLength(0)
  })

  it('reports the built-in default as the client ID source', async () => {
    clientConfig = { clientId: 'Ov23lidKdXlZn6oTCYlj', source: 'default' }
    const status = await auth.status()
    expect(status.configured).toBe(true)
    expect(status.configSource).toBe('default')
  })

  it('reports the environment as the client ID source when it comes from there', async () => {
    clientConfig = { clientId: 'Iv23liFromEnv', source: 'environment' }
    const status = await auth.status()
    expect(status.configured).toBe(true)
    expect(status.configSource).toBe('environment')
  })
})

describe('GitHubAuthService device flow', () => {
  it('starts the device flow with the right request and returns the user code', async () => {
    const flow = await auth.startDeviceFlow()
    expect(flow).toMatchObject({
      userCode: 'ABCD-1234',
      verificationUri: 'https://github.com/login/device',
      expiresInSeconds: 900,
      intervalSeconds: 5
    })
    expect(flow.flowId).toMatch(/^[0-9a-f]{32}$/)

    expect(calls).toHaveLength(1)
    expect(calls[0]?.url).toBe('https://github.com/login/device/code')
    expect(calls[0]?.method).toBe('POST')
    const body = new URLSearchParams(calls[0]?.body ?? '')
    expect(body.get('client_id')).toBe('Ov23liTestClientId')
    expect(body.get('scope')).toBe('repo read:user')
  })

  it('polls while pending, slows down on request, and completes with a stored token and profile', async () => {
    const flow = await auth.startDeviceFlow()

    const pending = await auth.pollDeviceFlow(flow.flowId)
    expect(pending).toEqual({ state: 'pending', message: null, intervalSeconds: null, user: null })
    const pollBody = new URLSearchParams(calls.at(-1)?.body ?? '')
    expect(pollBody.get('grant_type')).toBe('urn:ietf:params:oauth:grant-type:device_code')
    expect(pollBody.get('device_code')).toBe('device-code-123')

    routes['https://github.com/login/oauth/access_token'] = () =>
      jsonResponse({ error: 'slow_down', interval: 12 })
    const slow = await auth.pollDeviceFlow(flow.flowId)
    expect(slow).toEqual({ state: 'slow_down', message: null, intervalSeconds: 12, user: null })

    routes['https://github.com/login/oauth/access_token'] = () =>
      jsonResponse({ access_token: 'gho_test_token', token_type: 'bearer', scope: 'repo,read:user' })
    const done = await auth.pollDeviceFlow(flow.flowId)
    expect(done.state).toBe('complete')
    expect(done.message).toBe('Signed in as octocat.')
    expect(done.user).toEqual({
      login: 'octocat',
      name: 'The Octocat',
      avatarDataUrl: `data:image/png;base64,${Buffer.from(AVATAR_BYTES).toString('base64')}`,
      htmlUrl: 'https://github.com/octocat'
    })

    const userCall = calls.find((call) => call.url === 'https://api.github.com/user')
    expect(userCall?.authorization).toBe('Bearer gho_test_token')

    // The token is stored encrypted and returned to git through getToken.
    expect(await auth.getToken()).toBe('gho_test_token')
    const status = await auth.status()
    expect(status.signedIn).toBe(true)
    expect(status.user?.login).toBe('octocat')

    // The finished flow cannot be polled again.
    const again = await auth.pollDeviceFlow(flow.flowId)
    expect(again.state).toBe('error')
  })

  it('keeps polling with the same flow across pending, slow_down, and complete', async () => {
    const flow = await auth.startDeviceFlow()
    routes['https://github.com/login/oauth/access_token'] = () =>
      jsonResponse({ error: 'slow_down' })
    const slow = await auth.pollDeviceFlow(flow.flowId)
    expect(slow.intervalSeconds).toBe(10)
    routes['https://github.com/login/oauth/access_token'] = () =>
      jsonResponse({ access_token: 'gho_test_token' })
    const done = await auth.pollDeviceFlow(flow.flowId)
    expect(done.state).toBe('complete')
  })

  it('expires a code locally once the expiry time has passed', async () => {
    const flow = await auth.startDeviceFlow()
    currentTime += 901_000
    const expired = await auth.pollDeviceFlow(flow.flowId)
    expect(expired.state).toBe('expired')
    expect(expired.message).toMatch(/expired/)
    expect((await auth.pollDeviceFlow(flow.flowId)).state).toBe('error')
  })

  it('handles expired_token, access_denied, and disabled device flow from GitHub', async () => {
    let flow = await auth.startDeviceFlow()
    routes['https://github.com/login/oauth/access_token'] = () => jsonResponse({ error: 'expired_token' })
    expect((await auth.pollDeviceFlow(flow.flowId)).state).toBe('expired')

    flow = await auth.startDeviceFlow()
    routes['https://github.com/login/oauth/access_token'] = () => jsonResponse({ error: 'access_denied' })
    const denied = await auth.pollDeviceFlow(flow.flowId)
    expect(denied.state).toBe('denied')
    expect(denied.message).toMatch(/cancelled/)

    flow = await auth.startDeviceFlow()
    routes['https://github.com/login/oauth/access_token'] = () =>
      jsonResponse({ error: 'device_flow_disabled', error_description: 'Device flow is disabled' })
    const disabled = await auth.pollDeviceFlow(flow.flowId)
    expect(disabled.state).toBe('error')
    expect(disabled.message).toMatch(/Device Flow/)
  })

  it('explains a rejected client ID when starting the flow', async () => {
    routes['https://github.com/login/device/code'] = () =>
      jsonResponse({ error: 'unauthorized_client', error_description: 'Client not found' })
    await expect(auth.startDeviceFlow()).rejects.toThrow(/did not accept the OAuth client ID/)
  })

  it('does not save a token when the profile cannot be loaded', async () => {
    const flow = await auth.startDeviceFlow()
    routes['https://github.com/login/oauth/access_token'] = () =>
      jsonResponse({ access_token: 'gho_test_token' })
    routes['https://api.github.com/user'] = () => jsonResponse({ message: 'Server error' }, 500)

    const result = await auth.pollDeviceFlow(flow.flowId)
    expect(result.state).toBe('error')
    expect(result.message).toMatch(/profile could not be loaded/)
    expect(await auth.getToken()).toBeNull()
    expect(await store.load()).toBeNull()
  })

  it('cancels a pending flow and keeps the avatar optional', async () => {
    const flow = await auth.startDeviceFlow()
    auth.cancelDeviceFlow(flow.flowId)
    expect((await auth.pollDeviceFlow(flow.flowId)).state).toBe('error')

    const second = await auth.startDeviceFlow()
    routes['https://github.com/login/oauth/access_token'] = () =>
      jsonResponse({ access_token: 'gho_test_token' })
    routes.avatar = () => new Response('not an image', { headers: { 'content-type': 'text/plain' } })
    const done = await auth.pollDeviceFlow(second.flowId)
    expect(done.state).toBe('complete')
    expect(done.user?.avatarDataUrl).toBeNull()
  })

  it('reports a network failure when GitHub cannot be reached', async () => {
    const fetchImpl = (async () => {
      throw new Error('fetch failed')
    }) as typeof fetch
    const offline = new GitHubAuthService({
      tokenStore: store,
      getClientConfig: () => clientConfig,
      fetchImpl,
      now: () => currentTime
    })
    await expect(offline.startDeviceFlow()).rejects.toThrow(/Could not reach GitHub/)
    offline.dispose()
  })
})

describe('GitHubAuthService sign out', () => {
  it('removes the stored token and profile', async () => {
    const flow = await auth.startDeviceFlow()
    routes['https://github.com/login/oauth/access_token'] = () =>
      jsonResponse({ access_token: 'gho_test_token' })
    expect((await auth.pollDeviceFlow(flow.flowId)).state).toBe('complete')

    const status = await auth.signOut()
    expect(status.signedIn).toBe(false)
    expect(status.user).toBeNull()
    expect(await auth.getToken()).toBeNull()
  })
})
