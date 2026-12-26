/* eslint-disable no-undef */
// Real user-action checks for the code editor, against the mock bridge and the
// built renderer. Run `npm run build` first. Each case opens a file, moves the
// mouse to a computed spot inside a known line, clicks, types, and checks the
// document text and the caret line and column.
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { readFileSync, existsSync } from 'node:fs'
import { join, resolve, extname } from 'node:path'

const root = resolve(process.cwd())
const rendererDir = join(root, 'out', 'renderer', 'index.html')
if (!existsSync(rendererDir)) {
  console.error('Missing out/renderer. Run `npm run build` first.')
  process.exit(1)
}

const mockBridge = readFileSync(join(root, 'scripts', 'mock-bridge.js'), 'utf8')
const FIXTURE = [
  '/* eslint-disable */',
  'export function greet(name: string): string {',
  '  const unused = 42',
  '  return `Hello ${name}`',
  '}',
  'const pointer = (x: number) => x !== 1',
  "const value: number = 'wrong'",
  ''
].join('\n')
const MAIN_PY = 'def greet(name):\n    return "Hello " + name\n'
const LINE_NO = 6
// Windows Chromium uses Monaco's fast monospace line renderer; Linux Chromium
// does not. Use a Windows user agent so the test follows the same path.
const WINDOWS_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/145.0.0.0 Safari/537.36'
const ORIGINAL_LINE = 'const pointer = (x: number) => x !== 1'

const rendererRoot = join(root, 'out', 'renderer')
const server = createServer((req, res) => {
  const urlPath = decodeURIComponent((req.url || '/').split('?')[0])
  const filePath = join(rendererRoot, urlPath === '/' ? 'index.html' : urlPath)
  if (!filePath.startsWith(rendererRoot)) { res.statusCode = 403; res.end('forbidden'); return }
  try {
    const data = readFileSync(filePath)
    const ext = extname(filePath).toLowerCase()
    const types = {
      '.html': 'text/html',
      '.js': 'application/javascript',
      '.css': 'text/css',
      '.woff2': 'font/woff2',
      '.ttf': 'font/ttf',
      '.json': 'application/json',
      '.svg': 'image/svg+xml'
    }
    res.setHeader('Content-Type', types[ext] || 'application/octet-stream')
    res.end(data)
  } catch {
    res.statusCode = 404
    res.end('not found')
  }
})
await new Promise((resolveListen) => server.listen(0, '127.0.0.1', resolveListen))
const port = server.address().port
const url = `http://127.0.0.1:${port}/index.html`

const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] })

