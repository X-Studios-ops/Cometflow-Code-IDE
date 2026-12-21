/* eslint-disable no-undef */
import { chromium } from 'playwright'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const root = resolve(process.cwd())
const outDir = join(root, 'docs', 'screenshots')
mkdirSync(outDir, { recursive: true })
const diagResults = []

const fixtureDir = join(root, 'tests', 'fixtures', 'sample-workspace')
const files = {
  'src/index.ts': readFileSync(join(fixtureDir, 'index.ts'), 'utf8'),
  'src/main.py': readFileSync(join(fixtureDir, 'main.py'), 'utf8'),
  'package.json': readFileSync(join(fixtureDir, 'package.json'), 'utf8'),
  'README.md': readFileSync(join(fixtureDir, 'README.md'), 'utf8')
}

const mockBridge = `
window.cometflow = {
  platform: 'linux',
  app: { getInfo: async () => ({ name: 'Cometflow IDE', version: '1.7.0', dataPath: '/tmp/cometflow' }), openExternal: async () => undefined },
  clipboard: { writeText: async () => undefined },
  settings: { get: async () => ({ appTheme: 'dark', editorTheme: 'dark', editorFontSize: 14, editorTabSize: 2, editorWordWrap: false, editorMinimap: true, temperature: 0.7, systemPrompt: '', ollamaUrl: 'http://127.0.0.1:11434', showIgnoredFolders: false, autocompleteEnabled: true, autocompleteModel: null, autocompleteMaxChars: 4096, selectedModel: 'qwen2.5-coder:7b', githubClientId: null, sendOnEnter: true, formatOnSave: true }), save: async (s) => s },
  workspace: { load: async () => ({ threads: [], activeThreadId: null }), save: async () => undefined },
  project: {
    openDialog: async () => ({ path: '/tmp/sample-workspace', name: 'sample-workspace' }),
    open: async (p) => ({ path: p || '/tmp/sample-workspace', name: 'sample-workspace' }),
    close: async () => undefined,
    list: async (dir) => {
      const d = dir || ''
      if (d === '') return [
        { path: 'src', name: 'src', kind: 'directory' },
        { path: 'package.json', name: 'package.json', kind: 'file' },
        { path: 'README.md', name: 'README.md', kind: 'file' }
      ]
      if (d === 'src') return [
        { path: 'src/index.ts', name: 'index.ts', kind: 'file' },
        { path: 'src/main.py', name: 'main.py', kind: 'file' }
      ]
      return []
    },
    readFile: async (p) => ({ path: p, content: ${JSON.stringify(files)}[p] || '', size: (${JSON.stringify(files)}[p] || '').length }),
    writeFile: async (p, c) => ({ path: p, content: c, size: c.length }),
    searchFiles: async () => ({ files: ['src/index.ts','src/main.py','package.json','README.md'] }),
    createFile: async (parent, name) => ({ path: (parent ? parent + '/' + name : name) }),
    createFolder: async (parent, name) => ({ path: (parent ? parent + '/' + name : name) }),
    rename: async (oldPath, newName) => ({ path: oldPath.split('/').slice(0,-1).concat(newName).join('/') }),
    remove: async () => undefined
  },
  editorSession: { load: async () => ({ folderPath: null, openTabs: [], activeTab: null }), save: async () => undefined },
  modelManager: { catalog: async () => ({ online: true, models: [{ name: 'qwen2.5-coder:7b' }] }), refresh: async () => ({ online: true, models: [{ name: 'qwen2.5-coder:7b' }] }) },
  git: {
    status: async () => ({ changes: [{ path: 'src/index.ts', status: 'modified' }] }),
    snapshot: async () => ({ gitAvailable: true, gitVersion: '2.43.0', gitDownloadUrl: 'https://git-scm.com', repo: { root: '/tmp/sample-workspace', name: 'sample-workspace', branch: 'main', detached: false, unborn: false, headShort: 'abc1234', upstream: 'origin/main', ahead: 1, behind: 0, remoteName: 'origin', remoteUrl: 'https://github.com/example/sample.git', github: { owner: 'example', repo: 'sample', webUrl: 'https://github.com/example/sample' } }, changes: [{ path: 'src/index.ts', originalPath: null, kind: 'modified', staged: false, code: 'M' }], branches: [{ name: 'main', fullName: 'refs/heads/main', remote: false, current: true, upstream: 'origin/main', ahead: 1, behind: 0, gone: false, commit: 'abc1234', subject: 'Initial' }], history: [{ hash: 'abc1234', shortHash: 'abc1234', author: 'Dev', email: 'dev@example.com', date: new Date().toISOString(), parents: [], subject: 'Initial commit', files: [{ path: 'src/index.ts', originalPath: null, status: 'M' }] }], conflicted: false }),
    diff: async () => ({ path: 'src/index.ts', staged: false, diff: '@@ -1 +1 @@\\n-old\\n+new', truncated: false, binary: false }),
    onCloneProgress: () => () => {},
    stage: async () => ({ gitAvailable: true, gitVersion: '2.43.0', gitDownloadUrl: 'https://git-scm.com', repo: { root: '/tmp/sample-workspace', name: 'sample-workspace', branch: 'main', detached: false, unborn: false, headShort: 'abc1234', upstream: 'origin/main', ahead: 1, behind: 0, remoteName: 'origin', remoteUrl: 'https://github.com/example/sample.git', github: { owner: 'example', repo: 'sample', webUrl: 'https://github.com/example/sample' } }, changes: [{ path: 'src/index.ts', originalPath: null, kind: 'modified', staged: true, code: 'M' }], branches: [{ name: 'main', fullName: 'refs/heads/main', remote: false, current: true, upstream: 'origin/main', ahead: 1, behind: 0, gone: false, commit: 'abc1234', subject: 'Initial' }], history: [{ hash: 'abc1234', shortHash: 'abc1234', author: 'Dev', email: 'dev@example.com', date: new Date().toISOString(), parents: [], subject: 'Initial commit', files: [{ path: 'src/index.ts', originalPath: null, status: 'M' }] }], conflicted: false }),
    unstage: async () => ({ gitAvailable: true, gitVersion: '2.43.0', gitDownloadUrl: 'https://git-scm.com', repo: { root: '/tmp/sample-workspace', name: 'sample-workspace', branch: 'main', detached: false, unborn: false, headShort: 'abc1234', upstream: 'origin/main', ahead: 1, behind: 0, remoteName: 'origin', remoteUrl: 'https://github.com/example/sample.git', github: { owner: 'example', repo: 'sample', webUrl: 'https://github.com/example/sample' } }, changes: [{ path: 'src/index.ts', originalPath: null, kind: 'modified', staged: false, code: 'M' }], branches: [{ name: 'main', fullName: 'refs/heads/main', remote: false, current: true, upstream: 'origin/main', ahead: 1, behind: 0, gone: false, commit: 'abc1234', subject: 'Initial' }], history: [{ hash: 'abc1234', shortHash: 'abc1234', author: 'Dev', email: 'dev@example.com', date: new Date().toISOString(), parents: [], subject: 'Initial commit', files: [{ path: 'src/index.ts', originalPath: null, status: 'M' }] }], conflicted: false }),
    stageAll: async () => ({ gitAvailable: true, gitVersion: '2.43.0', gitDownloadUrl: 'https://git-scm.com', repo: { root: '/tmp/sample-workspace', name: 'sample-workspace', branch: 'main', detached: false, unborn: false, headShort: 'abc1234', upstream: 'origin/main', ahead: 1, behind: 0, remoteName: 'origin', remoteUrl: 'https://github.com/example/sample.git', github: { owner: 'example', repo: 'sample', webUrl: 'https://github.com/example/sample' } }, changes: [{ path: 'src/index.ts', originalPath: null, kind: 'modified', staged: true, code: 'M' }], branches: [{ name: 'main', fullName: 'refs/heads/main', remote: false, current: true, upstream: 'origin/main', ahead: 1, behind: 0, gone: false, commit: 'abc1234', subject: 'Initial' }], history: [{ hash: 'abc1234', shortHash: 'abc1234', author: 'Dev', email: 'dev@example.com', date: new Date().toISOString(), parents: [], subject: 'Initial commit', files: [{ path: 'src/index.ts', originalPath: null, status: 'M' }] }], conflicted: false }),
    unstageAll: async () => ({ gitAvailable: true, gitVersion: '2.43.0', gitDownloadUrl: 'https://git-scm.com', repo: { root: '/tmp/sample-workspace', name: 'sample-workspace', branch: 'main', detached: false, unborn: false, headShort: 'abc1234', upstream: 'origin/main', ahead: 1, behind: 0, remoteName: 'origin', remoteUrl: 'https://github.com/example/sample.git', github: { owner: 'example', repo: 'sample', webUrl: 'https://github.com/example/sample' } }, changes: [{ path: 'src/index.ts', originalPath: null, kind: 'modified', staged: false, code: 'M' }], branches: [{ name: 'main', fullName: 'refs/heads/main', remote: false, current: true, upstream: 'origin/main', ahead: 1, behind: 0, gone: false, commit: 'abc1234', subject: 'Initial' }], history: [{ hash: 'abc1234', shortHash: 'abc1234', author: 'Dev', email: 'dev@example.com', date: new Date().toISOString(), parents: [], subject: 'Initial commit', files: [{ path: 'src/index.ts', originalPath: null, status: 'M' }] }], conflicted: false }),
    commit: async () => ({ ok: true, message: 'Committed', conflicts: [], failure: null }),
    commitAndPush: async () => ({ ok: true, message: 'Committed and pushed', conflicts: [], failure: null }),
    push: async () => ({ ok: true, message: 'Pushed', conflicts: [], failure: null }),
    pull: async () => ({ ok: true, message: 'Pulled', conflicts: [], failure: null }),
    sync: async () => ({ ok: true, message: 'Synced', conflicts: [], failure: null }),
    fetch: async () => ({ ok: true, message: 'Fetched', conflicts: [], failure: null }),
    abortMerge: async () => ({ ok: true, message: 'Aborted', conflicts: [], failure: null }),
    createBranch: async () => ({ ok: true, message: 'Created', conflicts: [], failure: null }),
    switchBranch: async () => ({ ok: true, message: 'Switched', conflicts: [], failure: null }),
    init: async () => ({ ok: true, message: 'Initialized', conflicts: [], failure: null }),
    setRemote: async () => ({ ok: true, message: 'Remote saved', conflicts: [], failure: null }),
    chooseCloneTarget: async () => '/tmp',
    clone: async () => ({ ok: true, message: 'Cloned', path: '/tmp/sample-workspace' }),
    history: async () => [{ hash: 'abc1234', shortHash: 'abc1234', author: 'Dev', email: 'dev@example.com', date: new Date().toISOString(), parents: [], subject: 'Initial commit', files: [{ path: 'src/index.ts', originalPath: null, status: 'M' }] }]
  },
  github: {
    status: async () => ({ configured: true, configSource: 'builtin', signedIn: false, user: null, encryptionAvailable: true, deviceFlowUrl: 'https://github.com/login/device' }),
    startDevice: async () => ({ flowId: 'f1', userCode: 'ABCD-EFGH', verificationUri: 'https://github.com/login/device', expiresInSeconds: 900, intervalSeconds: 5 }),
    pollDevice: async () => ({ state: 'pending', message: null, intervalSeconds: null, user: null }),
    cancelDevice: async () => undefined,
    signOut: async () => ({ configured: true, configSource: 'builtin', signedIn: false, user: null, encryptionAvailable: true, deviceFlowUrl: 'https://github.com/login/device' })
  },
  githubAuth: { status: async () => ({ connected: false }) },
  terminal: { list: async () => [], runCommands: async () => [], create: async () => ({ ok: false, message: 'no terminal' }), write: async () => false, kill: async () => undefined, onEvent: () => () => {} },
  search: { project: async () => [] },
  packages: { list: async () => ({ items: [] }), run: async () => ({ jobId: '1' }), onEvent: () => () => {} },
  format: { document: async (r) => ({ content: r.content }) },
  lsp: { start: async () => undefined, stop: async () => undefined, request: async () => null, notify: async () => undefined, onStatus: (cb) => { setTimeout(() => cb({ language: 'typescript', status: 'ready' }), 100); return () => {} }, onDiagnostics: (cb) => { setTimeout(() => cb({ uri: 'file:///src/index.ts', diagnostics: [{ severity: 1, message: 'Type error', range: { start: { line: 5, character: 0 } } }, { severity: 2, message: 'unused variable', range: { start: { line: 1, character: 6 } } }] }), 300); return () => {} } },
  eslint: { lintFile: async () => ([{ path: 'src/index.ts', severity: 'warning', message: 'no-unused-vars (no-unused-vars)', line: 2, column: 9 }]), lintProject: async () => ([{ path: 'src/index.ts', severity: 'warning', message: 'no-unused-vars (no-unused-vars)', line: 2, column: 9 }]) },
  apiKeys: { statuses: async () => ({}), save: async () => ({}), remove: async () => ({}) },
  agent: { run: async () => ({}), cancel: async () => undefined, apply: async () => ({ filesChanged: 1, additions: 1, deletions: 0, files: ['src/index.ts'] }), undo: async () => undefined, onEvent: () => () => {} }
}
`

