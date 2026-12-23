import { describe, expect, it } from 'vitest'
import { detectPackageManager, hasMultipleLockfiles, packageManagerInstallCommand, packageManagerWarning, parseNodeVersionRequirement, parseTasksJson, templateFiles, validateSshProfile } from './project-tools'

describe('project tools', () => {
  it('parses tasks', () => {
    expect(parseTasksJson(JSON.stringify({ tasks: [{ label: 'build', command: 'npm run build' }] }))).toHaveLength(1)
  })
  it('templates', () => {
    expect(templateFiles('python').some((file) => file.path === 'main.py')).toBe(true)
  })
  it('parses node version', () => {
    expect(parseNodeVersionRequirement('v20.0.0')).toBe('20.0.0')
  })
  it('detects package manager', () => {
    expect(detectPackageManager(['pnpm-lock.yaml'])).toBe('pnpm')
  })
  it('detects each lockfile type', () => {
    expect(detectPackageManager(['package-lock.json'])).toBe('npm')
    expect(detectPackageManager(['pnpm-lock.yaml'])).toBe('pnpm')
    expect(detectPackageManager(['yarn.lock'])).toBe('yarn')
    expect(detectPackageManager(['bun.lockb'])).toBe('bun')
    expect(detectPackageManager(['bun.lock'])).toBe('bun')
  })
  it('mixed lockfiles pick pnpm first', () => {
    expect(detectPackageManager(['yarn.lock', 'bun.lockb', 'pnpm-lock.yaml'])).toBe('pnpm')
    expect(hasMultipleLockfiles(['yarn.lock', 'pnpm-lock.yaml'])).toBe(true)
    expect(packageManagerWarning(['yarn.lock', 'pnpm-lock.yaml'])).toContain('Multiple lockfiles')
  })
  it('none defaults to npm', () => {
    expect(detectPackageManager([])).toBe('npm')
    expect(hasMultipleLockfiles([])).toBe(false)
    expect(packageManagerWarning([])).toBeNull()
  })
  it('install commands match the package manager', () => {
    expect(packageManagerInstallCommand('npm')).toBe('npm install')
    expect(packageManagerInstallCommand('pnpm')).toBe('pnpm install')
    expect(packageManagerInstallCommand('yarn')).toBe('yarn install')
    expect(packageManagerInstallCommand('bun')).toBe('bun install')
  })
  it('validates ssh profile', () => {
    expect(validateSshProfile({ name: 'x', host: 'h', user: 'u', port: 22 })).toBeNull()
  })
})
