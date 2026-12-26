/* eslint-disable no-undef */
import { chromium } from 'playwright'
import { createServer } from 'node:http'
import { execSync } from 'node:child_process'
import { mkdirSync, readFileSync } from 'node:fs'
import { join, resolve, extname } from 'node:path'
import { blankCheck } from './png-check.mjs'

const root = resolve(process.cwd())
const outDir = join(root, 'docs', 'screenshots')
mkdirSync(outDir, { recursive: true })

const mockBridge = readFileSync(join(root, 'scripts', 'mock-bridge.js'), 'utf8')

// Real tool detection from this machine, with the same commands as ToolsService.
function detectMachineTools() {
  const check = (name, command, installHint) => {
    try {
      const output = execSync(`${command} 2>&1`, { encoding: 'utf8', timeout: 5000, windowsHide: true })
      return { name, available: true, version: output.trim().split(/\r?\n/)[0] || null, installHint }
    } catch {
      return { name, available: false, version: null, installHint }
    }
  }
  return [
    check('Docker', 'docker --version', 'Install Docker Desktop.'),
    check('Docker Compose', 'docker compose version', 'Install Docker Desktop.'),
    check('WSL', 'wsl --version', 'Enable WSL in Windows features.'),
    check('SSH', 'ssh -V', 'Install OpenSSH client.'),
    check('SFTP', 'sftp -V', 'Install OpenSSH client.')
  ]
}

const fixture = {
  tools: detectMachineTools(),
  files: {
    '.cometflow/mcp.json': JSON.stringify({
      servers: [
        {
          name: 'files',
          transport: 'stdio',
          command: 'npx',
          args: ['-y', '@modelcontextprotocol/server-filesystem', '.']
        }
      ]
    }, null, 2),
    '.cometflow/agents.json': JSON.stringify({
      agents: [
        {
          name: 'Code Reviewer',
          description: 'Reviews changes for bugs and missing tests.',
          systemPrompt: 'Review the change, list risks first, and suggest a fix for each one.',
          model: 'qwen2.5-coder:7b',
          allowedTools: ['read_file', 'search']
        }
      ]
    }, null, 2)
  },
  specDraft: [
    '# Goal',
    'Add a dark mode toggle to settings.',
    '',
    '## Steps',
    '1. Add a theme field to settings.',
    '2. Show a toggle in the dialog.',
    '3. Apply the theme on startup.',
    '4. Add tests for the setting.'
  ].join('\n'),
  inlineEditResult: [
    'const value: number = 0',
    '',
    '  return `Welcome, ${name}`'
  ].join('\n'),
  terminalOutputs: {
    'npm test': [
      'PASS  src/utils.test.ts',
      '  ✓ formats a greeting (4 ms)',
      '  ✓ handles empty input (2 ms)',
      '',
      'Test Suites: 1 passed, 1 total',
      'Tests:       2 passed, 2 total',
      'Time:        0.812 s'
    ].join('\n'),
    'git status': [
      'On branch main',
      "Your branch is ahead of 'origin/main' by 1 commit.",
      '',
      'Changes not staged for commit:',
      '  modified:   src/index.ts',
      '',
      'no changes added to commit'
    ].join('\n')
  }
}
console.log(
  'Machine tools for tools.png:',
  fixture.tools.map((tool) => `${tool.name}=${tool.available ? tool.version : 'missing'}`).join('; ')
)

const rendererDir = join(root, 'out', 'renderer')
const server = createServer((req, res) => {
  const urlPath = decodeURIComponent((req.url || '/').split('?')[0])
  const filePath = join(rendererDir, urlPath === '/' ? 'index.html' : urlPath)
  if (!filePath.startsWith(rendererDir)) { res.statusCode = 403; res.end('forbidden'); return }
  try {
    const data = readFileSync(filePath)
    const ext = extname(filePath).toLowerCase()
    const types = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.map': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.json': 'application/json' }
    res.setHeader('Content-Type', types[ext] || 'application/octet-stream')
    res.end(data)
  } catch {
    res.statusCode = 404
    res.end('not found')
  }
})
await new Promise((resolveListen) => server.listen(4173, '127.0.0.1', resolveListen))

const browser = await chromium.launch({ headless: true })
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })

const buffers = []

