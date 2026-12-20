import { describe, expect, it } from 'vitest'
import { MODEL_CATALOGUE, filterCatalogue, groupCatalogueByTier } from './model-catalogue'

describe('MODEL_CATALOGUE', () => {
  it('has no duplicate tags', () => {
    const tags = MODEL_CATALOGUE.map((entry) => entry.tag)
    expect(new Set(tags).size).toBe(tags.length)
  })

  it('every entry has a label, size, RAM need, tier and category', () => {
    for (const entry of MODEL_CATALOGUE) {
      expect(entry.label.length).toBeGreaterThan(0)
      expect(entry.sizeBytes).toBeGreaterThan(0)
      expect(entry.ramBytes).toBeGreaterThan(0)
      expect(['light', 'medium', 'heavy']).toContain(entry.tier)
      expect(['coding', 'underrated']).toContain(entry.category)
    }
  })

  it('marks at least three entries as underrated', () => {
    expect(MODEL_CATALOGUE.filter((entry) => entry.underrated).length).toBeGreaterThanOrEqual(3)
  })

  it('groups every entry by tier', () => {
    const groups = groupCatalogueByTier(MODEL_CATALOGUE)
    const total = groups.light.length + groups.medium.length + groups.heavy.length
    expect(total).toBe(MODEL_CATALOGUE.length)
  })

  it('filters by query, category and installed state', () => {
    const installed = new Set(['qwen2.5-coder:7b'])
    const underrated = filterCatalogue(MODEL_CATALOGUE, installed, { filter: 'underrated' })
    expect(underrated.every((entry) => entry.underrated)).toBe(true)
    const installedOnly = filterCatalogue(MODEL_CATALOGUE, installed, { filter: 'installed' })
    expect(installedOnly.map((entry) => entry.tag)).toEqual(['qwen2.5-coder:7b'])
    const searched = filterCatalogue(MODEL_CATALOGUE, installed, { query: 'granite' })
    expect(searched.length).toBeGreaterThan(0)
  })
})
