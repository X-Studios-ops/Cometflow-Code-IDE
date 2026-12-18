/** Splits "library/model:tag" into its display name and tag. */
export function splitModelName(name: string): { base: string; tag: string | null } {
  const separator = name.lastIndexOf(':')
  if (separator <= 0) return { base: name, tag: null }

  const tag = name.slice(separator + 1)
  if (tag.length === 0) return { base: name.slice(0, separator), tag: null }

  return { base: name.slice(0, separator), tag }
}

/** Formats a byte count as a short label such as "4.7 GB". */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return ''

  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let value = bytes
  let unitIndex = 0

  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024
    unitIndex += 1
  }

  const precision = unitIndex >= 2 ? 1 : 0
  return `${value.toFixed(precision)} ${units[unitIndex]}`
}
