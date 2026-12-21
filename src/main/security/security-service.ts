import { execSync } from 'node:child_process'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { scanSecrets } from '@shared/security-tools'

export interface SecurityFinding { file: string; line: number; kind: string; preview: string }
export interface AuditResult { command: string; output: string }
export interface LicenseEntry { name: string; version: string; license: string }

export class SecurityService {
  scanWorkspace(root: string): SecurityFinding[] {
    const results: SecurityFinding[] = []
    const walk = (dir: string) => {
      const entries = (() => {
        try { return readdirSync(dir) } catch { return [] as string[] }
      })()
      for (const entry of entries) {
        if (entry === 'node_modules' || entry === '.git') continue
        const full = join(dir, entry)
        let stat
        try { stat = statSync(full) } catch { continue }
        if (stat.isDirectory()) walk(full)
        else if (stat.isFile() && stat.size < 1_000_000) {
          try {
            const text = readFileSync(full, 'utf8')
            const findings = scanSecrets(text)
            for (const finding of findings) {
              results.push({ file: full.replace(root, '').replace(/^[\\/]/, ''), line: finding.line, kind: finding.kind, preview: finding.preview })
            }
          } catch { /* ignore */ }
        }
      }
    }
    walk(root)
    return results
  }

  audit(root: string): AuditResult {
    const lockfiles = ['pnpm-lock.yaml', 'yarn.lock', 'bun.lockb', 'package-lock.json']
    let command = 'npm audit --json'
    if (lockfiles.includes('pnpm-lock.yaml')) command = 'pnpm audit --json'
    else if (lockfiles.includes('yarn.lock')) command = 'yarn audit --json'
    try {
      const output = execSync(command, { cwd: root, encoding: 'utf8', timeout: 60000, windowsHide: true })
      return { command, output }
    } catch (error) {
      const err = error as { stdout?: string; message?: string }
      return { command, output: String(err.stdout ?? err.message ?? '') }
    }
  }

  licenses(root: string): LicenseEntry[] {
    const pkg = (() => {
      try { return JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { dependencies?: Record<string, string> } } catch { return null }
    })()
    if (!pkg) return []
    const deps = Object.keys(pkg?.dependencies ?? {})
    const entries: LicenseEntry[] = []
    for (const name of deps) {
      try {
        const depPkg = JSON.parse(readFileSync(join(root, 'node_modules', name, 'package.json'), 'utf8'))
        entries.push({ name, version: depPkg.version ?? 'unknown', license: depPkg.license ?? 'unknown' })
      } catch {
        entries.push({ name, version: 'unknown', license: 'unknown' })
      }
    }
    return entries
  }
}