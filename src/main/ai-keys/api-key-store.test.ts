import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { SecretCipher } from '../github/token-store'
import { JsonFile } from '../storage/json-file'
import { ApiKeyStore, API_KEY_PROVIDERS } from './api-key-store'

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
let store: ApiKeyStore

beforeEach(async () => {
  base = await mkdtemp(join(tmpdir(), 'cometflow-keys-'))
  file = new JsonFile(join(base, 'api-keys.json'))
  cipher = new FakeCipher()
  store = new ApiKeyStore(file, cipher)
})

afterEach(async () => {
  await rm(base, { recursive: true, force: true })
})

describe('ApiKeyStore', () => {
  it('saves a key encrypted and reports Saved status', async () => {
    await store.saveKey('openai', 'sk-secret-value')
    const raw = await readFile(join(base, 'api-keys.json'), 'utf8')
    expect(raw).not.toContain('sk-secret-value')
    expect(cipher.encryptCalls).toBe(1)

    const status = await store.status('openai')
    expect(status.status).toBe('saved')
    expect(status.masked).toBe('••••alue')
    expect(status.verified).toBe(false)
    expect(await store.loadKey('openai')).toBe('sk-secret-value')
  })

  it('returns Not set when no key is saved', async () => {
    expect((await store.status('gemini')).status).toBe('not_set')
    expect(await store.loadKey('gemini')).toBeNull()
  })

  it('removes a key', async () => {
    await store.saveKey('gemini', 'abc')
    await store.removeKey('gemini')
    expect(await store.loadKey('gemini')).toBeNull()
    expect((await store.status('gemini')).status).toBe('not_set')
  })

  it('marks a key valid or invalid only after verification', async () => {
    await store.saveKey('anthropic', 'key-1234')
    await store.markVerified('anthropic', true)
    expect((await store.status('anthropic')).status).toBe('valid')

    await store.saveKey('anthropic', 'key-5678')
    expect((await store.status('anthropic')).status).toBe('saved')

    await store.markVerified('anthropic', false)
    expect((await store.status('anthropic')).status).toBe('invalid')
  })

  it('refuses to save when secure storage is unavailable', async () => {
    cipher.available = false
    await expect(store.saveKey('openai', 'secret')).rejects.toThrow(/secure storage/)
    expect(await store.loadKey('openai')).toBeNull()
  })

  it('returns null for a damaged file', async () => {
    await writeFile(join(base, 'api-keys.json'), '{ not json', 'utf8')
    expect(await store.loadKey('openai')).toBeNull()
  })

  it('lists every provider', async () => {
    const statuses = await store.statuses()
    expect(statuses.map((item) => item.provider)).toEqual([...API_KEY_PROVIDERS])
  })
})