async function shoot(name, fn, theme, landmarks, shootSelector, extraInit) {
  const page = await context.newPage()
  const consoleMessages = []
  page.on('console', (msg) => consoleMessages.push('[' + msg.type() + '] ' + msg.text()))
  page.on('pageerror', (err) => consoleMessages.push('[pageerror] ' + err.message))
  await page.addInitScript((fixtures) => {
    window.__screenshotFixtures = fixtures
  }, fixture)
  await page.addInitScript(mockBridge)
  if (extraInit) await page.addInitScript(extraInit)
  await page.goto('http://127.0.0.1:4173/index.html')
  await page.waitForSelector('#root', { timeout: 10000 })
  await page.waitForTimeout(1500)

  const errors = consoleMessages.filter((m) => m.startsWith('[error]') || m.startsWith('[pageerror]'))
  if (errors.length) throw new Error('Console errors for ' + name + ': ' + errors.join(' | '))

  const rootCount = await page.evaluate(() => document.getElementById('root')?.childElementCount ?? 0)
  if (rootCount === 0) throw new Error('Root is empty for ' + name)

  if (theme === 'light') {
    await page.evaluate(() => {
      document.documentElement.dataset.appTheme = 'light'
      document.documentElement.classList.remove('app-theme--dark')
    })
    await page.waitForTimeout(300)
  }

  if (fn) await fn(page)

  await page.evaluate(() => window.scrollTo(0, 0))
  for (const selector of (landmarks || [])) {
    await page.waitForSelector(selector, { timeout: 10000 })
  }
  await page.waitForTimeout(1000)

  let buffer
  if (shootSelector) {
    const el = page.locator(shootSelector).first()
    await el.scrollIntoViewIfNeeded()
    await page.waitForTimeout(300)
    buffer = await el.screenshot({ path: join(outDir, name), type: 'png' })
  } else {
    buffer = await page.screenshot({ path: join(outDir, name), type: 'png' })
  }
  const info = blankCheck(buffer)
  console.log('wrote', name, 'distinct=', info.distinct, 'nonBgShare=', info.share.toFixed(4))
  buffers.push({ name, buffer })
  await page.close()
}

async function openCodeFolder(page) {
  await page.locator('.activity-bar__item', { hasText: 'Code' }).click()
  const openFolder = page.locator('button', { hasText: 'Open Folder' })
  if (await openFolder.count()) await openFolder.first().click().catch(() => undefined)
  await page.waitForSelector('text=package.json', { timeout: 10000 })
}

// 1. welcome-empty.png (light theme)
await shoot('welcome-empty.png', null, 'light', ['.empty-state'], null, () => { try { window.localStorage.setItem('cometflow.onboarding.checklist.v1', JSON.stringify({ completed: [], dismissed: true })) } catch { /* ignore */ } })

// 1b. onboarding-checklist.png (light theme)
await shoot('onboarding-checklist.png', null, 'light', ['.empty-state'], null, () => { try { window.localStorage.removeItem('cometflow.onboarding.checklist.v1') } catch { /* ignore */ } })

// 1c. empty-states.png (light theme)
await shoot('empty-states.png', async (page) => {
  await page.locator('.activity-bar__item', { hasText: 'Code' }).click()
  await page.waitForTimeout(800)
  const closeFolder = page.locator('button[aria-label="Close folder"]')
  if (await closeFolder.count()) await closeFolder.first().click().catch(() => undefined)
  await page.waitForTimeout(500)
  await page.waitForSelector('.empty-state-panel', { timeout: 10000 })
}, 'light', ['.empty-state-panel'])

// 2. editor-problems.png (dark theme)
await shoot('editor-problems.png', async (page) => {
  await page.locator('.activity-bar__item', { hasText: 'Code' }).click()
  const openFolder = page.locator('button', { hasText: 'Open Folder' })
  if (await openFolder.count()) await openFolder.first().click().catch(() => undefined)
  await page.waitForSelector('text=src', { timeout: 10000 })
  const srcDir = page.getByText('src', { exact: true })
  if (await srcDir.count()) await srcDir.first().click()
  await page.waitForSelector('text=index.ts', { timeout: 10000 })
  const fileEntry = page.getByText('index.ts', { exact: false })
  if (await fileEntry.count()) await fileEntry.first().click()
  await page.waitForTimeout(600)
  await page.keyboard.press('Control+Shift+P')
  await page.waitForSelector('.quick-pick', { timeout: 10000 })
  await page.keyboard.type('Toggle Problems Panel')
  await page.waitForTimeout(300)
  await page.keyboard.press('Enter')
  await page.waitForSelector('.problems', { timeout: 10000 })
  await page.mouse.move(720, 420)
  await page.waitForTimeout(600)
}, 'dark', ['.problems'])

