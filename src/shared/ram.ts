/** Total RAM thresholds that decide which model tier fits on a computer. */
export const LIGHT_RAM_BYTES = 8 * 1024 * 1024 * 1024
export const MEDIUM_RAM_BYTES = 16 * 1024 * 1024 * 1024

export type RamTier = 'light' | 'medium' | 'heavy'

/** Picks the largest model tier that fits in the given amount of RAM. */
export function ramTier(totalBytes: number): RamTier {
  if (!Number.isFinite(totalBytes) || totalBytes < MEDIUM_RAM_BYTES) {
    if (Number.isFinite(totalBytes) && totalBytes >= LIGHT_RAM_BYTES) return 'medium'
    return 'light'
  }
  return 'heavy'
}

export function ramTierLabel(tier: RamTier): string {
  if (tier === 'light') return 'Light (4-8 GB RAM)'
  if (tier === 'medium') return 'Medium (8-16 GB RAM)'
  return 'Heavy (16 GB+ RAM)'
}

/** Formats a byte count as a short label such as "16.0 GB". */
export function formatRam(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return 'Unknown'
  const gb = bytes / (1024 * 1024 * 1024)
  return `${gb.toFixed(1)} GB`
}
