import { describe, expect, it } from 'vitest'
import { DEFAULT_GITHUB_CLIENT_ID, resolveGithubClientId } from './github-client'
import { GITHUB_CLIENT_ID_PATTERN } from './settings'

describe('GitHub OAuth client ID', () => {
  it('bakes in the public Cometflow OAuth app client ID', () => {
    expect(DEFAULT_GITHUB_CLIENT_ID).toBe('Ov23lidKdXlZn6oTCYlj')
    expect(GITHUB_CLIENT_ID_PATTERN.test(DEFAULT_GITHUB_CLIENT_ID)).toBe(true)
  })

  it('uses the built-in client ID when nothing else is set', () => {
    expect(resolveGithubClientId({})).toEqual({ clientId: DEFAULT_GITHUB_CLIENT_ID, source: 'default' })
    expect(resolveGithubClientId({ env: null, settings: null })).toEqual({
      clientId: DEFAULT_GITHUB_CLIENT_ID,
      source: 'default'
    })
    expect(resolveGithubClientId({ env: '  ', settings: 'not valid!' })).toEqual({
      clientId: DEFAULT_GITHUB_CLIENT_ID,
      source: 'default'
    })
  })

  it('lets the environment variable override the built-in client ID', () => {
    expect(resolveGithubClientId({ env: ' Iv1.envclient ' })).toEqual({
      clientId: 'Iv1.envclient',
      source: 'environment'
    })
  })

  it('lets a saved setting override the default, but not the environment', () => {
    expect(resolveGithubClientId({ settings: 'Iv1.savedclient' })).toEqual({
      clientId: 'Iv1.savedclient',
      source: 'settings'
    })
    expect(resolveGithubClientId({ env: 'Iv1.envclient', settings: 'Iv1.savedclient' })).toEqual({
      clientId: 'Iv1.envclient',
      source: 'environment'
    })
  })
})