// 3. command-palette.png (dark theme)
await shoot('command-palette.png', async (page) => {
  await page.locator('.activity-bar__item', { hasText: 'Code' }).click()
  const openFolder = page.locator('button', { hasText: 'Open Folder' })
  if (await openFolder.count()) await openFolder.first().click().catch(() => undefined)
  await page.waitForSelector('text=package.json', { timeout: 10000 })
  await page.keyboard.press('Control+Shift+P')
  await page.waitForSelector('.quick-pick', { timeout: 10000 })
  await page.keyboard.type('Open File')
  await page.waitForTimeout(300)
}, 'dark', ['.quick-pick'])

// 4. agent-panel.png (dark theme)
await shoot('agent-panel.png', async (page) => {
  await page.locator('.activity-bar__item', { hasText: 'Agent' }).click()
  await page.waitForSelector('.agent-panel', { timeout: 10000 })
}, 'dark', ['.agent-panel'])

// 4b. agent-tool-call.png (light theme)
await shoot('agent-tool-call.png', async (page) => {
  await openCodeFolder(page)
  await page.locator('.activity-bar__item', { hasText: 'Agent' }).click()
  await page.waitForSelector('.agent-panel', { timeout: 10000 })
  await page.locator('#agent-prompt').fill('Read src/index.ts')
  await page.locator('button', { hasText: 'Run agent' }).click()
  await page.waitForSelector('[aria-label="Permission request"]', { timeout: 10000 })
  await page.locator('[aria-label="Permission request"] button', { hasText: 'Allow' }).click()
  await page.waitForSelector('.agent-panel__done', { timeout: 10000 })
}, 'light', ['.agent-panel', '.agent-panel__done'])

// 5. source-control.png (dark theme)
await shoot('source-control.png', async (page) => {
  await page.locator('.activity-bar__item', { hasText: 'Source' }).click()
  const openFolder = page.locator('button', { hasText: 'Open Folder' })
  if (await openFolder.count()) await openFolder.first().click().catch(() => undefined)
  await page.waitForSelector('.git-section', { timeout: 10000 })
  await page.mouse.move(720, 420)
  await page.waitForTimeout(600)
}, 'dark', ['.git-section'])

// 4c. model-picker-free.png (light theme)
await shoot('model-picker-free.png', async (page) => {
  await page.locator('.sidebar-toggle').click()
  await page.waitForSelector('.model-picker', { timeout: 10000 })
  await page.locator('.model-picker__trigger').click()
  await page.waitForSelector('.model-tier-badge', { timeout: 10000 })
  await page.locator('.model-tier-badge').first().scrollIntoViewIfNeeded()
  await page.waitForTimeout(300)
}, 'light', ['.model-picker', '.model-picker__popover', '.model-tier-badge'], '.model-picker__popover')

// 6. settings-models.png (light theme)
await shoot('settings-models.png', async (page) => {
  await page.locator('.activity-bar__item', { hasText: 'Models' }).click()
  await page.waitForSelector('.models-row--selected', { timeout: 10000 })
  await page.waitForSelector('.models-card .models-badge', { timeout: 10000 })
  if ((await page.locator('text=Ollama is not running').count()) > 0) {
    throw new Error('settings-models: must not lead with the Ollama error')
  }
  const rows = await page.locator('.models-row').count()
  if (rows < 3) throw new Error('settings-models: expected at least 3 installed models, found ' + rows)
  const selectedText = await page.locator('.models-row--selected').innerText()
  if (!selectedText.includes('In use')) throw new Error('settings-models: selected model is missing the In use badge')
  const badges = await page.locator('.models-card .models-badge').allInnerTexts()
  if (!badges.some((text) => /comfortable|tight|too heavy|needs more ram/i.test(text))) {
    throw new Error('settings-models: hardware fit badges are missing')
  }
}, 'light', ['.models-view', '.models-row--selected', '.models-card'])

// 6b. best-model-card.png (light theme)
await shoot('best-model-card.png', async (page) => {
  await page.locator('.activity-bar__item', { hasText: 'Models' }).click()
  await page.waitForSelector('.models-best__card', { timeout: 10000 })
  const text = await page.locator('.models-best__card').innerText()
  if (!/best for your device/i.test(text)) throw new Error('best-model-card: heading is missing')
  if (!/use this model/i.test(text)) throw new Error('best-model-card: Use this model button is missing')
}, 'light', ['.models-best', '.models-best__card'], '.models-best')

// 7. tools.png (light theme)
await shoot('tools.png', async (page) => {
  await page.locator('.activity-bar__item', { hasText: 'Tools' }).click()
  await page.waitForSelector('.tools-panel .tools-panel__row', { timeout: 10000 })
  const rows = await page.locator('.tools-panel .tools-panel__row').allInnerTexts()
  if (rows.length < 5) throw new Error('tools: expected 5 detected tools, found ' + rows.length)
  if (!rows.some((text) => /\d+\.\d+/.test(text))) {
    throw new Error('tools: no real versions were detected on this machine')
  }
  for (const row of rows) {
    if (/not installed/i.test(row) && !/install|enable/i.test(row)) {
      throw new Error('tools: a missing tool has no install hint: ' + row)
    }
  }
  if (fixture.tools.some((tool) => !tool.available) && !rows.some((row) => /not installed/i.test(row))) {
    throw new Error('tools: detected missing tools are not shown as Not installed')
  }
}, 'light', ['.tools-panel', '.tools-panel .tools-panel__row'])

