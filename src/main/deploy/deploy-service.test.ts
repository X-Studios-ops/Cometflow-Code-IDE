import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DeployService } from './deploy-service'

function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    text: async () => JSON.stringify(body)
  } as Response
}

let base: string
let folder: string
let fetchMock: ReturnType<typeof vi.fn>

beforeEach(async () => {
  base = await mkdtemp(join(tmpdir(), 'cometflow-deploy-service-'))
  folder = join(base, 'site')
  await mkdir(folder, { recursive: true })
  await writeFile(join(folder, 'index.html'), '<h1>Hello</h1>', 'utf8')
  fetchMock = vi.fn()
})

afterEach(async () => {
  await rm(base, { recursive: true, force: true })
})

describe('DeployService Vercel', () => {
  it('deploys successfully', async () => {
    const service = new DeployService({ tokenStore: null as never, fetchImpl: fetchMock as unknown as typeof fetch as unknown as typeof fetch })
    fetchMock
      .mockResolvedValueOnce(jsonResponse({}, 404))
      .mockResolvedValueOnce(jsonResponse({ id: 'project' }, 200))
      .mockResolvedValueOnce(jsonResponse({ id: 'dep1', url: 'my-site.vercel.app', readyState: 'QUEUED' }, 200))
      .mockResolvedValueOnce(jsonResponse({ readyState: 'READY', url: 'my-site.vercel.app' }, 200))

    const events: unknown[] = []
    const result = await service.deploy('vercel', 'token', folder, 'my-site', (event) => events.push(event))

    expect(result.ok).toBe(true)
    expect(result.url).toBe('https://my-site.vercel.app')
    expect(result.state).toBe('ready')
  })

  it('reports auth failure', async () => {
    const service = new DeployService({ tokenStore: null as never, fetchImpl: fetchMock as unknown as typeof fetch as unknown as typeof fetch })
    fetchMock.mockResolvedValueOnce(jsonResponse({ error: { message: 'Invalid token' } }, 401))

    await expect(service.deploy('vercel', 'bad', folder, 'my-site', () => undefined)).rejects.toThrow(/Invalid token/)
  })

  it('reports a failed deployment', async () => {
    const service = new DeployService({ tokenStore: null as never, fetchImpl: fetchMock as unknown as typeof fetch as unknown as typeof fetch })
    fetchMock
      .mockResolvedValueOnce(jsonResponse({}, 404))
      .mockResolvedValueOnce(jsonResponse({ id: 'project' }, 200))
      .mockResolvedValueOnce(jsonResponse({ id: 'dep1', url: 'my-site.vercel.app', readyState: 'QUEUED' }, 200))
      .mockResolvedValueOnce(jsonResponse({ readyState: 'ERROR', url: 'my-site.vercel.app' }, 200))

    await expect(service.deploy('vercel', 'token', folder, 'my-site', () => undefined)).rejects.toThrow(/did not finish/)
  })

  it('verifies a token', async () => {
    const service = new DeployService({ tokenStore: null as never, fetchImpl: fetchMock as unknown as typeof fetch as unknown as typeof fetch })
    fetchMock.mockResolvedValueOnce(jsonResponse({ user: { name: 'Pratyush' } }, 200))
    const result = await service.verify('vercel', 'token')
    expect(result.valid).toBe(true)
    expect(result.message).toContain('Pratyush')
  })
})

describe('DeployService Cloudflare', () => {
  it('deploys successfully', async () => {
    const service = new DeployService({ tokenStore: null as never, fetchImpl: fetchMock as unknown as typeof fetch as unknown as typeof fetch })
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ result: [{ id: 'acct-1' }] }, 200))
      .mockResolvedValueOnce(jsonResponse({}, 404))
      .mockResolvedValueOnce(jsonResponse({ result: { id: 'project' } }, 200))
      .mockResolvedValueOnce(jsonResponse({ result: { jwt: 'jwt-token' } }, 200))
      .mockResolvedValueOnce(jsonResponse({ result: [] }, 200))
      .mockResolvedValueOnce(jsonResponse({ success: true }, 200))
      .mockResolvedValueOnce(jsonResponse({ result: { id: 'dep-cf', url: 'abc.my-site.pages.dev' } }, 200))
      .mockResolvedValueOnce(jsonResponse({ result: { url: 'abc.my-site.pages.dev', latest_stage: { status: 'success' } } }, 200))

    const result = await service.deploy('cloudflare', 'token', folder, 'my-site', () => undefined)
    expect(result.ok).toBe(true)
    expect(result.url).toBe('https://abc.my-site.pages.dev')
    expect(result.state).toBe('ready')
  })

  it('reports auth failure', async () => {
    const service = new DeployService({ tokenStore: null as never, fetchImpl: fetchMock as unknown as typeof fetch as unknown as typeof fetch })
    fetchMock.mockResolvedValueOnce(jsonResponse({ errors: [{ message: 'Invalid token' }] }, 401))

    await expect(service.deploy('cloudflare', 'bad', folder, 'my-site', () => undefined)).rejects.toThrow(/Invalid token/)
  })

  it('reports a failed deployment', async () => {
    const service = new DeployService({ tokenStore: null as never, fetchImpl: fetchMock as unknown as typeof fetch as unknown as typeof fetch })
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ result: [{ id: 'acct-1' }] }, 200))
      .mockResolvedValueOnce(jsonResponse({}, 404))
      .mockResolvedValueOnce(jsonResponse({ result: { id: 'project' } }, 200))
      .mockResolvedValueOnce(jsonResponse({ result: { jwt: 'jwt-token' } }, 200))
      .mockResolvedValueOnce(jsonResponse({ result: [] }, 200))
      .mockResolvedValueOnce(jsonResponse({ success: true }, 200))
      .mockResolvedValueOnce(jsonResponse({ result: { id: 'dep-cf', url: 'abc.my-site.pages.dev' } }, 200))
      .mockResolvedValueOnce(jsonResponse({ result: { url: 'abc.my-site.pages.dev', latest_stage: { status: 'failure' } } }, 200))

    await expect(service.deploy('cloudflare', 'token', folder, 'my-site', () => undefined)).rejects.toThrow(/did not finish/)
  })

  it('verifies a token', async () => {
    const service = new DeployService({ tokenStore: null as never, fetchImpl: fetchMock as unknown as typeof fetch as unknown as typeof fetch })
    fetchMock.mockResolvedValueOnce(jsonResponse({ result: { email: 'user@example.com' } }, 200))
    const result = await service.verify('cloudflare', 'token')
    expect(result.valid).toBe(true)
    expect(result.message).toContain('user@example.com')
  })
})