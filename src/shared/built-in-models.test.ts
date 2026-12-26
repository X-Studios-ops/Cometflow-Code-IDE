import { describe, expect, it } from 'vitest'
import {
  BUILT_IN_MODELS,
  FREE_BUILT_IN_MODELS,
  TIER_BADGES,
  badgeForTier,
  tierBadge,
  tierBadgeClass
} from './built-in-models'
import type { ApiKeyProvider } from '@shared/contracts'

const VALID_PROVIDERS: ApiKeyProvider[] = ['gemini', 'openai', 'anthropic', 'openrouter']

describe('BUILT_IN_MODELS', () => {
  it('has no duplicate ids across the list', () => {
    const ids = BUILT_IN_MODELS.map((entry) => `${entry.provider}::${entry.id}`)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('entries have a valid provider and id shape', () => {
    for (const entry of BUILT_IN_MODELS) {
      expect(VALID_PROVIDERS).toContain(entry.provider)
      expect(typeof entry.id).toBe('string')
      expect(entry.id.length).toBeGreaterThan(0)
      expect(entry.label.length).toBeGreaterThan(0)
      expect(['Free', 'Free tier (has limits)', 'Paid']).toContain(entry.tier)
    }
  })

  it('free list is non-empty', () => {
    expect(FREE_BUILT_IN_MODELS.length).toBeGreaterThan(0)
  })

  it('tier badge mapping is right', () => {
    expect(tierBadge('Free')).toBe('Free')
    expect(tierBadge('Free tier (has limits)')).toBe('Free tier (has limits)')
    expect(tierBadge('Paid')).toBe('Paid')
    expect(badgeForTier('Free')).toBe('Free')
    expect(TIER_BADGES.Free).toBe('Free')
    expect(tierBadgeClass('Free')).toContain('free')
  })

  it('every free entry states it needs a provider key and is rate limited', () => {
    for (const entry of FREE_BUILT_IN_MODELS) {
      expect(entry.requiresApiKey).toBe(true)
      expect(entry.rateLimited).toBe(true)
      expect(entry.description).toMatch(/API key/i)
      expect(entry.description).toMatch(/rate limit/i)
    }
  })
})