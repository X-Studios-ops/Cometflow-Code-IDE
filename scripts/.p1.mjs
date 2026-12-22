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

const fixture = { tools: detectMachineTools() }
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

async function shoot(name, fn, theme, landmarks, shootSelector) {
  const page = await context.newPage()
  const consoleMessages = []
  page.on('console', (msg) => consoleMessages.push('[' + msg.type() + '] ' + msg.text()))
  page.on('pageerror', (err) => consoleMessages.push('[pageerror] ' + err.message))
  await page.addInitScript((fixtures) => {
    window.__screenshotFixtures = fixtures
  }, fixture)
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

// 1b. onboarding-checklist.png (light theme)
await shoot('onboarding-checklist.png', null, 'light', ['.onboarding-checklist'])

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
