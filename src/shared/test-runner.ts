export interface TestItem {
  id: string
  framework: 'vitest' | 'jest' | 'pytest'
  file: string
  name: string
}

export interface TestResult {
  name: string
  file: string | null
  status: 'passed' | 'failed'
  durationMs: number | null
}

export interface CoverageSummary {
  files: number
  coveredLinesPercent: number
}

export function discoverTests(files: string[], packageJson: string): TestItem[] {
  const items: TestItem[] = []
  let framework: 'vitest' | 'jest' | null = null
  try {
    const parsed = JSON.parse(packageJson) as { devDependencies?: Record<string, string>; dependencies?: Record<string, string> }
    const deps = { ...parsed.dependencies, ...parsed.devDependencies }
    if (deps.vitest) framework = 'vitest'
    else if (deps.jest) framework = 'jest'
  } catch {
    framework = null
  }

  for (const file of files) {
    if (/\.(test|spec)\.(ts|tsx|js|jsx)$/.test(file) && framework) {
      items.push({ id: `${framework}:${file}`, framework, file, name: file })
    }
    if (/(^|\/)test_.*\.py$|_test\.py$/.test(file)) {
      items.push({ id: `pytest:${file}`, framework: 'pytest', file, name: file })
    }
  }
  return items
}

export function parseVitestOutput(text: string): TestResult[] {
  const results: TestResult[] = []
  for (const line of text.split(/\r?\n/)) {
    const match = line.match(/[✓✔]\s+(.+?)(?:\s+\((\d+)\s*ms\))?$/)
    if (match) {
      results.push({ name: match[1]!.trim(), file: null, status: 'passed', durationMs: match[2] ? Number(match[2]) : null })
      continue
    }
    const failed = line.match(/[×✕]\s+(.+?)(?:\s+\((\d+)\s*ms\))?$/)
    if (failed) {
      results.push({ name: failed[1]!.trim(), file: null, status: 'failed', durationMs: failed[2] ? Number(failed[2]) : null })
    }
  }
  return results
}

export function parseJestOutput(text: string): TestResult[] {
  const results: TestResult[] = []
  for (const line of text.split(/\r?\n/)) {
    const match = line.match(/^\s*(✓|✔)\s+(.+?)(?:\s+\((\d+)\s*ms\))?$/)
    if (match) {
      results.push({ name: match[2]!.trim(), file: null, status: 'passed', durationMs: match[3] ? Number(match[3]) : null })
      continue
    }
    const failed = line.match(/^\s*(✕|×)\s+(.+?)(?:\s+\((\d+)\s*ms\))?$/)
    if (failed) {
      results.push({ name: failed[2]!.trim(), file: null, status: 'failed', durationMs: failed[3] ? Number(failed[3]) : null })
    }
  }
  return results
}

export function parsePytestOutput(text: string): TestResult[] {
  const results: TestResult[] = []
  for (const line of text.split(/\r?\n/)) {
    const match = line.match(/^(.+?)\s+(PASSED|FAILED|passed|failed)\b/)
    if (match) {
      results.push({
        name: match[1]!.trim(),
        file: null,
        status: /passed/i.test(match[2]!) ? 'passed' : 'failed',
        durationMs: null
      })
    }
  }
  return results
}

export function parseCoverageSummary(text: string): CoverageSummary | null {
  try {
    const parsed = JSON.parse(text) as { total?: { lines?: { pct?: number } } }
    if (parsed.total?.lines?.pct !== undefined) {
      return { files: 0, coveredLinesPercent: parsed.total.lines.pct }
    }
  } catch {
    // Fall through to lcov parsing.
  }

  let files = 0
  let foundLines = 0
  let hitLines = 0
  for (const line of text.split(/\r?\n/)) {
    if (line.startsWith('SF:')) files += 1
    const lf = line.match(/^LF:(\d+)/)
    if (lf) foundLines += Number(lf[1])
    const lh = line.match(/^LH:(\d+)/)
    if (lh) hitLines += Number(lh[1])
  }
  if (foundLines === 0) return null
  return { files, coveredLinesPercent: (hitLines / foundLines) * 100 }
}