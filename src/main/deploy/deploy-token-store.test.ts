import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { SecretCipher } from '../github/token-store'
import { JsonFile } from '../storage/json-file'
import { DeployTokenStore, DEPLOY_PROVIDERS } from './deploy-token-store'

class FakeCipher implements SecretCipher {
  available = true
  encryptCalls = 0
  isAvailable(): boolean {
    return this.available
  }
  encrypt(plainText: string): Buffer {
    this.encryptCalls += 1
    return Buffer.from(`enc:${plainText}`, 'utf8')
  }
  decrypt(encrypted: Buffer): string {
    const text = encrypted.toString('utf8')
    if (!text.startsWith('enc:')) throw new Error('cannot decrypt')
    return text.slice(4)
  }
}

let base: string
let file: JsonFile
let cipher: FakeCipher
let store: DeployTokenStore

beforeEach(async () => {
  base = await mkdtemp(join(tmpdir(), 'cometflow-deploy-'))
  file = new JsonFile(join(base, 'deploy-tokens.json'))
  cipher = new FakeCipher()
  store = new DeployTokenStore(file, cipher)
})

afterEach(async () => {
  await rm(base, { recursive: true, force: true })
})

describe('DeployTokenStore', () => {
  it('saves a token encrypted and reports Saved status', async () => {
    await store.saveToken('vercel', 'vercel-secret-token')
    const raw = await readFile(join(base, 'deploy-tokens.json'), 'utf8')
    expect(raw).not.toContain('vercel-secret-token')
    expect(cipher.encryptCalls).toBe(1)

    const status = await store.status('vercel')
    expect(status.status).toBe('saved')
    expect(status.masked).toBe('••••oken')
    expect(status.verified).toBe(false)
    expect(await store.loadToken('vercel')).toBe('vercel-secret-token')
  })

  it('returns Not set when no token is saved', async () => {
    expect((await store.status('cloudflare')).status).toBe('not_set')
    expect(await store.loadToken('cloudflare')).toBeNull()
  })

  it('removes a token', async () => {
    await store.saveToken('cloudflare', 'cf-token-1234')
    await store.removeToken('cloudflare')
    expect(await store.loadToken('cloudflare')).toBeNull()
    expect((await store.status('cloudflare')).status).toBe('not_set')
  })

  it('marks a token valid or invalid only after verification', async () => {
    await store.saveToken('vercel', 'token-1234')
    await store.markVerified('vercel', true)
    expect((await store.status('vercel')).status).toBe('valid')

    await store.saveToken('vercel', 'token-5678')
    expect((await store.status('vercel')).status).toBe('saved')

    await store.markVerified('vercel', false)
    expect((await store.status('vercel')).status).toBe('invalid')
  })

  it('refuses to save when secure storage is unavailable', async () => {
    cipher.available = false
    await expect(store.saveToken('vercel', 'secret')).rejects.toThrow(/secure storage/)
    expect(await store.loadToken('vercel')).toBeNull()
  })

  it('returns null for a damaged file', async () => {
    await writeFile(join(base, 'deploy-tokens.json'), '{ not json', 'utf8')
    expect(await store.loadToken('vercel')).toBeNull()
  })

  it('lists every provider', async () => {
    const statuses = await store.statuses()
    expect(statuses.map((item) => item.provider)).toEqual([...DEPLOY_PROVIDERS])
  })
})