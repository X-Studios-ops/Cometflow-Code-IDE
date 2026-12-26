import { chromium } from 'playwright'
import { mkdirSync, existsSync, writeFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(__dirname, '..')
const OUT_DIR = resolve(ROOT, 'docs/screenshots')
const PORT = 4173
const BASE_URL = `http://127.0.0.1:${PORT}`

const shots = [
  { name: 'editor-light.png', mode: 'light', route: '/' },
  { name: 'editor-dark.png', mode: 'dark', route: '/' },
  { name: 'agent-panel.png', mode: 'light', route: '/?view=agent' },
  { name: 'agent-tool-call.png', mode: 'light', route: '/?view=agent&tool=1' },
  { name: 'command-palette.png', mode: 'light', route: '/?view=palette' },
  { name: 'explorer-tree.png', mode: 'light', route: '/?view=explorer' },
  { name: 'git-panel.png', mode: 'light', route: '/?view=git' },
  { name: 'settings-panel.png', mode: 'light', route: '/?view=settings' },
  { name: 'terminal-panel.png', mode: 'light', route: '/?view=terminal' },
  { name: 'lsp-diagnostics.png', mode: 'light', route: '/?view=lsp' },
  { name: 'mcp-panel.png', mode: 'light', route: '/?view=mcp' },
  { name: 'debug-panel.png', mode: 'light', route: '/?view=debug' },
  { name: 'deploy-panel.png', mode: 'light', route: '/?view=deploy' },
  { name: 'preview-panel.png', mode: 'light', route: '/?view=preview' },
  { name: 'notebook-view.png', mode: 'light', route: '/?view=notebook' },
  { name: 'canvas-view.png', mode: 'light', route: '/?view=canvas' },
  { name: 'codebase-search.png', mode: 'light', route: '/?view=codebase' },
  { name: 'autocomplete.png', mode: 'light', route: '/?view=autocomplete' },
  { name: 'time-machine.png', mode: 'light', route: '/?view=timemachine' },
  { name: 'extensions-panel.png', mode: 'light', route: '/?view=extensions' },
  { name: 'sqlite-browser.png', mode: 'light', route: '/?view=sqlite' },
  { name: 'hardware-panel.png', mode: 'light', route: '/?view=hardware' },
  { name: 'diff-view.png', mode: 'light', route: '/?view=diff' },
  { name: 'task-board.png', mode: 'light', route: '/?view=taskboard' },
  { name: 'inline-edit.png', mode: 'light', route: '/?view=inlineedit' },
  { name: 'spec-draft.png', mode: 'light', route: '/?view=specdraft' }
]

if (!existsSync(OUT_DIR)) mkdirSync(OUT_DIR, { recursive: true })

const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], {
  cwd: ROOT,
  stdio: 'ignore',
  shell: true
})

await new Promise((resolve) => setTimeout(resolve, 4000))

const browser = await chromium.launch({ headless: true })
const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })

for (const shot of shots) {
  const page = await context.newPage()
  await page.goto(`${BASE_URL}${shot.route}`, { waitUntil: 'networkidle' })
  if (shot.mode === 'dark') await page.evaluate(() => document.documentElement.classList.add('dark'))
  await page.waitForTimeout(800)
  await page.screenshot({ path: resolve(OUT_DIR, shot.name), fullPage: false })
  await page.close()
}

await browser.close()
server.kill()
writeFileSync(resolve(OUT_DIR, '.last-run.json'), JSON.stringify({ at: new Date().toISOString(), count: shots.length }, null, 2))
console.log(`Captured ${shots.length} screenshots into ${OUT_DIR}`)
