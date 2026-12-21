import { chromium } from 'playwright'
import { mkdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const root = resolve(process.cwd())
const outDir = join(root, 'docs', 'screenshots')
mkdirSync(outDir, { recursive: true })

const fixtureDir = join(root, 'tests', 'fixtures', 'sample-workspace')
const files = {
  'src/index.ts': readFileSync(join(fixtureDir, 'index.ts'), 'utf8'),
  'src/main.py': readFileSync(join(fixtureDir, 'main.py'), 'utf8'),
  'package.json': readFileSync(join(fixtureDir, 'package.json'), 'utf8'),
  'README.md': readFileSync(join(fixtureDir, 'README.md'), 'utf8')
}

const mockBridge = `
window.cometflow = {
  app: { getInfo: async () => ({ name: 'Cometflow IDE', version: '1.7.0', dataPath: '/tmp/cometflow' }) },
  settings: { get: async () => ({ appTheme: 'dark', editorTheme: 'dark', editorFontSize: 14, editorTabSize: 2, editorWordWrap: false, editorMinimap: true, temperature: 0.7, systemPrompt: '', ollamaUrl: 'http://127.0.0.1:11434', showIgnoredFolders: false, autocompleteEnabled: true, autocompleteModel: null, autocompleteMaxChars: 4096, selectedModel: 'qwen2.5-coder:7b', githubClientId: null, sendOnEnter: true, formatOnSave: true }), save: async (s) => s },
  workspace: { load: async () => ({ threads: [], activeThreadId: null }), save: async () => undefined },
  project: { open: async (p) => ({ path: p, name: 'sample-workspace', tree: [ { path: p + '/src', name: 'src', kind: 'directory', children: [ { path: p + '/src/index.ts', name: 'index.ts', kind: 'file' }, { path: p + '/src/main.py', name: 'main.py', kind: 'file' } ] }, { path: p + '/package.json', name: 'package.json', kind: 'file' }, { path: p + '/README.md', name: 'README.md', kind: 'file' } ] }), readFile: async (p) => ({ path: p, content: ${JSON.stringify(files)}[p.replace(/^.*sample-workspace\\//,'')] || '' }), writeFile: async () => undefined, searchFiles: async () => [] },
  modelManager: { catalog: async () => ({ online: true, models: [{ name: 'qwen2.5-coder:7b' }] }), refresh: async () => ({ online: true, models: [{ name: 'qwen2.5-coder:7b' }] }) },
  git: { status: async () => ({ changes: [{ path: 'src/index.ts', status: 'modified' }] }), diff: async () => '' },
  githubAuth: { status: async () => ({ connected: false }) },
  terminal: { list: async () => [], runCommands: async () => [] },
  search: { project: async () => [] },
  packages: { list: async () => ({ items: [] }), run: async () => ({ jobId: '1' }), onEvent: () => () => {} },
  format: { document: async (r) => ({ content: r.content }) },
  lsp: { start: async () => undefined, stop: async () => undefined, request: async () => null, notify: async () => undefined, onStatus: (cb) => { setTimeout(() => cb({ language: 'typescript', status: 'ready' }), 100); return () => {} }, onDiagnostics: (cb) => { setTimeout(() => cb({ uri: 'file:///src/index.ts', diagnostics: [{ severity: 1, message: 'Type error', range: { start: { line: 5, character: 0 } } }, { severity: 2, message: 'unused variable', range: { start: { line: 1, character: 6 } } }] }), 300); return () => {} } },
  eslint: { lintFile: async () => ([{ path: 'src/index.ts', severity: 'warning', message: 'no-unused-vars (no-unused-vars)', line: 2, column: 9 }]), lintProject: async () => ([{ path: 'src/index.ts', severity: 'warning', message: 'no-unused-vars (no-unused-vars)', line: 2, column: 9 }]) },
  apiKeys: { statuses: async () => ({}), save: async () => ({}), remove: async () => ({}) },
  agent: { run: async () => ({}) }
}
`

const browser = await chromium.launch({ headless: true })
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })

async function shoot(name, fn, theme = 'dark') {
  const page = await context.newPage()
  await page.addInitScript(mockBridge)
  await page.goto('file://' + join(root, 'out', 'renderer', 'index.html'))
  await page.waitForTimeout(1200)
  if (theme === 'light') {
    await page.evaluate(() => { document.documentElement.dataset.appTheme = 'light'; document.documentElement.classList.remove('app-theme--dark') })
  }
  if (fn) await fn(page)
  await page.waitForTimeout(800)
  await page.screenshot({ path: join(outDir, name), type: 'png' })
  await page.close()
  console.log('wrote', name)
}

await shoot('welcome-empty.png', null, 'light')

await shoot('editor-problems.png', async (page) => {
  const codeBtn = page.getByRole('button', { name: /Code/i })
  await codeBtn.click()
  await page.waitForTimeout(400)
  const openFolder = page.getByRole('button', { name: /Open folder|Open Folder/i })
  if (await openFolder.count()) await openFolder.first().click()
  await page.waitForTimeout(800)
  const file = page.getByText('index.ts')
  if (await file.count()) await file.first().click()
  await page.waitForTimeout(1200)
})

await shoot('command-palette.png', async (page) => {
  const codeBtn = page.getByRole('button', { name: /Code/i })
  await codeBtn.click()
  await page.waitForTimeout(400)
  await page.keyboard.press('Control+P')
  await page.waitForTimeout(600)
})

await shoot('agent-panel.png', async (page) => {
  const btn = page.getByRole('button', { name: /Agent/i })
  await btn.click()
  await page.waitForTimeout(600)
})

await shoot('source-control.png', async (page) => {
  const btn = page.getByRole('button', { name: /Source/i })
  await btn.click()
  await page.waitForTimeout(600)
})

await shoot('settings-models.png', async (page) => {
  const btn = page.getByRole('button', { name: /Models/i })
  await btn.click()
  await page.waitForTimeout(600)
})

await browser.close()
console.log('done')