// 8. security.png (light theme)
await shoot('security.png', async (page) => {
  await page.locator('.activity-bar__item', { hasText: 'Sec' }).click()
  await page.waitForSelector('.panel', { timeout: 10000 })
}, 'light', ['.panel'])

// 9. time-machine.png (light theme)
await shoot('time-machine.png', async (page) => {
  await page.locator('.activity-bar__item', { hasText: 'Time' }).click()
  await page.waitForSelector('.time-machine__row', { timeout: 10000 })
  await page.locator('.time-machine__row').first().click()
  await page.waitForSelector('button:has-text("Restore selected")', { timeout: 10000 })
}, 'light', ['.panel button:has-text("Restore selected")'])

// 10. visualizer.png (light theme)
await shoot('visualizer.png', async (page) => {
  await page.locator('.activity-bar__item', { hasText: 'Graph' }).click()
  await page.waitForSelector('.panel svg text', { timeout: 10000 })
  await page.waitForTimeout(500)
  const nodes = await page.locator('.panel svg g').count()
  if (nodes < 4) throw new Error('visualizer: expected at least 4 nodes, found ' + nodes)
  }, 'light', ['.panel svg text'], '.panel')

// 11. markdown-preview.png (light theme)
await shoot('markdown-preview.png', async (page) => {
  await page.locator('.activity-bar__item', { hasText: 'Code' }).click()
  const openFolder = page.locator('button', { hasText: 'Open Folder' })
  if (await openFolder.count()) await openFolder.first().click().catch(() => undefined)
  await page.waitForSelector('text=README.md', { timeout: 10000 })
  const fileEntry = page.getByText('README.md', { exact: true })
  if (await fileEntry.count()) await fileEntry.first().click()
  await page.waitForSelector('.editor-breadcrumbs button:has-text("Preview")', { timeout: 10000 })
  await page.locator('.editor-breadcrumbs button', { hasText: 'Preview' }).first().click()
  await page.waitForSelector('.markdown-preview h1', { timeout: 10000 })
  for (const selector of [
    '.markdown-preview h2',
    '.markdown-preview ul li',
    '.markdown-preview table td',
    '.markdown-preview pre code'
  ]) {
    if ((await page.locator(selector).count()) === 0) {
      throw new Error('markdown-preview: missing ' + selector)
    }
  }
}, 'light', ['.markdown-preview h1', '.markdown-preview table', '.markdown-preview pre'])

// 12. notebook-viewer.png (light theme)
await shoot('notebook-viewer.png', async (page) => {
  await page.locator('.activity-bar__item', { hasText: 'Code' }).click()
  const openFolder = page.locator('button', { hasText: 'Open Folder' })
  if (await openFolder.count()) await openFolder.first().click().catch(() => undefined)
  await page.waitForSelector('text=notebook.ipynb', { timeout: 10000 })
  const fileEntry = page.getByText('notebook.ipynb', { exact: true })
  if (await fileEntry.count()) await fileEntry.first().click()
  await page.waitForSelector('.notebook-viewer .notebook-cell', { timeout: 10000 })
  const cellCount = await page.locator('.notebook-viewer .notebook-cell').count()
  const outputCount = await page.locator('.notebook-viewer .notebook-output').count()
  if (cellCount !== 2) throw new Error('notebook-viewer: expected 2 cells, found ' + cellCount)
  if (outputCount !== 1) throw new Error('notebook-viewer: expected 1 output, found ' + outputCount)
}, 'light', ['.notebook-viewer .notebook-cell', '.notebook-viewer .notebook-output'])

// 13. workflow-canvas.png (light theme)
await shoot('workflow-canvas.png', async (page) => {
  await page.locator('.activity-bar__item', { hasText: 'Flow' }).click()
  await page.waitForSelector('.panel svg text', { timeout: 10000 })
  await page.waitForTimeout(500)
  const nodeCount = await page.locator('.panel .wf-node').count()
  const edgeCount = await page.locator('.panel .wf-edge').count()
  if (nodeCount !== 3) throw new Error('workflow-canvas: expected 3 .wf-node boxes, found ' + nodeCount)
  if (edgeCount < 2) throw new Error('workflow-canvas: expected at least 2 edge paths, found ' + edgeCount)
}, 'light', ['.panel svg text'], '.panel')


