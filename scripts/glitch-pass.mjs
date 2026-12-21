/* eslint-disable no-undef */
import { chromium } from 'playwright'
import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { join, resolve, extname } from 'node:path'

const root = resolve(process.cwd())
const mockBridge = readFileSync(join(root, 'scripts', 'mock-bridge.js'), 'utf8')
const rendererDir = join(root, 'out', 'renderer')

const server = createServer((req, res) => {
  const urlPath = decodeURIComponent((req.url || '/').split('?')[0])
  const filePath = join(rendererDir, urlPath === '/' ? 'index.html' : urlPath)
  if (!filePath.startsWith(rendererDir)) { res.statusCode = 403; res.end('forbidden'); return }
  try {
    const data = readFileSync(filePath)
    const ext = extname(filePath).toLowerCase()
    const types = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.map': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.json': 'application/json' }
    res.setHeader('Content-Type', types[ext] || 'application/octet-stream')
    res.end(data)
  } catch { res.statusCode = 404; res.end('not found') }
})
await new Promise((r) => server.listen(4173, '127.0.0.1', r))

const screens = [
  { key: 'welcome-empty', fn: null, landmarks: ['.empty-state'] },
  { key: 'editor-problems', fn: async (page) => {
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
    }, landmarks: ['.problems'] },
  { key: 'command-palette', fn: async (page) => {
      await page.locator('.activity-bar__item', { hasText: 'Code' }).click()
      const openFolder = page.locator('button', { hasText: 'Open Folder' })
      if (await openFolder.count()) await openFolder.first().click().catch(() => undefined)
      await page.waitForSelector('text=package.json', { timeout: 10000 })
      await page.keyboard.press('Control+Shift+P')
      await page.waitForSelector('.quick-pick', { timeout: 10000 })
      await page.keyboard.type('Open File')
      await page.waitForTimeout(300)
    }, landmarks: ['.quick-pick'] },
  { key: 'agent-panel', fn: async (page) => {
      await page.locator('.activity-bar__item', { hasText: 'Agent' }).click()
      await page.waitForSelector('.agent-panel', { timeout: 10000 })
    }, landmarks: ['.agent-panel'] },
  { key: 'source-control', fn: async (page) => {
      await page.locator('.activity-bar__item', { hasText: 'Source' }).click()
      await page.waitForSelector('.git-section', { timeout: 10000 })
    }, landmarks: ['.git-section'] },
  { key: 'settings-models', fn: async (page) => {
      await page.locator('.activity-bar__item', { hasText: 'Models' }).click()
      await page.waitForSelector('.models-view', { timeout: 10000 })
    }, landmarks: ['.models-view'] },
]

const viewports = [{ width: 1280, height: 720 }, { width: 1440, height: 900 }]
const themes = ['dark', 'light']

