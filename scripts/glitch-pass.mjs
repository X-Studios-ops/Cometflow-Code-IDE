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
      await page.waitForSelector('button:has-text("Open Folder")', { timeout: 10000 })
      if (await openFolder.count()) await openFolder.first().click()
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
      await page.waitForSelector('button:has-text("Open Folder")', { timeout: 10000 })
      const openFolder = page.locator('button', { hasText: 'Open Folder' })
      if (await openFolder.count()) await openFolder.first().click()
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
    function bgOf(el) {
      let node = el
      while (node && node !== document.documentElement) {
        const cs = getComputedStyle(node)
        const c = rgb(cs.backgroundColor)
        if (c && (cs.backgroundColor.includes('rgba') ? !cs.backgroundColor.endsWith(', 0)') : true)) {
          // check alpha
          const am = cs.backgroundColor.match(/rgba\(\d+,\s*\d+,\s*\d+,\s*([\d.]+)\)/)
          if (!am || parseFloat(am[1]) > 0) return c
        }
        node = node.parentElement
      }
      // fallback body bg
      const bodyCs = getComputedStyle(document.body)
      const bc = rgb(bodyCs.backgroundColor)
      return bc || [255, 255, 255]
    }

    const vw = window.innerWidth
    const vh = window.innerHeight

    const clippedText = []
    const overflowViewport = []
    const overflowContainer = []
    const overlapSiblings = []
    const lowContrast = []
    const zeroSize = []
    const opacityZero = []

    const all = Array.from(document.querySelectorAll('*'))
    for (const el of all) {
      const cs = getComputedStyle(el)
      if (cs.display === 'none' || cs.visibility === 'hidden') continue
      const rect = el.getBoundingClientRect()
      // clipped text
      if (el.scrollWidth > el.clientWidth + 1 && (cs.overflowX === 'hidden' || cs.overflow === 'hidden')) {
        if (clippedText.length < 8) clippedText.push(selectorFor(el))
      }
      if (el.scrollHeight > el.clientHeight + 1 && (cs.overflowY === 'hidden' || cs.overflow === 'hidden')) {
        if (clippedText.length < 8) clippedText.push(selectorFor(el) + '(v)')
      }
      // overflow viewport
      if (rect.right > vw + 1 || rect.bottom > vh + 1 || rect.left < -1 || rect.top < -1) {
        if (overflowViewport.length < 8) overflowViewport.push(selectorFor(el))
      }
      // overflow container
      const parent = el.parentElement
      if (parent) {
        const pcs = getComputedStyle(parent)
        if (pcs.overflow === 'hidden' || pcs.overflow === 'auto' || pcs.overflow === 'scroll' || pcs.overflowX === 'hidden' || pcs.overflowY === 'hidden') {
          const prect = parent.getBoundingClientRect()
          if (rect.right > prect.right + 1 || rect.bottom > prect.bottom + 1 || rect.left < prect.left - 1 || rect.top < prect.top - 1) {
            if (overflowContainer.length < 8) overflowContainer.push(selectorFor(el))
          }
        }
      }
      // opacity 0 visible
      if (parseFloat(cs.opacity) === 0 && cs.visibility !== 'hidden' && cs.display !== 'none') {
        if (rect.width > 0 || rect.height > 0) {
          if (opacityZero.length < 8) opacityZero.push(selectorFor(el))
        }
      }
      // zero size buttons/icons
      if (el.tagName === 'BUTTON' || el.tagName === 'SVG') {
        if (rect.width < 1 || rect.height < 1) {
          if (zeroSize.length < 8) zeroSize.push(selectorFor(el))
        }
      }
      // low contrast for text
      if (el.childNodes.length > 0) {
        let hasText = false
        for (const n of el.childNodes) {
          if (n.nodeType === Node.TEXT_NODE && n.textContent.trim().length > 0) { hasText = true; break }
        }
        if (hasText) {
          const fg = rgb(cs.color)
          if (fg) {
            const bg = bgOf(el)
            const ratio = contrast(fg, bg)
            if (ratio < 4.5) {
              if (lowContrast.length < 8) lowContrast.push(selectorFor(el) + ' ratio=' + ratio.toFixed(2))
            }
          }
        }
      }
    }

    // overlapping siblings
    const parents = new Set(all.map((e) => e.parentElement).filter(Boolean))
    for (const p of parents) {
      const kids = Array.from(p.children)
      if (kids.length < 2 || kids.length > 40) continue
      const rects = kids.map((k) => ({ el: k, r: k.getBoundingClientRect() }))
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
      opacityZero: [...new Set(opacityZero)],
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
      await page.addInitScript(mockBridge)
      await page.goto('http://127.0.0.1:4173/index.html')
      await page.waitForSelector('#root', { timeout: 10000 })
      await page.waitForTimeout(1500)
      if (theme === 'light') {
        await page.evaluate(() => {
          document.documentElement.dataset.appTheme = 'light'
          document.documentElement.classList.remove('app-theme--dark')
        })
        await page.waitForTimeout(300)
      }
      if (screen.fn) await screen.fn(page)
      for (const s of (screen.landmarks || [])) await page.waitForSelector(s, { timeout: 10000 })
      await page.waitForTimeout(800)
      const findings = await measure(page)
      console.log(JSON.stringify({ viewport: vp.width + 'x' + vp.height, theme, screen: screen.key, findings }))
      await page.close()
      await context.close()
    }
  }
}

await browser.close()
server.close()
console.log('GLITCH_PASS_DONE')
