import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AppLogger, redactSecrets } from './logger'

let dir: string

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'cometflow-log-'))
})

afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

describe('redactSecrets', () => {
  it('removes GitHub tokens, bearer headers, API keys, and URL passwords', () => {
    const text = [
      'push failed with gho_abcdefghijklmnopqrstuvwxyz0123456789',
      'pat github_pat_11ABCDEFG0123456789_secretvalue',
      'Authorization: Bearer sk-abcdefghijklmnopqrstuv',
      'key AIzaSyA1234567890abcdefghijklmnopqrstu',
      'remote https://x-access-token:ghp_1234567890abcdefghij@github.com/acme/app.git',
      'OpenAI key sk-proj-abcdefghijklmnopqrstuvwxyz'
    ].join('\n')

    const clean = redactSecrets(text)
    for (const secret of [
      'gho_abcdefghijklmnopqrstuvwxyz0123456789',
      'github_pat_11ABCDEFG0123456789_secretvalue',
      'sk-abcdefghijklmnopqrstuv',
      'AIzaSyA1234567890abcdefghijklmnopqrstu',
      'ghp_1234567890abcdefghij',
      'sk-proj-abcdefghijklmnopqrstuvwxyz'
    ]) {
      expect(clean).not.toContain(secret)
    }
    expect(clean).toContain('https://[redacted]@github.com/acme/app.git')
    expect(clean).toContain('Bearer [redacted]')
  })

  it('leaves ordinary messages unchanged', () => {
    const text = 'Committed 1a2b3c4: Fix the build on main.'
    expect(redactSecrets(text)).toBe(text)
  })
})

describe('AppLogger', () => {
  it('writes redacted lines to the log file', async () => {
    const logger = new AppLogger(dir)
    await logger.write('error', 'Auth failed with Bearer gho_secretsecretsecret1234567890')
    const written = await readFile(logger.path, 'utf8')
    expect(written).toContain('[error]')
    expect(written).toContain('Bearer [redacted-token]')
    expect(written).not.toContain('gho_secretsecretsecret1234567890')
  })
})