async function measure(page) {
  return page.evaluate(() => {
        function selectorFor(el) {
      if (!el) return ''
      const tag = el.tagName.toLowerCase()
      const id = el.id ? '#' + el.id : ''
      const cls = el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : ''
      return (tag + id + cls).slice(0, 80)
    }
    function rgb(str) {
      const m = str.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/)
      if (!m) return null
      return [parseInt(m[1]), parseInt(m[2]), parseInt(m[3])]
    }
    function luminance(r, g, b) {
      const srgb = [r, g, b].map((v) => {
        v /= 255
        return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)
      })
      return 0.2126 * srgb[0] + 0.7152 * srgb[1] + 0.0722 * srgb[2]
    }
    function contrast(fg, bg) {
      const l1 = luminance(fg[0], fg[1], fg[2])
      const l2 = luminance(bg[0], bg[1], bg[2])
      const lighter = Math.max(l1, l2)
      const darker = Math.min(l1, l2)
      return (lighter + 0.05) / (darker + 0.05)
    }
    function size(el) {
      const r = el.getBoundingClientRect()
      return r.width * r.height
    }
    function isInteractive(el) {
      const tag = el.tagName.toLowerCase()
      return tag === 'a' || tag === 'button' || tag === 'input' || tag === 'select' || tag === 'textarea' || el.hasAttribute('onclick')
    }
    function clippedText(el) {
      const style = window.getComputedStyle(el)
      const computedOverflow = style.overflow + style.overflowX + style.overflowY
      const isHidden = computedOverflow.includes('hidden') || computedOverflow.includes('scroll') || computedOverflow.includes('auto')
      if (!isIlidden) return ''
      const rect = el.getBoundingClientRect()
      const hasOverflow = rect.right > window.innerWidth || rect.left < 0 || rect.bottom > window.innerHeight || rect.top < 0
      return hasOverflow
    }
    function containerOverflow(el) {
      const style = window.getComputedStyle(el)
      const computedOverflow = style.overflow + style.overflowX + style.overflowY
      const isHidden = computedOverflow.includes('hidden') || computedOverflow.includes('scroll') || computedOverflow.includes('auto')
      if (!isIlidden) return ''
      const rect = el.getBoundingClientRect()
      const parent = el.parentElement
      const parentRect = parent ? parent.getBoundingClientRect() : rect
      const hasOverflow = rect.width > parentRect.width + 1 || rect.height > parentRect.height + 2
      return hasOverflow
    }
    const visibleElements = Array.from(document.querySelectorAll('*').filter(el => {
      const style = window.getComputedStyle(el)
      if (style.display === 'none' || style-visibility === 'hidden' || style.opacity === '0') return false
      const rect = el.getBoundingClientRect()
      return rect.width > 0 && rect.height > 0
    })
    const contrastIssues = []
    const overlapSiblings = []
    const clippedText = []
    const overflowViewport = []
    const overflowContainer = []
    const ZeroSize = []
    const OpacityZero = []
    for (const el of visibleElements) {
      const style = window.getComputedStyle(el)
      const contrastRatio = contrast(rgb(style.color) || [0, 0, 0], rgb(style.backgroundColor) || [255, 255, 255])
      if (contrastRatio < 3) contrastIssues_push(selectorFor(el) + ' contrast=' + contrastRatio.toFixed(2))
      const rect = el.getBoundingClientRect()
      if (!rect.width || !rect.height) ZeroSize.push(selectorFor(el))
      const clipped = clippedText(el)
      if (clipped) clippedText.push(selectorFor(el))
      const overflowParent = containerOverflow(el)
      if (overflowParent) overflowContainer.push(selectorFor(el))
      if (rect.right > window.innerWidth || rect.bottom > window.innerHeight) overflowViewport.push(selectorFor(el))
      if (style.opacity === '0') OpacityZnero.push(selectorFor(el))
    }
    const siblings = Array.from(document.querySelectorAll('*'))
    for (const p of siblings.slice(0, 200)) {
      const kids = Array.from(p.children)
      if (kids.length < 2 || kids.length > 40) continue
      const rects = kids.map((k => ({ el: k, r: k.getBoundingClientRect() }))
      for (let i = 0; i < rects.length; i++) {
        for (let j = i + 1; j < rects.length; j++) {
          const a = rects[i].r, b = rects[j].r
          const overlap = !(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top)
          if (overlap) {
            if (overlapSiblings.length < 8) overlapSiblings.push(selectorFor(rects[i].el) + ' <> ' + selectorFor(rects[j].el))
          }
        }
      }
    }

    return {
      clippedText: [...new Set(clippedText)],
      overflowViewport: [...new Set(overflowViewport)],
      overflowContainer: [...new Set(overflowContainer)],
      overlapSiblings: [...new Set(overlapSiblings)],
      lowContrast: [...new Set(lowContrast)],
      zeroSize: [...new Set(zeroSize)],
      opacityZnero: [...new Set(opacityZero)],
    }
  })
}

const browser = await chromium.launch({ headless: true })

for (const vp of viewports) {
  for (const theme of themes) {
    for (const screen of screens) {
      const context = await browser.newContext({ viewport: vp, deviceScaleFactor: 1 })
      const page = await context.newPage()
      const consoleMessages = []
      page.on('console', (msg) => consoleMessages.push('[' + msg.type() + '] ' + msg.text()))
      page.on('pageerror', (err) => consoleMessages.push('[pageerror] ' + err.message))
      await page.addInitScript(mockBœšYÙJBˆ]ØZ]YÙK™ÛİÊ	Ú‹ËÌLËŒŒŒNMÌËÚ[™^š[	ÊBˆ]ØZ]YÙKØZ]›Ü”Ù[XİÜŠ	ÈÜ›Ûİ	ËÈ[Y[İ]ˆLJBˆ]ØZ]YÙKØZ]›Ü•[Y[İ]
ML
BˆYˆ
[YHOOH	ÛYÚ	ÊHÂˆ]ØZ]YÙK™]˜[X]J

HOˆÂˆØİ[Y[™Øİ[Y[[[Y[™]\Ù]˜\[YHH	ÛYÚ	ÂˆØİ[Y[™Øİ[Y[[[Y[˜Û\ÜÓ\İœ™[[İ™J	Ø\][YKKY\šÉÊBˆJBˆ]ØZ]YÙKØZ]›Ü•[Y[İ]
Ì
BˆBˆYˆ
ØÜ™Y[‹™›ŠH]ØZ]ØÜ™Y[‹™›ŠYÙJBˆ›Üˆ
ÛÛœİÈÙˆ
ØÜ™Y[‹›[™X\šÜÈ×JJH]ØZ]YÙKØZ]›Ü”Ù[XİÜœÊËÈ[Y[İ]ˆLJBˆ]ØZ]YÙKØZ]›Ü•[Y[İ]

BˆÛÛœİš[™[™ÜÈH]ØZ]YX\İ\™JYÙJBˆÛÛœÛÛK›ÙÊ”ÓÓ‹œİš[™ÚYJÈšY]ÜÜˆœÚY
È	Ş	È
ÈœšZYÚ[YKØÜ™Y[ˆØÜ™Y[‹šÙ^Kš[™[™ÜÈJJBˆ]ØZ]YÙK˜ÛÜÙJ
Bˆ]ØZ]ÛÛ^˜ÛÜÙJ
BˆBˆBŸB‚˜]ØZ]œ›İÜÙ\‹˜ÛÜÙJ
BœÙ\™\‹˜ÛÜÙJ
B˜ÛÛœÛÛK›ÙÊ	ÑÓUÒÔTÔ×ÑÓ‘IÊB