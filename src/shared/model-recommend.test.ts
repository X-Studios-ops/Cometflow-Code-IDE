import { describe, expect, it } from 'vitest'
import { MODEL_CATALOGUE, type CatalogueModel } from './model-catalogue'
import {
  DISK_MARGIN_BYTES,
  bestModelPick,
  recommendModels,
  type DeviceProfile
} from './model-recommend'

const GB = 1024 * 1024 * 1024

function customModel(overrides: Partial<CatalogueModel>): CatalogueModel {
  return {
    tag: 'test:1b',
    label: 'Test 1B',
    description: 'Test model.',
    sizeBytes: 2 * GB,
    ramBytes: 4 * GB,
    tier: 'light',
    underrated: false,
    category: 'coding',
    ...overrides
  }
}

const device: DeviceProfile = {
  totalRamBytes: 16 * GB,
  vramBytes: 8 * GB,
  freeDiskBytes: 200 * GB,
  cpuCores: 8
}

describe('recommendModels', () => {
  it('returns a ranked list with a reason for every catalogue model', () => {
    const ranked = recommendModels(MODEL_CATALOGUE, device)
    expect(ranked).toHaveLength(MODEL_CATALOGUE.length)
    for (const item of ranked) {
      expect(item.reason.length).toBeGreaterThan(0)
      expect(Number.isFinite(item.score)).toBe(true)
    }
  })

  it('sorts fitting models first, from highest score to lowest', () => {
    const ranked = recommendModels(MODEL_CATALOGUE, device)
    const fits = ranked.filter((item) => item.fits)
    const tooBig = ranked.filter((item) => !item.fits)
    expect(fits.length).toBeGreaterThan(0)
    expect(ranked.slice(0, fits.length).every((item) => item.fits)).toBe(true)
    expect(ranked.slice(fits.length).every((item) => !item.fits)).toBe(true)
    for (let i = 1; i < fits.length; i++) {
      expect(fits[i - 1]!.score).toBeGreaterThanOrEqual(fits[i]!.score)
    }
    expect(tooBig.length).toBeGreaterThan(0)
  })

  it('rejects a model that needs more RAM than the computer has', () => {
    const small: DeviceProfile = { ...device, totalRamBytes: 4 * GB }
    const result = recommendModels([customModel({ tag: 'big', ramBytes: 16 * GB })], small)[0]!
    expect(result.fits).toBe(false)
    expect(result.reason).toMatch(/needs 16\.0 GB RAM/i)
  })

  it('requires free disk to cover the download plus a 1 GB margin', () => {
    const model = customModel({ sizeBytes: 2 * GB })
    const justEnough = recommendModels(
      [model],
      { ...device, freeDiskBytes: 2 * GB + DISK_MARGIN_BYTES }
    )[0]!
    const tooSmall = recommendModels(
      [model],
      { ...device, freeDiskBytes: 2 * GB + DISK_MARGIN_BYTES - 1 }
    )[0]!
    expect(justEnough.fits).toBe(true)
    expect(tooSmall.fits).toBe(false)
    expect(tooSmall.reason).toMatch(/free disk/i)
  })

  it('gives a VRAM bonus when the model fits in GPU memory', () => {
    const model = customModel({ sizeBytes: 3 * GB })
    const withGpu = recommendModels([model], { ...device, vramBytes: 8 * GB })[0]!
    const withoutGpu = recommendModels([model], { ...device, vramBytes: null })[0]!
    expect(withGpu.score).toBeGreaterThan(withoutGpu.score)
    expect(withGpu.reason).toMatch(/GPU memory/i)
  })

  it('uses CPU core count only as a small tie-breaker', () => {
    const entries = [customModel({ tag: 'a' }), customModel({ tag: 'b' })]
    const four = recommendModels(entries, { ...device, cpuCores: 4 })
    const sixteen = recommendModels(entries, { ...device, cpuCores: 16 })
    const delta = sixteen[0]!.score - four[0]!.score
    expect(delta).toBeGreaterThan(0)
    expect(delta).toBeLessThanOrEqual(3)
  })

  it('handles null and invalid hardware values without throwing', () => {
    const unknown: DeviceProfile = {
      totalRamBytes: null,
      vramBytes: null,
      freeDiskBytes: null,
      cpuCores: null
    }
    const ranked = recommendModels(MODEL_CATALOGUE, unknown)
    expect(ranked).toHaveLength(MODEL_CATALOGUE.length)
    expect(ranked.every((item) => item.fits)).toBe(true)
    expect(ranked[0]!.reason).toMatch(/RAM is unknown/i)
    expect(() =>
      recommendModels(MODEL_CATALOGUE, {
        totalRamBytes: Number.NaN,
        vramBytes: Number.POSITIVE_INFINITY,
        freeDiskBytes: -1,
        cpuCores: 0
      })
    ).not.toThrow()
  })
})

describe('bestModelPick', () => {
  it('returns the top fitting model with tier, size and reason', () => {
    const pick = bestModelPick(MODEL_CATALOGUE, device, new Set())
    expect(pick).not.toBeNull()
    expect(pick!.label.length).toBeGreaterThan(0)
    expect(pick!.sizeBytes).toBeGreaterThan(0)
    expect(pick!.tierLabel.length).toBeGreaterThan(0)
    expect(pick!.reason.length).toBeGreaterThan(0)
    expect(pick!.action).toBe('install')
  })

  it('uses the select action when the top pick is already installed', () => {
    const pick = bestModelPick(MODEL_CATALOGUE, device, new Set())
    const installed = new Set([pick!.tag])
    expect(bestModelPick(MODEL_CATALOGUE, device, installed)!.action).toBe('use')
  })

  it('returns null when no model fits', () => {
    const tiny: DeviceProfile = {
      totalRamBytes: 1 * GB,
      vramBytes: null,
      freeDiskBytes: 200 * GB,
      cpuCores: 4
    }
    expect(bestModelPick(MODEL_CATALOGUE, tiny, new Set())).toBeNull()
    const noDisk: DeviceProfile = { ...device, freeDiskBytes: 100 * 1024 * 1024 }
    expect(bestModelPick(MODEL_CATALOGUE, noDisk, new Set())).toBeNull()
  })

  it('still returns a pick when hardware is unknown', () => {
    const pick = bestModelPick(
      MODEL_CATALOGUE,
      { totalRamBytes: null, vramBytes: null, freeDiskBytes: null, cpuCores: null },
      new Set()
    )
    expect(pick).not.toBeNull()
    expect(pick!.sizeBytes).toBeLessThanOrEqual(8 * GB)
  })
})
