import { readFile, readdir } from 'node:fs/promises'
import { runChildProcess } from '../util/timeout'
import { join, relative } from 'node:path'
import { discoverTests, parseCoverageSummary, parseJestOutput, parsePytestOutput, parseVitestOutput, type TestResult } from '@shared/test-runner'

const MAX_OUTPUT_CHARS = 200_000
const TEST_TIMEOUT_MS = 60_000

export class TestService {
  constructor(private readonly options: { getRoot: () => string | null }) {}

  async discover(): Promise<{ framework: string | null; files: string[]; tests: ReturnType<typeof discoverTests> }> {
    const root = this.options.getRoot()
    if (!root) return { framework: null, files: [], tests: [] }
    const packageJson = await readFile(join(root, 'package.json'), 'utf8').catch(() => '{}')
    const files = await this.collectFiles(root)
    const tests = discoverTests(files, packageJson)
    let framework: string | null = null
    try {
      const parsed = JSON.parse(packageJson) as { devDependencies?: Record<string, string>; dependencies?: Record<string, string> }
      const deps = { ...parsed.dependencies, ...parsed.devDependencies }
      if (deps.vitest) framework = 'vitest'
      else if (deps.jest) framework = 'jest'
      else if (files.some((file) => file.endsWith('.py'))) framework = 'pytest'
    } catch {
      framework = null
    }
    return { framework, files, tests }
  }

  private async collectFiles(root: string): Promise<string[]> {
    const result: string[] = []
    const walk = async (dir: string): Promise<void> => {
      let entries: { name: string; isDirectory: () => boolean }[]
      try { entries = await readdir(dir, { withFileTypes: true }) as { name: string; isDirectory: () => boolean }[] } catch { entries = [] }
      for (const entry of entries) {
        if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === 'dist') continue
        const full = join(dir, entry.name)
        if (entry.isDirectory()) await walk(full)
        else result.push(relative(root, full).replace(/\\/g, '/'))
      }
    }
    await walk(root)
    return result
  }

  async runFile(file: string): Promise<{ ok: boolean; output: string; results: ReturnType<typeof parseVitestOutput> }> {
    const root = this.options.getRoot()
    if (!root) return { ok: false, output: 'Open a folder first.', results: [] }
    const discovery = await this.discover()
    if (discovery.framework === 'pytest') return this.runCommand('python3', ['-m', 'pytest', '-q', file], root, parsePytestOutput)
    return this.runCommand('npm', ['test', '--', file], root, (text) => discovery.framework === 'jest' ? parseJestOutput(text) : parseVitestOutput(text))
  }

  async runOne(name: string): Promise<{ ok: boolean; output: string; results: ReturnType<typeof parseVitestOutput> }> {
    const root = this.options.getRoot()
    if (!root) return { ok: false, output: 'Open a folder first.', results: [] }
    const discovery = await this.discover()
    if (discovery.framework === 'pytest') return this.runCommand('python3', ['-m', 'pytest', '-q', '-k', name], root, parsePytestOutput)
    return this.runCommand('npm', ['test', '--', '-t', name], root, (text) => discovery.framework === 'jest' ? parseJestOutput(text) : parseVitestOutput(text))
  }

  async coverage(): Promise<{ ok: boolean; output: string; summary: ReturnType<typeof parseCoverageSummary> }> {
    const root = this.options.getRoot()
    if (!root) return { ok: false, output: 'Open a folder first.', summary: null }
    const discovery = await this.discover()
    if (discovery.framework === 'pytest') {
      const result = await this.runCommand('python3', ['-m', 'pytest', '--cov', '-q'], root, () => [] as TestResult[])
      return { ok: result.ok, output: result.output, summary: parseCoverageSummary(result.output) }
    }
    const result = await this.runCommand('npm', ['test', '--', '--coverage'], root, () => [] as TestResult[])
    return { ok: result.ok, output: result.output, summary: parseCoverageSummary(result.output) }
  }

  async runAll(): Promise<{ ok: boolean; output: string; results: ReturnType<typeof parseVitestOutput> }> {
    const root = this.options.getRoot()
    if (!root) return { ok: false, output: 'Open a folder first.', results: [] }
    const discovery = await this.discover()
    if (discovery.framework === 'pytest') {
      return this.runCommand('python3', ['-m', 'pytest', '-q'], root, parsePytestOutput)
    }
    return this.runCommand('npm', ['test'], root, (text) => discovery.framework === 'jest' ? parseJestOutput(text) : parseVitestOutput(text))
  }

  private async runCommand(command: string, args: string[], cwd: string, parse: (text: string) => TestResult[]): Promise<{ ok: boolean; output: string; results: TestResult[] }> {
    let output = ''
    const append = (chunk: string): void => {
      if (output.length >= MAX_OUTPUT_CHARS) return
      output += chunk.slice(0, MAX_OUTPUT_CHARS - output.length)
    }
    const result = await runChildProcess(command, args, { cwd, shell: false }, TEST_TIMEOUT_MS, (chunk) => append(chunk))
    if (result.timedOut) {
      append(`\n${command} timed out after ${TEST_TIMEOUT_MS} ms.`)
      return { ok: false, output, results: parse(output) }
    }
    if (result.error) {
      append(`\n${result.error.message}`)
      return { ok: false, output, results: parse(output) }
    }
    return { ok: result.code === 0, output, results: parse(output) }
  }
}
