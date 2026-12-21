import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
export type LspLanguage = 'typescript' | 'python'

export function resolveLanguageServerCommand(language: LspLanguage): string {
  const binary = language === 'typescript' ? 'typescript-language-server' : 'basedpyright-langserver'

  const candidates = [
    // Packaged app (unpacked asar).
    resolve(process.resourcesPath ?? '', 'app.asar.unpacked', 'node_modules', '.bin', binary),
    // Packaged app (asar).
    resolve(process.resourcesPath ?? '', 'app', 'node_modules', '.bin', binary),
    // Development / project-local.
    join(process.cwd(), 'node_modules', '.bin', binary)
  ]

  for (const candidate of candidates) {
    if (candidate && existsSync(candidate)) return candidate
  }

  // Fall back to PATH.
  return binary
}