const browser = await chromium.launch({ headless: true })
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })

async function shoot(name, fn, theme = 'dark') {
  const page = await context.newPage()
  const consoleMessages = []
  page.on('console', (msg) => consoleMessages.push(`[${msg.type()}] ${msg.text()}`))
  page.on('pageerror', (err) => consoleMessages.push(`[pageerror] ${err.message}`))
  await page.addInitScript(mockBridge)
  await page.goto('file://' + join(root, 'out', 'renderer', 'index.html'))
  await page.waitForTimeout(2000)
  const state = await page.evaluate(() => ({
    rootHtmlLength: document.getElementById('root')?.innerHTML?.length ?? -1,
    rootChildCount: document.getElementById('root')?.childElementCount ?? -1,
    appShell: !!document.querySelector('.app'),
    splash: !!document.querySelector('.splash'),
    bodyText: (document.body?.innerText || '').slice(0, 300)
  }))
  console.log('DIAG', name, JSON.stringify(state))
  console.log('CONSOLE', name, JSON.stringify(consoleMessages))
  diagResults.push({ name, state, consoleMessages })
  if (theme === 'light') {
    await page.evaluate(() => { document.documentElement.dataset.appTheme = 'light'; document.documentElement.classList.remove('app-theme--dark') })
  }
  if (fn) {
    try { await fn(page) } catch (e) { console.log('interaction failed for', name, e.message) }
  }
  await page.waitForTimeout(1000)
  await page.screenshot({ path: join(outDir, name), type: 'png' })
  await page.close()
  console.log('wrote', name)
}

