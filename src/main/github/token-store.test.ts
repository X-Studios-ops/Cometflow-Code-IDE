import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { GitHubUser } from '@shared/contracts'
import { JsonFile } from '../storage/json-file'
import { GitHubTokenStore, sanitizeGitHubUser, type SecretCipher } from './token-store'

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

const USER: GitHubUser = {
  login: 'octocat',
  name: 'The Octocat',
  avatarDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
  htmlUrl: 'https://github.com/octocat'
}

let base: string
let file: JsonFile
let cipher: FakeCipher
let store: GitHubTokenStore

beforeEach(async () => {
  base = await mkdtemp(join(tmpdir(), 'cometflow-auth-'))
  file = new JsonFile(join(base, 'github-auth.json'))
  cipher = new FakeCipher()
  store = new GitHubTokenStore(file, cipher)
})

afterEach(async () => {
  await rm(base, { recursive: true, force: true })
})

describe('GitHubTokenStore', () => {
  it('saves the token encrypted and loads it back with the user', async () => {
    await store.save('gho_secret_token_value', USER)

    const raw = await readFile(join(base, 'github-auth.json'), 'utf8')
    expect(raw).not.toContain('gho_secret_token_value')
    expect(raw).toContain('octocat')
    expect(cipher.encryptCalls).toBe(1)

    expect(await store.load()).toEqual({ token: 'gho_secret_token_value', user: USER })
  })

  it('returns null when no sign-in is saved', async () => {
    expect(await store.load()).toBeNull()
  })

  it('clears the saved sign-in', async () => {
    await store.save('gho_token', USER)
    await store.clear()
    expect(await store.load()).toBeNull()
    expect(await file.read()).toEqual({ version: 1, token: null, user: null })
  })

  it('refuses to save when secure storage is not available', async () => {
    cipher.available = false
    await expect(store.save('gho_token', USER)).rejects.toThrow(/secure storage/)
    expect(await store.load()).toBeNull()
    expect(await file.read()).toBeUndefined()
  })

  it('treats stored sign-ins as missing when secure storage is unavailable', async () => {
    await store.save('gho_token', USER)
    cipher.available = false
    expect(await store.load()).toBeNull()
  })

  it('returns null for a damaged file or one that cannot be decrypted', async () => {
    await writeFile(join(base, 'github-auth.json'), '{ not json', 'utf8')
    expect(await store.load()).toBeNull()

    await writeFile(
      join(base, 'github-auth.json'),
      JSON.stringify({ version: 1, token: Buffer.from('garbage').toString('base64'), user: USER }),
      'utf8'
    )
    expect(await store.load()).toBeNull()

    await writeFile(
      join(base, 'github-auth.json'),
      JSON.stringify({ version: 2, token: 'abc', user: USER }),
      'utf8'
    )
    expect(await store.load()).toBeNull()
  })

  it('rejects an empty or oversized token and an invalid user', async () => {
    await expect(store.save('', USER)).rejects.toThrow(/invalid sign-in token/)
    await expect(store.save('x'.repeat(600), USER)).rejects.toThrow(/invalid sign-in token/)
    await expect(store.save('gho_token', { ...USER, login: '  ' })).rejects.toThrow(/invalid user profile/)
    expect(await store.load()).toBeNull()
  })
})

describe('sanitizeGitHubUser', () => {
  it('accepts a valid profile', () => {
    expect(sanitizeGitHubUser(USER)).toEqual(USER)
  })

  it('fills safe defaults and drops unsafe avatar or profile values', () => {
    expect(
      sanitizeGitHubUser({
        login: ' octocat ',
        name: '   ',
        htmlUrl: 'http://evil.example/octocat',
        avatarDataUrl: 'https://avatars.githubusercontent.com/u/1'
      })
    ).toEqual({
      login: 'octocat',
      name: null,
      avatarDataUrl: null,
      htmlUrl: 'https://github.com/octocat'
    })
  })

  it('rejects a missing login', () => {
    expect(sanitizeGitHubUser({ login: '' })).toBeNull()
    expect(sanitizeGitHubUser(null)).toBeNull()
    expect(sanitizeGitHubUser('octocat')).toBeNull()
  })
})