// 13a. multi-agent.png (light theme)
await shoot('multi-agent.png', async (page) => {
  await page.locator('.activity-bar__item', { hasText: 'Multi' }).click()
  await page.waitForSelector('.multi-agent-panel', { timeout: 10000 })
}, 'light', ['.multi-agent-panel'])

// 13a2. codebase.png (light theme)
await shoot('codebase.png', async (page) => {
  await page.locator('.activity-bar__item', { hasText: 'Index' }).click()
  await page.waitForSelector('.codebase-panel', { timeout: 10000 })
}, 'light', ['.codebase-panel'])

// 13a3. debug.png (light theme)
await shoot('debug.png', async (page) => {
  await page.locator('.activity-bar__item', { hasText: 'Debug' }).click()
  await page.waitForSelector('.debug-panel', { timeout: 10000 })
}, 'light', ['.debug-panel'])

// 13b. preview-desktop.png (light theme)
await shoot('preview-desktop.png', async (page) => {
  await page.locator('.activity-bar__item', { hasText: 'Preview' }).click()
  await page.waitForSelector('.preview-panel', { timeout: 10000 })
  const startBtn0 = page.locator('.preview-panel .ds-btn', { hasText: /Start preview|Reopen last preview/ })
  if (await startBtn0.count()) await startBtn0.first().click()
  await page.waitForTimeout(2500)
}, 'light', ['.preview-panel', '.preview-panel__frame'], '.preview-panel')

// 13c. preview-mobile.png (light theme)
await shoot('preview-mobile.png', async (page) => {
  await page.locator('.activity-bar__item', { hasText: 'Preview' }).click()
  await page.waitForSelector('.preview-panel', { timeout: 10000 })
  const startBtn1 = page.locator('.preview-panel .ds-btn', { hasText: /Start preview|Reopen last preview/ })
  if (await startBtn1.count()) await startBtn1.first().click()
  await page.waitForTimeout(1500)
  await page.locator('.preview-panel .ds-btn', { hasText: 'Mobile' }).click()
  await page.waitForTimeout(1000)
}, 'light', ['.preview-panel', '.preview-panel__frame'], '.preview-panel')

// 13c2. preview-tablet.png (light theme)
await shoot('preview-tablet.png', async (page) => {
  await page.locator('.activity-bar__item', { hasText: 'Preview' }).click()
  await page.waitForSelector('.preview-panel', { timeout: 10000 })
  const startBtn2 = page.locator('.preview-panel .ds-btn', { hasText: /Start preview|Reopen last preview/ })
  if (await startBtn2.count()) await startBtn2.first().click()
  await page.waitForTimeout(1500)
  await page.locator('.preview-panel .ds-btn', { hasText: 'Tablet' }).click()
  await page.waitForTimeout(1000)
}, 'light', ['.preview-panel', '.preview-panel__frame'], '.preview-panel')

// 13d. preview-console.png (light theme)
await shoot('preview-console.png', async (page) => {
  await page.locator('.activity-bar__item', { hasText: 'Preview' }).click()
  await page.waitForSelector('.preview-panel', { timeout: 10000 })
  const startBtn3 = page.locator('.preview-panel .ds-btn', { hasText: /Start preview|Reopen last preview/ })
  if (await startBtn3.count()) await startBtn3.first().click()
  await page.waitForTimeout(2500)
  const header = page.locator('.preview-panel__console-header')
  if (await header.count()) await header.first().click()
  await page.waitForTimeout(500)
}, 'light', ['.preview-panel__console-body'], '.preview-panel')

// 13e. preview-markdown.png (light theme): Markdown preview rendered in the Preview panel
await shoot('preview-markdown.png', async (page) => {
  await page.locator('.activity-bar__item', { hasText: 'Preview' }).click()
  await page.waitForSelector('.preview-panel', { timeout: 10000 })
  const select = page.locator('.preview-panel__markdown-picker select')
  await page.waitForSelector('.preview-panel__markdown-picker select', { timeout: 10000 })
  if (await select.count()) await select.first().selectOption('README.md')
  await page.waitForSelector('.preview-panel__markdown .markdown-preview h1', { timeout: 10000 })
}, 'light', ['.preview-panel', '.preview-panel__markdown .markdown-preview'])

