import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const projectRoot = process.cwd()
const rendererDir = join(projectRoot, 'src', 'renderer', 'src')

function listSourceFiles(dir: string): string[] {
  const files: string[] = []
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) files.push(...listSourceFiles(full))
    else if (/\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name)) files.push(full)
  }
  return files
}

describe('renderer network policy', () => {
  it('keeps connect-src none in the production Content-Security-Policy', () => {
    const config = readFileSync(join(projectRoot, 'electron.vite.config.ts'), 'utf8')
    const connectLine = config
      .split('\n')
      .map((line) => line.trim())
      .find((line) => line.includes('connect-src'))
    expect(connectLine).toBe('"connect-src \'none\'",')
    expect(config).not.toMatch(/connect-src[^"]*(https?:|\*|wss?:)/)
  })

  it('does not call fetch or create WebSockets directly from renderer code', () => {
    const files = listSourceFiles(rendererDir)
    expect(files.length).toBeGreaterThan(50)
    const directFetch = /(?<![.\w$])fetch\s*\(/
    const directSocket = /new\s+WebSocket\s*\(/
    const offenders: string[] = []
    for (const file of files) {
      const text = readFileSync(file, 'utf8')
      if (directFetch.test(text) || directSocket.test(text)) offenders.push(file)
    }
    expect(offenders).toEqual([])
  })

  it('routes the API tester through the main-process bridge', () => {
    const panel = readFileSync(join(rendererDir, 'api', 'ApiPanel.tsx'), 'utf8')
    expect(panel).toContain('window.cometflow.apiClient.http(')
    expect(panel).toContain('window.cometflow.apiClient.wsConnect(')
    expect(panel).toContain('window.cometflow.apiClient.wsSend(')
    expect(panel).toContain('window.cometflow.apiClient.wsClose(')
    expect(panel).toContain('window.cometflow.apiClient.onWsEvent(')
  })
})
