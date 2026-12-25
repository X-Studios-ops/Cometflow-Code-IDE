import { describe, expect, it } from 'vitest'
import { decidePermission, permissionPrompt } from './permission-gate'

describe('agent permission gate', () => {
  it('returns allow, ask, or deny per policy', () => {
    expect(decidePermission({ 'file-edit': 'allow' }, 'file-edit').policy).toBe('allow')
    expect(decidePermission({ 'file-edit': 'allow' }, 'file-edit').needsApproval).toBe(false)
    expect(decidePermission({ 'terminal-command': 'ask' }, 'terminal-command').needsApproval).toBe(true)
    expect(decidePermission({ 'network-request': 'deny' }, 'network-request').allowed).toBe(false)
  })

  it('builds a clear approval prompt', () => {
    expect(permissionPrompt('terminal-command', 'npm test')).toContain('npm test')
  })
})
