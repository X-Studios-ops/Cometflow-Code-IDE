export interface SecretFinding { line: number; kind: string; preview: string }

const patterns: { kind: string; regex: RegExp }[] = [
  { kind: 'private-key', regex: /-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----/ },
  { kind: 'aws', regex: /AKIA[0-9A-Z]{16}/ },
  { kind: 'github', regex: /gh[pousr]_[A-Za-z0-9]{36}/ },
  { kind: 'google', regex: /AIza[0-9A-Za-z_-]{35}/ },
  { kind: 'bearer', regex: /Bearer\s+[A-Za-z0-9._-]{20,}/ }
]

export function scanSecrets(text: string): SecretFinding[] {
  const findings: SecretFinding[] = []
  const lines = text.split(/\r?\n/)
  lines.forEach((line, index) => {
    for (const pattern of patterns) {
      if (pattern.regex.test(line)) {
        findings.push({ line: index + 1, kind: pattern.kind, preview: `${line.slice(0, 8)}...` })
      }
    }
    if (/\b[A-Z_]+=./.test(line) && line.includes('=')) {
      // .env style only when key looks secret
      if (/secret|token|password|key/i.test(line)) {
        findings.push({ line: index + 1, kind: 'env', preview: `${line.slice(0, 8)}...` })
      }
    }
  })
  return findings
}

export function detectApiKeyLeaks(text: string, keys: string[]): number {
  let count = 0
  for (const key of keys) {
    if (key && text.includes(key)) count += 1
  }
  return count
}

export interface AuditSummary { critical: number; high: number; moderate: number; low: number }
export function parseAuditSummary(output: string): AuditSummary {
  const summary = { critical: 0, high: 0, moderate: 0, low: 0 }
  const match = output.match(/(\d+)\s+critical/i)
  if (match) summary.critical = Number(match[1])
  const high = output.match(/(\d+)\s+high/i)
  if (high) summary.high = Number(high[1])
  const mod = output.match(/(\d+)\s+moderate/i)
  if (mod) summary.moderate = Number(mod[1])
  const low = output.match(/(\d+)\s+low/i)
  if (low) summary.low = Number(low[1])
  return summary
}

export function contrastRatio(fg: string, bg: string): number {
  const lum = (hex: string): number => {
    const value = hex.replace('#', '')
    const r = parseInt(value.slice(0, 2), 16) / 255
    const g = parseInt(value.slice(2, 4), 16) / 255
    const b = parseInt(value.slice(4, 6), 16) / 255
    const channel = (c: number) => c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
    return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
  }
  const l1 = lum(fg)
  const l2 = lum(bg)
  const lighter = Math.max(l1, l2)
  const darker = Math.min(l1, l2)
  return (lighter + 0.05) / (darker + 0.05)
}

export function validateTheme(theme: { foreground: string; background: string; accent: string }): string | null {
  if (contrastRatio(theme.foreground, theme.background) < 4.5) return 'Foreground contrast is too low.'
  return null
}

export function normalizeActivityBarOrder(items: string[]): string[] {
  return Array.from(new Set(items.filter(Boolean)))
}

export function validateBackupName(name: string): boolean {
  return /^[A-Za-z0-9._-]+\.zip$/.test(name)
}