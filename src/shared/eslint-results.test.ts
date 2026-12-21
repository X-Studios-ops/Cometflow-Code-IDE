import { describe, expect, it } from 'vitest'
import { mapEslintResults } from './eslint-results'

describe('mapEslintResults', () => {
  it('maps messages and caps per file', () => {
    const result = mapEslintResults(
      [
        {
          filePath: 'C:\\src\\app.ts',
          messages: [
            { line: 1, column: 2, severity: 2, message: 'bad', ruleId: 'no-unused-vars' },
            { line: 3, column: 4, severity: 1, message: 'warn', ruleId: null }
          ]
        }
      ],
      1
    )

    expect(result).toHaveLength(1)
    expect(result[0]!.severity).toBe('error')
    expect(result[0]!.path).toBe('C:/src/app.ts')
    expect(result[0]!.message).toContain('no-unused-vars')
  })

  it('returns an empty list when there are no messages', () => {
    expect(mapEslintResults([{ filePath: 'a.ts', messages: [] }], 10)).toEqual([])
  })
})