// 14. narrow-layout.png (light theme, 900px width)
const narrowContext = await browser.newContext({ viewport: { width: 900, height: 900 }, deviceScaleFactor: 2 })
{
  const page = await narrowContext.newPage()
  const consoleMessages = []
  page.on('console', (msg) => consoleMessages.push('[' + msg.type() + '] ' + msg.text()))
  page.on('pageerror', (err) => consoleMessages.push('[pageerror] ' + err.message))
  await page.addInitScript((fixtures) => { window.__screenshotFixtures = fixtures }, fixture)
  await page.addInitScript(mockBridge)
  await page.goto('http://127.0.0.1:4173/index.html')
  await page.waitForSelector('#root', { timeout: 10000 })
  await page.waitForTimeout(1500)
  await page.evaluate(() => { document.documentElement.dataset.appTheme = 'light' })
  await page.waitForTimeout(300)
  const buffer = await page.screenshot({ path: join(outDir, 'narrow-layout.png'), type: 'png' })
  const info = blankCheck(buffer)
  console.log('wrote', 'narrow-layout.png', 'distinct=', info.distinct, 'nonBgShare=', info.share.toFixed(4))
  buffers.push({ name: 'narrow-layout.png', buffer })
  await page.close()
}
await narrowContext.close()

// 14b. preview-narrow.png (light theme, 900px width)
const previewNarrowContext = await browser.newContext({ viewport: { width: 900, height: 900 }, deviceScaleFactor: 2 })
{
  const page = await previewNarrowContext.newPage()
  const consoleMessages = []
  page.on('console', (msg) => consoleMessages.push('[' + msg.type() + '] ' + msg.text()))
  page.on('pageerror', (err) => consoleMessages.push('[pageerror] ' + err.message))
  await page.addInitScript((fixtures) => { window.__screenshotFixtures = fixtures }, fixture)
  await page.addInitScript(mockBridge)
  await page.goto('http://127.0.0.1:4173/index.html')
  await page.waitForSelector('#root', { timeout: 10000 })
  await page.waitForTimeout(1500)
  await page.evaluate(() => { document.documentElement.dataset.appTheme = 'light' })
  await page.waitForTimeout(300)
  await page.locator('.activity-bar__item', { hasText: 'Preview' }).click()
  await page.waitForSelector('.preview-panel', { timeout: 10000 })
  const startBtnNarrow = page.locator('.preview-panel .ds-btn', { hasText: /Start preview|Reopen last preview/ })
  if (await startBtnNarrow.count()) await startBtnNarrow.first().click()
  await page.waitForTimeout(2500)
  const buffer = await page.screenshot({ path: join(outDir, 'narrow-layout.png'), type: 'png' })
  const info = blankCheck(buffer)
  console.log('wrote', 'preview-narrow.png', 'distinct=', info.distinct, 'nonBgShare=', info.share.toFixed(4))
  buffers.push({ name: 'preview-narrow.png', buffer })
  await page.close()
}
await previewNarrowContext.close()

// 15. ai-coding.png (light theme)
await shoot('ai-coding.png', async (page) => {
  await page.locator('.activity-bar__item', { hasText: 'AI' }).click()
  await page.waitForSelector('.ds-panel', { timeout: 10000 })
}, 'light', ['.ds-panel'])

// 16. data-tools.png (light theme)
await shoot('data-tools.png', async (page) => {
  await page.locator('.activity-bar__item', { hasText: 'Data' }).click()
  await page.waitForSelector('.ds-panel', { timeout: 10000 })
}, 'light', ['.ds-panel'])

// 17. api-client.png (light theme)
await shoot('api-client.png', async (page) => {
  await page.locator('.activity-bar__item', { hasText: 'API' }).click()
  await page.waitForSelector('.ds-panel', { timeout: 10000 })
}, 'light', ['.ds-panel'])

// 18. extensions.png (light theme)
await shoot('extensions.png', async (page) => {
  await page.locator('.activity-bar__item', { hasText: 'Exts' }).click()
  await page.waitForSelector('.ds-panel', { timeout: 10000 })
}, 'light', ['.ds-panel'])

// 19. remote-tools.png (light theme)
await shoot('remote-tools.png', async (page) => {
  await page.locator('.activity-bar__item', { hasText: 'Remote' }).click()
  await page.waitForSelector('.ds-panel', { timeout: 10000 })
}, 'light', ['.ds-panel'])

// 20. testing.png (light theme)
await shoot('testing.png', async (page) => {
  await page.locator('.activity-bar__item', { hasText: 'Test' }).click()
  await page.waitForSelector('.ds-panel', { timeout: 10000 })
}, 'light', ['.ds-panel'])