// 1. welcome/empty state (light theme)
await shoot('welcome-empty.png', null, 'light')

// 2. editor with problems
await shoot('editor-problems.png', async (page) => {
  const codeBtn = page.locator('button', { hasText: 'Code' })
  await codeBtn.click()
  await page.waitForTimeout(500)
  const openFolder = page.locator('button', { hasText: 'Open Folder' })
  await openFolder.first().click()
  await page.waitForTimeout(1200)
  const file = page.getByText('index.ts')
  if (await file.count()) await file.first().click()
  await page.waitForTimeout(1200)
  // open problems panel via command palette
  await page.keyboard.press('Control+Shift+P')
  await page.waitForTimeout(400)
  await page.keyboard.type('Toggle Problems Panel')
  await page.waitForTimeout(300)
  await page.keyboard.press('Enter')
  await page.waitForTimeout(800)
  // hover
  await page.mouse.move(720, 420)
  await page.waitForTimeout(600)
})

// 3. command palette
await shoot('command-palette.png', async (page) => {
  const codeBtn = page.locator('button', { hasText: 'Code' })
  await codeBtn.click()
  await page.waitForTimeout(500)
  const openFolder = page.locator('button', { hasText: 'Open Folder' })
  await openFolder.first().click()
  await page.waitForTimeout(1200)
  await page.keyboard.press('Control+Shift+P')
  await page.waitForTimeout(600)
})

