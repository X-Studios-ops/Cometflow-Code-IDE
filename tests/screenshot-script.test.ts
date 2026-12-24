import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const expected = [
  'welcome-empty.png',
  'editor-problems.png',
  'command-palette.png',
  'agent-panel.png',
  'source-control.png',
  'settings-models.png',
  'best-model-card.png',
  'preview-markdown.png'
]

describe('screenshot script', () => {
  it('lists all required screenshot outputs', () => {
    const script = readFileSync(resolve(process.cwd(), 'scripts/screenshots.mjs'), 'utf8')
    for (const name of expected) {
      expect(script).toContain(name)
    }
  })

  it('is wired as an npm script', () => {
    const pkg = JSON.parse(readFileSync(resolve(process.cwd(), 'package.json'), 'utf8')) as { scripts: Record<string, string> }
    expect(pkg.scripts.screenshots).toBe('node scripts/screenshots.mjs')
  })
})
