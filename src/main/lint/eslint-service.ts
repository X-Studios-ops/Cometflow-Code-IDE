import { ESLint } from 'eslint'
import { relative } from 'node:path'
import { mapEslintResults } from '@shared/eslint-results'

export class EslintService {
  async lintFile(cwd: string, filePath: string): Promise<ReturnType<typeof mapEslintResults>> {
    try {
      const eslint = new ESLint({ cwd })
      const results = await eslint.lintFiles([filePath])
      const mapped = mapEslintResults(
        results.map((result) => ({
          filePath: result.filePath,
          messages: result.messages.map((message) => ({
            line: message.line,
            column: message.column,
            severity: message.severity as 1 | 2,
            message: message.message,
            ruleId: message.ruleId
          }))
        })),
        50
      )
      return mapped
    } catch {
      return []
    }
  }

  async lintProject(cwd: string): Promise<ReturnType<typeof mapEslintResults>> {
    try {
      const eslint = new ESLint({ cwd })
      const results = await eslint.lintFiles(['**/*.{js,jsx,ts,tsx,mjs,cjs}'])
      const mapped = mapEslintResults(
        results.map((result) => ({
          filePath: result.filePath,
          messages: result.messages.map((message) => ({
            line: message.line,
            column: message.column,
            severity: message.severity as 1 | 2,
            message: message.message,
            ruleId: message.ruleId
          }))
        })),
        50
      )
      // Drop results inside node_modules or build output.
      return mapped.filter((problem) => {
        const rel = relative(cwd, problem.path).replace(/\\/g, '/')
        return !rel.startsWith('node_modules/') && !rel.startsWith('dist/') && !rel.startsWith('build/') && !rel.startsWith('out/')
      })
    } catch {
      return []
    }
  }
}
