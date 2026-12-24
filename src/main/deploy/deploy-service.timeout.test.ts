import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DeployService } from './deploy-service'

let base: string
let folder: string

beforeEach(async () => {
  base = await mkdtemp(join(tmpdir(), 'cometflow-deploy-timeout-'))
  folder = join(base, 'site')
  await mkdir(folder, { recursive: true })
  await writeFile(join(folder, 'index.html'), '<h1>Hello</h1>', 'utf8')
})

afterEach(async () => {
  await rm(base, { recursive: true, force: true })
})

describe('DeployService timeout', () => {
  it('does not hang when verify never responds', async () => {
    const fetchImpl = vi.fn((_url: unknown, init?: { signal?: AbortSignal }) => new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))
    }))
    const service = new DeployService({ tokenStore: null as never, fetchImpl: fetchImpl as unknown as typeof fetch, fetchTimeoutMs: 50 })
    await expect(service.verify('vercel', 'token')).rejects.toThrow(/timed out/i)
  })

  it('does not hang when deploy never responds', async () => {
    const fetchImpl = vi.fn((_url: unknown, init?: { signal?: AbortSignal }) => new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))
    }))
    const service = new DeployService({ tokenStore: null as never, fetchImpl: fetchImpl as unknown as typeof fetch, fetchTimeoutMs: 50 })
    await expect(service.deploy('vercel', 'token', folder, 'my-site', () => undefined)).rejects.toThrow(/timed out/i)
  })
})