// 4. agent panel
await shoot('agent-panel.png', async (page) => {
  const codeBtn = page.locator('button', { hasText: 'Code' })
  await codeBtn.click()
  await page.waitForTimeout(500)
  const openFolder = page.locator('button', { hasText: 'Open Folder' })
  await openFolder.first().click()
  await page.waitForTimeout(1200)
  const agentBtn = page.locator('button', { hasText: 'Agent' })
  await agentBtn.click()
  await page.waitForTimeout(800)
})

// 5. source control
await shoot('source-control.png', async (page) => {
  const codeBtn = page.locator('button', { hasText: 'Code' })
  await codeBtn.click()
  await page.waitForTimeout(500)
  const openFolder = page.locator('button', { hasText: 'Open Folder' })
  await openFolder.first().click()
  await page.waitForTimeout(1200)
  const srcBtn = page.locator('button', { hasText: 'Source' })
  await srcBtn.click()
  await page.waitForTimeout(1200)
})

// 6. settings/model picker
await shoot('settings-models.png', async (page) => {
  const modelsBtn = page.locator('button', { hasText: 'Models' })
  await modelsBtn.click()
  await page.waitForTimeout(1200)
})

writeFileSync(join(outDir, 'diagnostic.json'), JSON.stringify(diagResults, null, 2))
await browser.close()
console.log('done')
