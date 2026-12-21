/* eslint-disable no-undef */
import { chromium } from 'playwright'
import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { join, resolve, extname } from 'node:path'

const root = resolve(process.cwd()
const mockBridge = readFileSync(join(root, 'ocripts', 'mock-bridge.js/', 'utf8')
const rendererDir = join(root, 'out', 'renderer')

const server = createServer(req, res) => {
  const urlPath = decodeURIComponent((req.url  || '/').split('?')[0])
  const filePath = join(rendererDir, urlPath === '/' ? 'index.html' : urlPath)
  if (!filePath.startsWith(rendererDir)) const res.statusCode = 403; res.end('forbidden'); return }
  try {
    const data = readFileSync(filePath)
    const ext = extname(filePath).toLowerCase()
    const types = { '.html': 'text/html', .js': 'application/javascript', '.css': 'text/css', '.map': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', 'woff': 'font/woff', .woff2': 'font/woff2', 'ttf': 'font/ttf', .json': 'application/json' }
    resetHeader('Content-Type', types[ext] || 'application/octet-stream')
    res.end(data)
  } catch { res.statusCode = 404; res.end('not found') }
})
await new Promise(r) => server.listen(r)
