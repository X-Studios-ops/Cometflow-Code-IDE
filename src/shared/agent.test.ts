import { describe, expect, it } from 'vitest'
import {
  parseAgentPlan,
  isSafeAgentPath,
  isBlockedContextPath,
  isEnvFilePath,
  countAgentDiff,
  extractNamedPaths,
  extractImportSpecifiers,
  resolveRelativeImport
} from './agent'

describe('parseAgentPlan', () => {
  it('parses valid JSON', () => {
    const plan = parseAgentPlan(
      JSON.stringify({
        summary: 'Update the greeting',
        operations: [{ path: 'src/app.ts', action: 'update', content: 'export const x = 2\n' }]
      })
    )
    expect(plan.summary).toBe('Update the greeting')
    expect(plan.operations).toHaveLength(1)
    expect(plan.operations[0]).toEqual({
      path: 'src/app.ts',
      action: 'update',
      content: 'export const x = 2\n'
    })
  })

  it('extracts JSON from a fenced block', () => {
    const plan = parseAgentPlan('```json\n{"summary":"s","operations":[{"path":"a.ts","action":"create","content":"x"}]}\n```')
    expect(plan.operations[0]?.path).toBe('a.ts')
  })

  it('rejects invalid JSON', () => {
    expect(() => parseAgentPlan('{not json}')).toThrow('not valid JSON')
  })

  it('rejects partial JSON', () => {
    expect(() => parseAgentPlan('{"summary":"s","operations":[{"path":"a.ts"')).toThrow()
  })

  it('rejects an unsafe path', () => {
    expect(() =>
      parseAgentPlan(JSON.stringify({ summary: 's', operations: [{ path: '../x.ts', action: 'update', content: 'x' }] }))
    ).toThrow('not safe')
  })

  it('rejects a write to node_modules', () => {
    expect(() =>
      parseAgentPlan(JSON.stringify({ summary: 's', operations: [{ path: 'node_modules/x.ts', action: 'create', content: 'x' }] }))
    ).toThrow('not safe')
  })
})

describe('path safety', () => {
  it('allows normal relative paths', () => {
    expect(isSafeAgentPath('src/app.ts')).toBe(true)
  })

  it('rejects traversal and absolute paths', () => {
    expect(isSafeAgentPath('../secret.txt')).toBe(false)
    expect(isSafeAgentPath('/etc/passwd')).toBe(false)
    expect(isSafeAgentPath('C:/x.txt')).toBe(false)
  })

  it('rejects .git and node_modules', () => {
    expect(isSafeAgentPath('.git/HEAD')).toBe(false)
    expect(isSafeAgentPath('node_modules/pkg/index.js')).toBe(false)
    expect(isSafeAgentPath('dist/out.js')).toBe(false)
  })

  it('blocks .env files from context', () => {
    expect(isEnvFilePath('.env')).toBe(true)
    expect(isEnvFilePath('src/.env.local')).toBe(true)
    expect(isBlockedContextPath('.env')).toBe(true)
    expect(isBlockedContextPath('node_modules/pkg/index.js')).toBe(true)
  })
})

describe('diff counting', () => {
  it('counts additions and deletions', () => {
    expect(countAgentDiff('a\nb\n', 'a\nc\n')).toEqual({ additions: 1, deletions: 1 })
    expect(countAgentDiff(null, 'x\ny\n')).toEqual({ additions: 2, deletions: 0 })
  })
})

describe('context helpers', () => {
  it('extracts named paths', () => {
    expect(extractNamedPaths('fix src/app.ts and README.md')).toContain('src/app.ts')
    expect(extractNamedPaths('fix src/app.ts and README.md')).toContain('README.md')
  })

  it('extracts import specifiers', () => {
    expect(extractImportSpecifiers("import { x } from './util'\nconst y = require('./y')")).toEqual(
      expect.arrayContaining(['./util', './y'])
    )
  })

  it('resolves relative imports', () => {
    expect(resolveRelativeImport('src/app.ts', './util')).toBe('src/util')
  })
})
