import { describe, expect, it } from 'vitest'
import { detectPackageManager, parseNodeVersionRequirement, parseTasksJson, templateFiles, validateSshProfile } from './project-tools'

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
  it('validates ssh profile', () => {
    expect(validateSshProfile({ name: 'x', host: 'h', user: 'u', port: 22 })).toBeNull()
  })
})