/* eslint-disable no-undef */
import { chromium } from 'playwright'
import { createServer } from 'node:http'
import { mkdirSync, readFileSync } from 'node:fs'
import { join, resolve, extname } from 'node:path'
import { blankCheck } from './png-check.mjs'

const root = resolve(process.cwd())
const outDir = join(root, 'docs', 'screenshots')
mkdirSync(outDir, { recursive: true })

const mockBridge = readFileSync(join(root, 'scripts', 'mock-bridge.js'), 'utf8')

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

async function shoot(name, fn, theme, landmarks, shootSelector) {
  const page = await context.newPage()
  const consoleMessages = []
  page.on('console', (msg) => consoleMessages.push('[' + msg.type() + '] ' + msg.text()))
  page.on('pageerror', (err) => consoleMessages.push('[pageerror] ' + err.message))
  await page.addInitScript(mockBridge)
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

// 1. welcome-empty.png (light theme)
await shoot('welcome-empty.png', null, 'light', ['.empty-state'])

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

// 5. source-control.png (dark theme)
await shoot('source-control.png', async (page) => {
  await page.locator('.activity-bar__item', { hasText: 'Source' }).click()
  const openFolder = page.locator('button', { hasText: 'Open Folder' })
  if (await openFolder.count()) await openFolder.first().click().catch(() => undefined)
  await page.waitForSelector('.git-section', { timeout: 10000 })
  await page.mouse.move(720, 420)
  await page.waitForTimeout(600)
}, 'dark', ['.git-section'])

// 6. settings-models.png (light theme)
await shoot('settings-models.png', async (page) => {
  await page.locator('.activity-bar__item', { hasText: 'Models' }).click()
  await page.waitForSelector('.models-view', { timeout: 10000 })
}, 'light', ['.models-view'])

// 7. tools.png (light theme)
await shoot('tools.png', async (page) => {
  await page.locator('.activity-bar__item', { hasText: 'Tools' }).click()
  await page.waitForSelector('.panel', { timeout: 10000 })
}, 'light', ['.panel'])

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
  await page.waitForTimeout(300)
  const previewButton = page.locator('.editor-breadcrumbs button', { hasText: 'Preview' })
  if (await previewButton.count()) await previewButton.first().click()
}, 'light', ['.markdown-preview'])

// 12. notebook-viewer.png (light theme)
await shoot('notebook-viewer.png', async (page) => {
  await page.locator('.activity-bar__item', { hasText: 'Code' }).click()
  const openFolder = page.locator('button', { hasText: 'Open Folder' })
  if (await openFolder.count()) await openFolder.first().click().catch(() => undefined)
  await page.waitForSelector('text=notebook.ipynb', { timeout: 10000 })
  const fileEntry = page.getByText('notebook.ipynb', { exact: true })
  if (await fileEntry.count()) await fileEntry.first().click()
}, 'light', ['.notebook-viewer'])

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

// Distinctness check
const unique = new Set(buffers.map((b) => b.buffer.length + ':' + b.buffer.toString('hex').slice(0, 32)))
if (unique.size !== buffers.length) throw new Error('Screenshots are not distinct')

await browser.close()
server.close()

console.log('All screenshots written.')
