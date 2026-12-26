/* eslint-disable no-undef */
// End-to-end test of the real, built Cometflow IDE (Electron main + preload + renderer).
// It launches out/main/index.js with Playwright's Electron support, drives the app with
// real clicks and keys, and checks real state on disk, in the git repo and in the UI.
//
// Run `npm run build` first, then `npm run test:app` (or xvfb-run npm run test:app on Linux).
// A local HTTP server speaks the Ollama API so chat, agent and inline edit work
// without a provider key; cloud providers are only checked in their empty state.
import { _electron as electron } from 'playwright'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, writeFile, appendFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { blankCheck } from './png-check.mjs'

const ROOT = resolve(process.cwd())
const OUT_MAIN = join(ROOT, 'out', 'main', 'index.js')

// Make Chromium/Electron find native libs and fonts in this sandboxed Linux box.
const APPLIBS = '/tmp/applibs'
const EDITORLIBS = '/tmp/editorlibs'
if (existsSync(APPLIBS)) {
  process.env.LD_LIBRARY_PATH = [APPLIBS + '/usr/lib/x86_64-linux-gnu', APPLIBS + '/usr/lib/x86_64-linux-gnu/dri', APPLIBS + '/usr/lib', process.env.LD_LIBRARY_PATH].filter(Boolean).join(':')
}
if (existsSync(EDITORLIBS)) {
  process.env.LD_LIBRARY_PATH = [EDITORLIBS + '/usr/lib/x86_64-linux-gnu', process.env.LD_LIBRARY_PATH].filter(Boolean).join(':')
}
const APPFONTS = '/tmp/appfonts'
if (existsSync(APPFONTS + '/fonts.conf')) {
  if (!process.env.FONTCONFIG_PATH) process.env.FONTCONFIG_PATH = APPFONTS
  if (!process.env.FONTCONFIG_FILE) process.env.FONTCONFIG_FILE = APPFONTS + '/fonts.conf'
} else if (existsSync(EDITORLIBS)) {
  if (!process.env.FONTCONFIG_PATH) process.env.FONTCONFIG_PATH = EDITORLIBS + '/etc/fonts'
  if (!process.env.FONTCONFIG_FILE) process.env.FONTCONFIG_FILE = EDITORLIBS + '/etc/fonts/fonts.conf'
}
const SHOT_DIR = join(ROOT, 'docs', 'screenshots', 'app-test')
const REPORT_PATH = join(ROOT, 'docs', 'app-test-report.md')

if (!existsSync(OUT_MAIN)) {
  console.error('Missing out/main/index.js. Run `npm run build` first.')
  process.exit(1)
}

const results = []
const consoleErrors = []
const pageErrors = []
let app
let page
let stub
let stubUrl
let projectDir
let userDataDir
let currentStep = null

function log(...args) {
  console.log(...args)
}

function recordResult(id, title, status, screenshot, detail) {
  results.push({ id, title, status, screenshot: screenshot ?? null, detail: detail ?? '' })
}

/* ------------------------------------------------------------------ */
/* Local Ollama stub                                                    */
/* ------------------------------------------------------------------ */

function splitChunks(text, size = 8) {
  const chunks = []
  for (let i = 0; i < text.length; i += size) chunks.push(text.slice(i, i + size))
  return chunks
}

async function startOllamaStub() {
  const state = {
    chatRequests: [],
    abortedStreams: 0,
    completedStreams: 0,
    tagsRequests: 0
  }

  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1')
    if (req.method === 'GET' && url.pathname === '/api/tags') {
      state.tagsRequests += 1
      res.setHeader('Content-Type', 'application/json')
      res.end(
        JSON.stringify({
          models: [
            {
              name: 'qwen2.5-coder:7b',
              size: 4680000000,
              modified_at: '2026-01-01T00:00:00.000Z',
              details: { parameter_size: '7.6B', quantization_level: 'Q4_K_M', family: 'qwen2' }
            },
            {
              name: 'llama3.2:3b',
              size: 2010000000,
              modified_at: '2026-01-01T00:00:00.000Z',
              details: { parameter_size: '3.2B', quantization_level: 'Q4_K_M', family: 'llama' }
            }
          ]
        })
      )
      return
    }
    if (req.method === 'GET' && url.pathname === '/api/version') {
      res.setHeader('Content-Type', 'application/json')
      res.end(JSON.stringify({ version: '0.12.0' }))
      return
    }
    if (req.method === 'POST' && (url.pathname === '/api/generate' || url.pathname === '/api/chat')) {
      const chunks = []
      req.on('data', (chunk) => chunks.push(chunk))
      req.on('end', () => {
        let body = {}
        try {
          body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
        } catch {
          body = {}
        }
        if (url.pathname === '/api/generate') {
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ model: body.model ?? 'stub', response: '', done: true }))
          return
        }

        const messages = Array.isArray(body.messages) ? body.messages : []
        const system = messages.find((m) => m.role === 'system')?.content ?? ''
        const lastUser = [...messages].reverse().find((m) => m.role === 'user')?.content ?? ''
        const isAgent = system.includes('coding agent inside Cometflow')
        const isInlineEdit = lastUser.includes('Edit the following code per instruction')
        const slow = lastUser.includes('[SLOW]')

        let reply
        if (isAgent && isInlineEdit) {
          reply = "export const welcome = (name: string) => `Welcome, ${name}!`\n"
        } else if (isAgent) {
          reply = JSON.stringify({
            summary: 'Add agent note',
            operations: [
              {
                path: 'AGENT_NOTE.md',
                action: 'create',
                content: '# Agent note\n\nCreated by the app test agent.\n'
              }
            ]
          })
        } else {
          reply = 'Test reply from the local stub. The chat stream is working.'
        }

        const requestRecord = {
          kind: isAgent ? (isInlineEdit ? 'inline-edit' : 'agent') : 'chat',
          slow,
          lastUser: lastUser.slice(0, 120),
          aborted: false,
          completed: false
        }
        state.chatRequests.push(requestRecord)

        const pieces = slow
          ? Array.from({ length: 24 }, (_, i) => `slow-${i}`)
          : splitChunks(reply, isAgent ? 120 : 10)

        res.writeHead(200, {
          'Content-Type': 'application/x-ndjson',
          'Cache-Control': 'no-cache'
        })