// 21. spec-panel.png (light theme)
await shoot('spec-panel.png', async (page) => {
  page.on('dialog', (dialog) => dialog.accept())
  await openCodeFolder(page)
  await page.locator('.activity-bar__item', { hasText: 'Agent' }).click()
  await page.waitForSelector('.agent-panel', { timeout: 10000 })
  await page.getByRole('button', { name: 'Spec', exact: true }).click()
  await page.waitForSelector('[aria-label="Spec mode"]', { timeout: 10000 })
  await page.locator('#spec-task').fill('Add a dark mode toggle to the settings dialog')
  await page.locator('[aria-label="Spec mode"] button', { hasText: 'Draft spec' }).click()
  await page.waitForFunction(() => {
    const el = document.querySelector('textarea[aria-label="Spec markdown"]')
    return Boolean(el && el.value.length > 0)
  }, { timeout: 10000 })
  // Stop mid-stream, then retry to finish the draft.
  const stopButton = page.locator('[aria-label="Spec mode"] button', { hasText: 'Stop' })
  if (await stopButton.count()) await stopButton.first().click()
  await page.waitForTimeout(200)
  const retryButton = page.locator('[aria-label="Spec mode"] button', { hasText: 'Retry' })
  if (await retryButton.count()) await retryButton.first().click()
  await page.waitForFunction(() => {
    const el = document.querySelector('textarea[aria-label="Spec markdown"]')
    return Boolean(el && el.value.includes('# Goal') && el.value.includes('\n1.'))
  }, { timeout: 10000 })
  // Write the draft to docs/specs/<slug>.md after one confirm.
  await page.locator('[aria-label="Spec mode"] button', { hasText: 'Approve and save' }).click()
  await page.waitForFunction(() => {
    const el = document.querySelector('.ds-notice--success')
    return Boolean(el && /Saved to docs\/specs\//.test(el.textContent || ''))
  }, { timeout: 10000 })
  const savedPath = await page.locator('.ds-notice--success').innerText()
  const match = savedPath.match(/docs\/specs\/[^\s]+\.md/)
  if (!match) throw new Error('spec-panel: saved path is missing')
  const exists = await page.evaluate(async (p) => {
    try {
      const result = await window.cometflow.project.readFile(p)
      return Boolean(result && result.content && result.content.includes('# Goal'))
    } catch {
      return false
    }
  }, match[0])
  if (!exists) throw new Error('spec-panel: saved spec file does not exist')
}, 'light', ['.agent-panel', '[aria-label="Spec mode"]', 'textarea[aria-label="Spec markdown"]'])

// 22. mcp-tools.png (light theme)
await shoot('mcp-tools.png', async (page) => {
  await openCodeFolder(page)
  await page.locator('.activity-bar__item', { hasText: 'Agent' }).click()
  await page.waitForSelector('.agent-panel', { timeout: 10000 })
  await page.getByRole('button', { name: 'MCP', exact: true }).click()
  await page.waitForSelector('[aria-label="MCP tools"]', { timeout: 10000 })
  await page.waitForSelector('.mcp-server__state--ready', { timeout: 10000 })
  await page.waitForFunction(() => document.querySelectorAll('.mcp-tools__item').length >= 2, { timeout: 10000 })
  const server = await page.locator('.mcp-server').first().innerText()
  if (!server.includes('files')) throw new Error('mcp-tools: configured server is missing')
}, 'light', ['.agent-panel', '[aria-label="MCP tools"]', '.mcp-tools__item'])

// 23. custom-agents.png (light theme)
await shoot('custom-agents.png', async (page) => {
  await openCodeFolder(page)
  await page.locator('.activity-bar__item', { hasText: 'Agent' }).click()
  await page.waitForSelector('.agent-panel', { timeout: 10000 })
  await page.getByRole('button', { name: 'Agents', exact: true }).click()
  await page.waitForSelector('[aria-label="Custom agents"]', { timeout: 10000 })
  await page.waitForSelector('[aria-label="Custom agents"] .ds-list__item', { timeout: 10000 })
  const panel = await page.locator('[aria-label="Custom agents"]').innerText()
  if (!panel.includes('Built-in')) throw new Error('custom-agents: built-in agent is missing')
  if (!panel.includes('Code Reviewer')) throw new Error('custom-agents: custom agent is missing')
}, 'light', ['.agent-panel', '[aria-label="Custom agents"]', '[aria-label="Custom agents"] .ds-list__item'])

// 24. inline-edit.png (light theme)
await shoot('inline-edit.png', async (page) => {
  await openCodeFolder(page)
  const srcDir = page.getByText('src', { exact: true })
  if (await srcDir.count()) await srcDir.first().click()
  await page.waitForSelector('text=index.ts', { timeout: 10000 })
  const fileEntry = page.getByText('index.ts', { exact: false })
  if (await fileEntry.count()) await fileEntry.first().click()
  await page.waitForSelector('.monaco-editor .view-lines', { timeout: 10000 })
  await page.waitForTimeout(800)
  await page.locator('.monaco-editor .view-lines').first().click()
  await page.keyboard.press('Control+A')
  await page.waitForTimeout(300)
  await page.keyboard.press('Control+K')
  await page.waitForSelector('[aria-label="Inline edit"]', { timeout: 10000 })
  await page.locator('input[aria-label="Inline edit instruction"]').fill('Use a template literal and add a welcome prefix')
  await page.locator('[aria-label="Inline edit"] button', { hasText: 'Apply' }).click()
  await page.waitForSelector('[aria-label="Inline edit"] pre', { timeout: 10000 })
  const result = await page.locator('[aria-label="Inline edit"] pre').first().innerText()
  if (!result.includes('Welcome')) throw new Error('inline-edit: model result is missing')
}, 'light', ['.monaco-editor', '[aria-label="Inline edit"]', '[aria-label="Inline edit"] pre'])

// 25. terminal-split.png (light theme)
await shoot('terminal-split.png', async (page) => {
  await openCodeFolder(page)
  await page.keyboard.press('Control+Shift+P')
  await page.waitForSelector('.quick-pick', { timeout: 10000 })
  await page.keyboard.type('Toggle Terminal')
  await page.waitForTimeout(300)
  await page.keyboard.press('Enter')
  await page.waitForSelector('.terminal-panel', { timeout: 10000 })
  await page.waitForSelector('input[aria-label="Terminal command"]', { timeout: 10000 })
  await page.locator('input[aria-label="Terminal command"]').fill('npm test')
  await page.locator('input[aria-label="Terminal command"]').press('Enter')
  await page.waitForFunction(() => {
    const el = document.querySelector('.terminal-pane .terminal-output')
    return Boolean(el && el.textContent && el.textContent.includes('Test Suites: 1 passed'))
  }, { timeout: 10000 })
  await page.locator('button[aria-label="Split terminal"]').click()
  await page.waitForSelector('.terminal-split--on .terminal-pane--secondary', { timeout: 10000 })
  const splitInput = page.locator('input[aria-label="Terminal command (split)"]')
  await splitInput.fill('git status')
  await splitInput.press('Enter')
  await page.waitForFunction(() => {
    const el = document.querySelector('.terminal-pane--secondary .terminal-output')
    return Boolean(el && el.textContent && el.textContent.includes('On branch main'))
  }, { timeout: 10000 })
  const primary = await page.locator('.terminal-pane').first().innerText()
  const secondary = await page.locator('.terminal-pane--secondary').innerText()
  if (!primary.includes('Test Suites: 1 passed')) throw new Error('terminal-split: primary pane output is missing')
  if (!secondary.includes('On branch main')) throw new Error('terminal-split: secondary pane output is missing')
  if (primary === secondary) throw new Error('terminal-split: the two panes show the same output')
  // Click a pane to move focus.
  await page.locator('.terminal-pane--secondary').click()
  await page.waitForTimeout(100)
  // Drag the divider to resize the panes.
  const divider = page.locator('.terminal-split__divider')
  const box = await divider.boundingBox()
  if (box) {
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down()
    await page.mouse.move(box.x + 120, box.y + box.height / 2)
    await page.mouse.up()
  }
  await page.waitForTimeout(200)
  // Close panes one by one.
  await page.locator('button[aria-label="Close split pane"]').click()
  await page.waitForFunction(() => !document.querySelector('.terminal-pane--secondary'), { timeout: 10000 })
  const closeTab = page.locator('.terminal-tab__close').first()
  if (await closeTab.count()) await closeTab.click()
  await page.waitForTimeout(300)
  // Restore the split view for the screenshot.
  await page.locator('button[aria-label="Split terminal"]').click()
  await page.waitForSelector('.terminal-split--on .terminal-pane--secondary', { timeout: 10000 })
  const splitInput2 = page.locator('input[aria-label="Terminal command (split)"]')
  await splitInput2.fill('git status')
  await splitInput2.press('Enter')
  await page.waitForFunction(() => {
    const el = document.querySelector('.terminal-pane--secondary .terminal-output')
    return Boolean(el && el.textContent && el.textContent.includes('On branch main'))
  }, { timeout: 10000 })
}, 'light', ['.terminal-panel', '.terminal-split--on', '.terminal-pane--secondary'])

// Distinctness check
const unique = new Set(buffers.map((b) => b.buffer.length + ':' + b.buffer.toString('hex').slice(0, 32)))
if (unique.size !== buffers.length) throw new Error('Screenshots are not distinct')

await browser.close()
server.close()

console.log('All screenshots written.')
