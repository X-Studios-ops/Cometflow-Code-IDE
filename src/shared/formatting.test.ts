import { describe, expect, it } from 'vitest'
import { detectFormatter, formatterMissingMessage } from './formatting'

describe('detectFormatter', () => {
  it('detects prettier for TypeScript when available', () => {
    const plan = detectFormatter('typescript', new Set(['prettier']))
    expect(plan?.kind).toBe('prettier')
  })

  it('returns null for TypeScript when prettier is missing', () => {
    expect(detectFormatter('typescript', new Set())).toBeNull()
  })

  it('prefers black for Python when available', () => {
    const plan = detectFormatter('python', new Set(['black', 'yapf']))
    expect(plan?.kind).toBe('black')
  })

  it('falls back to yapf for Python', () => {
    const plan = detectFormatter('python', new Set(['yapf']))
    expect(plan?.kind).toBe('yapf')
  })

  it('returns null for Python when no formatter is available', () => {
    expect(detectFormatter('python', new Set())).toBeNull()
  })

  it('returns null for unsupported languages', () => {
    expect(detectFormatter('markdown', new Set())).toBeNull()
  })
})

describe('formatterMissingMessage', () => {
  it('gives a Python-specific message', () => {
    expect(formatterMissingMessage('python')).toContain('black or yapf')
  })
})
