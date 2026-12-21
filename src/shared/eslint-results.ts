export interface EslintLintMessage {
  line: number
  column: number
  severity: 1 | 2
  message: string
  ruleId: string | null
}

export interface EslintFileResult {
  filePath: string
  messages: EslintLintMessage[]
}

export interface MappedProblem {
  path: string
  severity: 'error' | 'warning'
  message: string
  line: number
  column: number
}

export function mapEslintResults(results: EslintFileResult[], maxPerFile: number): MappedProblem[] {
  const problems: MappedProblem[] = []

  for (const result of results) {
    let count = 0
    for (const message of result.messages) {
      if (count >= maxPerFile) break
      problems.push({
        path: result.filePath.replace(/\\/g, '/'),
        severity: message.severity === 2 ? 'error' : 'warning',
        message: message.ruleId ? `${message.message} (${message.ruleId})` : message.message,
        line: Math.max(1, message.line),
        column: Math.max(1, message.column)
      })
      count += 1
    }
  }

  return problems
}
