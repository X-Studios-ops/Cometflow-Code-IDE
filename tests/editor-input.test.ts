import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { chromium, type Browser, type Page } from 'playwright'
import { createServer, type ViteDevServer } from 'vite'
import react from '@vitejs/plugin-react'

const root = fileURLToPath(new URL('..', import.meta.url))
const LINE_NO = 6
const ORIGINAL_LINE = 'const pointer = (x: number) => x !== 1'
const hasBrowser = existsSync(chromium.executablePath())
// Windows Chromium uses Monaco's fast monospace line renderer; Linux Chromium
// does not. Use a Windows user agent so the test follows the same path.
const WINDOWS_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/145.0.0.0 Safari/537.36'

interface HarnessWindow {
  __editorHarness?: { content: string; cursor: { line: number; column: number } | null }
}

describe.skipIf(!hasBrowser)('MonacoEditor real user input', () => {
  let server: ViteDevServer
  let browser: Browser | null = null
  let baseUrl = ''

  beforeAll(async () => {
    server = await createServer({
      root,
      configFile: false,
      logLevel: 'error',
      plugins: [react()],
      resolve: {
        alias: {
          '@shared': fileURLToPath(new URL('../src/shared', import.meta.url)),
          '@renderer': fileURLToPath(new URL('../src/renderer/src', import.meta.url))
        }
      },
      server: { host: '127.0.0.1', port: 0, strictPort: false },
      optimizeDeps: {
        include: ['react', 'react-dom/client', 'monaco-editor', '@fontsource-variable/jetbrains-mono']
      }
    })
    await server.listen()
    const address = server.httpServer?.address()
    if (!address || typeof address === 'string') throw new Error('Vite server has no port')
    baseUrl = `http://127.0.0.1:${address.port}`
    // If the browser cannot start (for example missing system libraries), the
    // tests skip instead of failing an unrelated suite.
    browser = await chromium
      .launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] })
      .catch(() => null)
  }, 120_000)

  afterAll(async () => {
    await browser?.close()
    await server?.close()
  })

  async function openEditor(options: { fontSize?: number; slowFont?: boolean; scale?: number } = {}): Promise<Page> {
    if (!browser) throw new Error('Chromium is not available')
    const context = await browser.newContext({
      viewport: { width: 1000, height: 700 },
      deviceScaleFactor: options.scale ?? 1,
      userAgent: WINDOWS_UA
    })
    const page = await context.newPage()
    let releaseFont = (): void => undefined
    if (options.slowFont) {
      const gate = new Promise<void>((resolveGate) => {
        releaseFont = resolveGate
      })
      await page.route(/\.woff2(\?.*)?$/, async (route) => {
        await gate
        await route.continue()
      })
    }
    await page.goto(`${baseUrl}/tests/fixtures/monaco-editor-harness.html?fontSize=${options.fontSize ?? 14}`, {
      waitUntil: 'domcontentloaded'
    })
    await page.waitForSelector('.monaco-editor .view-lines .view-line', { timeout: 60_000 })
    releaseFont()
    await page.evaluate(async (fontSize) => {
      await document.fonts.load(`400 ${fontSize}px "JetBrains Mono Variable"`)
      await document.fonts.ready
    }, options.fontSize ?? 14)
    await page.waitForTimeout(300)
    return page
  }

  async function charRect(page: Page, offset: number) {
    return page.evaluate(({ lineText, offset }) => {
      const normalize = (value: string) => (value || '').replace(/\u00a0/g, ' ')
      const el = Array.from(document.querySelectorAll('.monaco-editor .view-lines .view-line'))
        .find((node) => normalize(node.textContent || '') === lineText)
      if (!el) return null
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
      const nodes: Text[] = []
      let node: Node | null
      while ((node = walker.nextNode())) nodes.push(node as Text)
      let remaining = offset
      let target = nodes[0]
      let targetOffset = offset
      for (const candidate of nodes) {
        if (remaining <= (candidate.textContent ?? '').length) {
          target = candidate
          targetOffset = remaining
          break
        }
        remaining -= (candidate.textContent ?? '').length
      }
      const range = document.createRange()
      range.setStart(target, targetOffset)
      range.setEnd(target, Math.min(targetOffset + 1, (target.textContent ?? '').length))
      const rect = range.getBoundingClientRect()
      return { x: rect.x, y: rect.y, width: rect.width, height: rect.height }
    }, { lineText: ORIGINAL_LINE, offset })
  }

  async function clickAndType(page: Page, label: string) {
    // Click the character next to the end of the line. With stale (narrower) font
    // metrics Monaco treats any click right of the cached line width as end-of-line.
    const offset = ORIGINAL_LINE.length - 2
    const rect = await charRect(page, offset)
    expect(rect, `${label}: line is visible`).not.toBeNull()
    if (!rect) return
    await page.mouse.click(rect.x + Math.min(2, rect.width / 4), rect.y + rect.height / 2)
    await page.waitForTimeout(120)
    const state = await page.evaluate(() => (window as unknown as HarnessWindow).__editorHarness)
    expect(state?.cursor, `${label}: cursor after click`).toEqual({ line: LINE_NO, column: offset + 1 })
    const caret = await page.evaluate(() => {
      const el = document.querySelector('.monaco-editor .cursors-layer .cursor')
      if (!el) return null
      const box = el.getBoundingClientRect()
      return { x: box.x, y: box.y }
    })
    expect(caret, `${label}: caret is drawn`).not.toBeNull()
    if (caret) {
      expect(Math.abs(caret.x - rect.x), `${label}: caret x ${caret.x} vs character x ${rect.x}`).toBeLessThanOrEqual(2.5)
    }
    await page.keyboard.type('ZZZ')
    await page.waitForTimeout(120)
    const after = await page.evaluate(() => (window as unknown as HarnessWindow).__editorHarness)
    const line = (after?.content ?? '').split('\n')[LINE_NO - 1]
    expect(line, `${label}: text after typing`).toBe(
      ORIGINAL_LINE.slice(0, offset) + 'ZZZ' + ORIGINAL_LINE.slice(offset)
    )
    expect(after?.cursor, `${label}: cursor after typing`).toEqual({
      line: LINE_NO,
      column: offset + 1 + 3
    })
  }

  it('places the caret at the clicked character and inserts text there', async (ctx) => {
    if (!browser) return ctx.skip()
    const page = await openEditor()
    await clickAndType(page, 'default')
    await page.context().close()
  }, 90_000)

  it('keeps clicks and typing exact at a larger font size and at 150% scaling', async (ctx) => {
    if (!browser) return ctx.skip()
    const large = await openEditor({ fontSize: 22 })
    await clickAndType(large, 'font 22')
    await large.context().close()
    const scaled = await openEditor({ scale: 1.5 })
    await clickAndType(scaled, 'scale 150')
    await scaled.context().close()
  }, 120_000)

  it('re-measures the font when the mono face loads after mount (click near line end)', async (ctx) => {
    if (!browser) return ctx.skip()
    const page = await openEditor({ slowFont: true })
    await clickAndType(page, 'slow font')
    await page.context().close()
  }, 90_000)
})