async function withPage(options, run) {
  const context = await browser.newContext({
    viewport: { width: 1360, height: 880 },
    deviceScaleFactor: options.deviceScaleFactor ?? 1,
    userAgent: WINDOWS_UA
  })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  let releaseFont = null
  if (options.gateFont) {
    const gate = new Promise((resolveGate) => {
      releaseFont = resolveGate
    })
    await page.route(/\.woff2$/, async (route) => {
      await gate
      await route.continue()
    })
  }
  page.releaseEditorFonts = () => {
    if (releaseFont) {
      releaseFont()
      releaseFont = null
    }
  }
  await page.addInitScript((fixtures) => {
    window.__screenshotFixtures = fixtures
  }, {
    files: { 'src/index.ts': FIXTURE, 'src/main.py': MAIN_PY },
    tools: []
  })
  await page.addInitScript(mockBridge)
  await page.addInitScript((settings) => {
    window.cometflow.platform = 'win32'
    if (settings.slowFont) {
      document.addEventListener('DOMContentLoaded', () => {
        const style = document.createElement('style')
        // Simulate the Windows fallback: Consolas is narrower than JetBrains Mono.
        style.textContent =
          "@font-face { font-family: 'Consolas'; src: local('DejaVu Sans Mono'), local('Liberation Mono'), local('Consolas'), local('Courier New'); size-adjust: 85%; }"
        document.head.appendChild(style)
      })
    }
    const originalGet = window.cometflow.settings.get
    window.cometflow.settings.get = async () => ({
      ...(await originalGet()),
      editorTheme: 'dark',
      editorFontSize: settings.fontSize,
      editorWordWrap: false,
      editorMinimap: false,
      autocompleteEnabled: false,
      formatOnSave: false
    })
    if (settings.cssZoom !== 1) {
      document.addEventListener('DOMContentLoaded', () => {
        document.documentElement.style.zoom = String(settings.cssZoom)
      })
    }
  }, {
    fontSize: options.fontSize ?? 14,
    cssZoom: options.cssZoom ?? 1,
    slowFont: Boolean(options.gateFont)
  })
  await page.goto(url, { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('#root', { timeout: 15000 })
  try {
    await run(page)
    assert.deepEqual(errors, [], 'page errors')
  } finally {
    await context.close()
  }
}

async function openEditor(page, { waitForFonts = true } = {}) {
  await page.waitForTimeout(900)
  await page.locator('.activity-bar__item', { hasText: 'Code' }).click()
  const openFolder = page.locator('button', { hasText: 'Open Folder' })
  if (await openFolder.count()) await openFolder.first().click().catch(() => undefined)
  await page.waitForSelector('text=src', { timeout: 10000 })
  await page.getByText('src', { exact: true }).first().click()
  await page.waitForSelector('text=index.ts', { timeout: 10000 })
  await page.getByText('index.ts', { exact: false }).first().click()
  await page.waitForSelector('.monaco-editor .view-lines .view-line', { timeout: 10000 })
  page.releaseEditorFonts()
  if (waitForFonts) {
    await page.evaluate(async () => {
      await document.fonts.ready
      await document.fonts.load('400 14px "JetBrains Mono Variable"')
    })
  }
  await page.waitForTimeout(400)
}

async function lineRect(page, text) {
  return page.evaluate((lineText) => {
    const normalize = (value) => (value || '').replace(/\u00a0/g, ' ')
    const el = Array.from(document.querySelectorAll('.monaco-editor .view-lines .view-line'))
      .find((node) => normalize(node.textContent) === lineText)
    if (!el) return null
    const rect = el.getBoundingClientRect()
    return { x: rect.x, y: rect.y, width: rect.width, height: rect.height }
  }, text)
}

async function charRect(page, text, offset) {
  return page.evaluate(({ lineText, offset }) => {
    const normalize = (value) => (value || '').replace(/\u00a0/g, ' ')
    const el = Array.from(document.querySelectorAll('.monaco-editor .view-lines .view-line'))
      .find((node) => normalize(node.textContent) === lineText)
    if (!el) return null
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
    const nodes = []
    let node
    while ((node = walker.nextNode())) nodes.push(node)
    let remaining = offset
    let target = nodes[0]
    let targetOffset = offset
    for (const candidate of nodes) {
      if (remaining <= candidate.textContent.length) {
        target = candidate
        targetOffset = remaining
        break
      }
      remaining -= candidate.textContent.length
    }
    const range = document.createRange()
    range.setStart(target, targetOffset)
    range.setEnd(target, Math.min(targetOffset + 1, target.textContent.length))
    const rect = range.getBoundingClientRect()
    return { x: rect.x, y: rect.y, width: rect.width, height: rect.height }
  }, { lineText: text, offset })
}

async function editorLine(page, lineNumber) {
  return page.evaluate((number) => {
    const normalize = (value) => (value || '').replace(/\u00a0/g, ' ')
    const lines = Array.from(document.querySelectorAll('.monaco-editor .view-lines .view-line'))
    return normalize(lines[number - 1]?.textContent ?? '')
  }, lineNumber)
}

async function statusPosition(page) {
  const text = await page.locator('.status-bar').innerText()
  const match = /Ln (\d+), Col (\d+)/.exec(text)
  if (!match) throw new Error('Status bar has no cursor position: ' + text.split('\n')[0])
  return { line: Number(match[1]), column: Number(match[2]) }
}

async function caretRect(page) {
  return page.evaluate(() => {
    const el = document.querySelector('.monaco-editor .cursors-layer .cursor')
    if (!el) return null
    const rect = el.getBoundingClientRect()
    return { x: rect.x, y: rect.y, width: rect.width, height: rect.height }
  })
}

async function clickLeftEdge(page, text, offset) {
  const rect = await charRect(page, text, offset)
  assert.ok(rect, 'line not found in the editor: ' + text)
  const x = rect.x + Math.min(2, rect.width / 4)
  const y = rect.y + rect.height / 2
  await page.mouse.click(x, y)
  await page.waitForTimeout(120)
  return rect
}

async function testClickAndType(page, label) {
  await openEditor(page)
  // Click the character next to the end of the line. With stale (narrower) font
  // metrics Monaco treats any click right of the cached line width as end-of-line.
  const offset = ORIGINAL_LINE.length - 2
  const rect = await clickLeftEdge(page, ORIGINAL_LINE, offset)
  const expectedColumn = offset + 1
  const before = await statusPosition(page)
  assert.deepEqual(before, { line: LINE_NO, column: expectedColumn }, `${label}: caret after click`)
  const caret = await caretRect(page)
  assert.ok(caret, `${label}: caret element exists`)
  assert.ok(
    Math.abs(caret.x - rect.x) <= 2.5,
    `${label}: caret x ${caret.x} should align with character x ${rect.x}`
  )
  await page.keyboard.type('ZZZ')
  await page.waitForTimeout(120)
  const expected = ORIGINAL_LINE.slice(0, offset) + 'ZZZ' + ORIGINAL_LINE.slice(offset)
  assert.equal(await editorLine(page, LINE_NO), expected, `${label}: line text after typing`)
  assert.deepEqual(
    await statusPosition(page),
    { line: LINE_NO, column: expectedColumn + 3 },
    `${label}: caret after typing`
  )
}

async function runCase(name, options, fn) {
  if (process.env.EDITOR_INPUT_ONLY && !name.includes(process.env.EDITOR_INPUT_ONLY)) return
  await withPage(options, fn)
  console.log('ok -', name)
}

await runCase('click and type at the default size (Windows layout)', {}, async (page) => {
  await testClickAndType(page, 'default')
})

await runCase('click and type at a larger editor font size', { fontSize: 22 }, async (page) => {
  await testClickAndType(page, 'font 22')
})

await runCase('click and type at 150% display scaling', { deviceScaleFactor: 1.5 }, async (page) => {
  await testClickAndType(page, 'scale 150')
})

await runCase('click near the end of a line after the mono font loads late', { gateFont: true }, async (page) => {
  await testClickAndType(page, 'slow font')
})

await runCase('click and type with a zoomed interface', { cssZoom: 1.25 }, async (page) => {
  await testClickAndType(page, 'zoom 125')
})

await runCase('undo restores the text and save keeps the caret', {}, async (page) => {
  await openEditor(page)
  const offset = 12
  await clickLeftEdge(page, ORIGINAL_LINE, offset)
  const before = await statusPosition(page)
  await page.keyboard.type('QQQ')
  await page.waitForTimeout(120)
  assert.equal(
    await editorLine(page, LINE_NO),
    ORIGINAL_LINE.slice(0, offset) + 'QQQ' + ORIGINAL_LINE.slice(offset)
  )
  assert.equal(await page.locator('.tab__dirty').count(), 1, 'tab is dirty after typing')
  await page.keyboard.press('Control+z')
  await page.waitForTimeout(150)
  assert.equal(await editorLine(page, LINE_NO), ORIGINAL_LINE, 'undo restores the line')
  await clickLeftEdge(page, ORIGINAL_LINE, offset)
  assert.deepEqual(await statusPosition(page), before, 'caret placed again after undo')
  await page.keyboard.press('Control+s')
  await page.waitForTimeout(250)
  assert.deepEqual(await statusPosition(page), before, 'caret stays after save')
  assert.equal(await page.locator('.tab__dirty').count(), 0, 'tab is clean after save')
})

await runCase('mouse drag selects the exact text and typing replaces it', {}, async (page) => {
  await openEditor(page)
  const start = 2
  const end = 10
  const startRect = await charRect(page, ORIGINAL_LINE, start)
  const endRect = await charRect(page, ORIGINAL_LINE, end)
  const y = startRect.y + startRect.height / 2
  await page.mouse.move(startRect.x + Math.min(2, startRect.width / 4), y)
  await page.mouse.down()
  await page.mouse.move(endRect.x + Math.min(2, endRect.width / 4), y, { steps: 6 })
  await page.mouse.up()
  await page.waitForTimeout(120)
  const selection = await page.evaluate(() => window.__cometflowEditorSelection)
  assert.equal(selection?.text, ORIGINAL_LINE.slice(start, end), 'drag selection text')
  await page.keyboard.type('Q')
  await page.waitForTimeout(120)
  assert.equal(
    await editorLine(page, LINE_NO),
    ORIGINAL_LINE.slice(0, start) + 'Q' + ORIGINAL_LINE.slice(end),
    'typing replaces the selection'
  )
})

await runCase('the caret and text are kept across a tab switch', {}, async (page) => {
  await openEditor(page)
  const offset = 10
  await clickLeftEdge(page, ORIGINAL_LINE, offset)
  const before = await statusPosition(page)
  const mainRect = await lineRect(page, 'export function greet(name: string): string {')
  assert.ok(mainRect)
  await page.getByText('main.py', { exact: false }).first().click()
  await page.waitForSelector('.monaco-editor .view-lines .view-line', { timeout: 10000 })
  await page.waitForTimeout(200)
  await page.locator('.tab', { hasText: 'index.ts' }).click()
  await page.waitForTimeout(200)
  assert.deepEqual(await statusPosition(page), before, 'caret restored on tab switch')
  await page.keyboard.type('X')
  await page.waitForTimeout(120)
  assert.equal(
    await editorLine(page, LINE_NO),
    ORIGINAL_LINE.slice(0, offset) + 'X' + ORIGINAL_LINE.slice(offset),
    'typing after tab switch inserts at the restored caret'
  )
})

await runCase('paste inserts at the clicked caret position', {}, async (page) => {
  await openEditor(page)
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.evaluate(() => navigator.clipboard.writeText('PASTE'))
  const offset = 8
  await clickLeftEdge(page, ORIGINAL_LINE, offset)
  await page.keyboard.press('Control+v')
  await page.waitForTimeout(200)
  assert.equal(
    await editorLine(page, LINE_NO),
    ORIGINAL_LINE.slice(0, offset) + 'PASTE' + ORIGINAL_LINE.slice(offset),
    'paste lands at the caret'
  )
})

await browser.close()
server.close()
console.log('All editor input checks passed.')
