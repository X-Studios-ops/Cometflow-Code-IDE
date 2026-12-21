import { describe, expect, it } from 'vitest'
import { parseCoverageSummary, parseJestOutput, parsePytestOutput, parseVitestOutput } from './test-runner'

describe('test runner parsing', () => {
  it('parses vitest', () => {
    expect(parseVitestOutput('✓ foo (2 ms)\n× bar').map((item) => item.status)).toEqual(['passed', 'failed'])
  })
  it('parses jest', () => {
    expect(parseJestOutput('  ✓ foo (2 ms)\n  ✕ bar').map((item) => item.status)).toEqual(['passed', 'failed'])
  })
  it('parses pytest', () => {
    expect(parsePytestOutput('test_a.py::test_one PASSED\ntest_b.py::test_two FAILED').map((item) => item.status)).toEqual(['passed', 'failed'])
  })
  it('parses coverage', () => {
    expect(parseCoverageSummary('SF:a.ts\nLF:10\nLH:5')).toEqual({ files: 1, coveredLinesPercent: 50 })
  })
})