import type { CatalogueModel } from './model-catalogue'
import type { RamTier } from './ram'
import { formatRam, ramTierLabel } from './ram'
import { formatBytes } from './models'

/** Extra disk space kept free on top of the model download. */
export const DISK_MARGIN_BYTES = 1024 * 1024 * 1024

/** Hardware values that decide which local model suits a computer. */
export interface DeviceProfile {
  totalRamBytes: number | null
  vramBytes: number | null
  freeDiskBytes: number | null
  cpuCores: number | null
}

export interface ModelRecommendation {
  model: CatalogueModel
  score: number
  /** True when the model fits the known RAM and free disk space. */
  fits: boolean
  /** Short plain-English reason for the score. */
  reason: string
}

export interface BestModelPick {
  tag: string
  label: string
  sizeBytes: number
  tier: RamTier
  tierLabel: string
  reason: string
  action: 'use' | 'install'
}

function positiveOrNull(value: number | null | undefined): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null
}

function clampRatio(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0
  return value >= 1 ? 1 : value
}

function scoreModel(model: CatalogueModel, profile: DeviceProfile): ModelRecommendation {
  const ram = positiveOrNull(profile.totalRamBytes)
  const vram = positiveOrNull(profile.vramBytes)
  const disk = positiveOrNull(profile.freeDiskBytes)
  const cores = positiveOrNull(profile.cpuCores)

  const ramFits = ram === null || model.ramBytes <= ram
  const diskNeeded = model.sizeBytes + DISK_MARGIN_BYTES
  const diskFits = disk === null || disk >= diskNeeded

  if (!ramFits) {
    return {
      model,
      score: 0,
      fits: false,
      reason: `Needs ${formatRam(model.ramBytes)} RAM; this computer has ${formatRam(ram)}.`
    }
  }
  if (!diskFits) {
    return {
      model,
      score: 0,
      fits: false,
      reason: `Needs ${formatBytes(diskNeeded)} free disk; only ${formatBytes(disk)} is free.`
    }
  }

  // Base score for fitting. A bigger model that still fits is more capable.
  let score = 30
  if (ram !== null) {
    // Small RAM usage is not penalized; the largest download that fits wins.
    score += 25 * clampRatio(model.sizeBytes / ram)
  } else {
    // Unknown RAM: stay conservative and prefer models that need 8 GB or less.
    score += 15 * clampRatio(model.sizeBytes / (8 * 1024 * 1024 * 1024))
    if (model.ramBytes <= 8 * 1024 * 1024 * 1024) score += 10
  }

  let reason: string
  if (ram === null) {
    reason = 'RAM is unknown, so this is a safe pick for most computers.'
  } else if (vram !== null && vram >= model.sizeBytes) {
    score += 15
    reason = `Fits your ${formatRam(ram)} RAM and GPU memory.`
  } else if (vram !== null && vram >= model.sizeBytes * 0.5) {
    score += 5
    reason = `Fits your ${formatRam(ram)} RAM and uses your GPU for part of it.`
  } else {
    reason = `Fits your ${formatRam(ram)} RAM.`
  }

  // CPU core count is a small tie-breaker only.
  if (cores !== null) {
    score += Math.min(cores, 16) * 0.25
  }

  return { model, score: Math.round(score * 100) / 100, fits: true, reason }
}

/** Scores every catalogue model against the device and sorts best first. */
export function recommendModels(
  entries: readonly CatalogueModel[],
  profile: DeviceProfile
): ModelRecommendation[] {
  const safeProfile: DeviceProfile = {
    totalRamBytes: positiveOrNull(profile?.totalRamBytes),
    vramBytes: positiveOrNull(profile?.vramBytes),
    freeDiskBytes: positiveOrNull(profile?.freeDiskBytes),
    cpuCores: positiveOrNull(profile?.cpuCores)
  }
  return entries
    .map((model) => scoreModel(model, safeProfile))
    .sort((a, b) => {
      if (a.fits !== b.fits) return a.fits ? -1 : 1
      if (b.score !== a.score) return b.score - a.score
      if (b.model.sizeBytes !== a.model.sizeBytes) return b.model.sizeBytes - a.model.sizeBytes
      return a.model.tag.localeCompare(b.model.tag)
    })
}

/** Picks the top model that fits and decides whether to use or install it. */
export function bestModelPick(
  entries: readonly CatalogueModel[],
  profile: DeviceProfile,
  installed: ReadonlySet<string>
): BestModelPick | null {
  const top = recommendModels(entries, profile).find((item) => item.fits)
  if (!top) return null
  const model = top.model
  return {
    tag: model.tag,
    label: model.label,
    sizeBytes: model.sizeBytes,
    tier: model.tier,
    tierLabel: ramTierLabel(model.tier),
    reason: top.reason,
    action: installed.has(model.tag) ? 'use' : 'install'
  }
}
