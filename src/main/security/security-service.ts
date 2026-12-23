import { execSync } from 'node:child_process'
import { existsSync, lstatSync, readFileSync, readdirSync, realpathSync } from 'node:fs'
import { isAbsolute, join, relative, resolve } from 'node:path'
import { scanSecrets } from '@shared/security-tools'

export interface SecurityFinding { file: string; line: number; kind: string; preview: string }
export interface AuditResult { command: string; output: string }
export interface LicenseEntry { name: string; version: string; license: string }

export class SecurityService {
  scanWorkspace(root: string): SecurityFinding[] {
    const results: SecurityFinding[] = []
    const realRoot = (() => {
      try { return realpathSync(root) } catch { return resolve(root) }
    })()
    const isInsideRoot = (path: string): boolean => {
      const real = (() => {
        try { return realpathSync(path) } catch { return null }
      })()
      if (!real) return false
      const rel = relative(realRoot, real)
      return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel))
    }
    const walk = (dir: string) => {
      const entries = (() => {
        try { return readdirSync(dir) } catch { return [] as string[] }
      })()
      for (const entry of entries) {
        if (entry === 'node_modules' || entry === '.git') continue
        const full = join(dir, entry)
        let stat
        try { stat = lstatSync(full) } catch { continue }
        // Never follow symbolic links: they can loop or point outside the workspace.
        if (stat.isSymbolicLink()) continue
        if (stat.isDirectory()) {
          if (isInsideRoot(full)) walk(full)
          continue
        }
        if (stat.isFile() && stat.size < 1_000_000) {
          if (!isInsideRoot(full)) continue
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
    if (isInsideRoot(root)) walk(root)
    return results
  }

  audit(root: string): AuditResult {
    const hasLockfile = (name: string): boolean => existsSync(join(root, name))
    let command = 'npm audit --json'
    if (hasLockfile('pnpm-lock.yaml')) command = 'pnpm audit --json'
    else if (hasLockfile('yarn.lock')) command = 'yarn audit --json'
    else if (hasLockfile('bun.lockb') || hasLockfile('bun.lock')) command = 'bun audit'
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
