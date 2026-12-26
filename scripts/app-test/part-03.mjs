  const buffer = await page.screenshot({ path: file, type: 'png' })
  blankCheck(buffer)
  if (currentStep) currentStep.screenshots.push(name)
  return name
}

async function waitForText(locator, text, timeout = 10000) {
  await locator.waitFor({ state: 'visible', timeout })
  const deadline = Date.now() + timeout
  while (Date.now() < deadline) {
    const content = await locator.innerText()
    if (content.includes(text)) return content
    await page.waitForTimeout(80)
  }
  throw new Error(`Timed out waiting for text "${text}" in "${await locator.innerText()}"`)
}

async function openActivity(label) {
  await page.locator(`.activity-bar__item[aria-label="${label}"]`).click()
  await page.waitForTimeout(150)
}

async function openExplorerFile(path, timeout = 10000) {
  const row = page.locator(`.explorer__row-main[title="${path}"]`)
  await row.scrollIntoViewIfNeeded().catch(() => undefined)
  await row.waitFor({ state: 'visible', timeout })
  await row.click()
}

async function activeTabTitle() {
  const tab = page.locator('.tab--active .tab__select')
  if ((await tab.count()) === 0) return null
  return tab.first().getAttribute('title')
}

async function editorLineText(lineNumber) {
  return page.evaluate((number) => {
    const normalize = (value) => (value || '').replace(/\u00a0/g, ' ')
    const lines = Array.from(document.querySelectorAll('.monaco-editor .view-lines .view-line'))
    return normalize(lines[number - 1]?.textContent ?? '')
  }, lineNumber)
}

async function editorCharRect(lineText, offset) {
  return page.evaluate(
    ({ text, offset: charOffset }) => {
      const normalize = (value) => (value || '').replace(/\u00a0/g, ' ')
      const el = Array.from(document.querySelectorAll('.monaco-editor .view-lines .view-line')).find(
        (node) => normalize(node.textContent) === text
      )
      if (!el) return null
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
      const nodes = []
      let node
      while ((node = walker.nextNode())) nodes.push(node)
      let remaining = charOffset
      let target = nodes[0]
      let targetOffset = charOffset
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
    },
    { text: lineText, offset }
  )
}

async function cursorPosition() {
  const text = await page.locator('.status-bar').innerText()
  const match = /Ln (\d+), Col (\d+)/.exec(text)
  if (!match) throw new Error('Status bar has no cursor position')
  return { line: Number(match[1]), column: Number(match[2]) }
}

async function waitForEditor(timeout = 10000) {
  await page.waitForSelector('.monaco-editor .view-lines .view-line', { timeout })
  await page.waitForTimeout(250)
}

async function auditLayout() {
  return page.evaluate(() => {
    const vw = window.innerWidth
    const vh = window.innerHeight
    const doc = document.documentElement
    const issues = []
    const layout = document.querySelector('.app__layout')
    if (!layout) return { issues: ['no .app__layout'], vw, vh }

    if (doc.scrollWidth > vw + 1) issues.push(`page horizontal overflow: ${doc.scrollWidth} > ${vw}`)
    if (document.body.scrollWidth > vw + 1) issues.push(`body horizontal overflow: ${document.body.scrollWidth} > ${vw}`)
    if (doc.scrollHeight > vh + 2) issues.push(`page vertical scroll trap: ${doc.scrollHeight} > ${vh}`)
    if (document.body.scrollHeight > vh + 2) issues.push(`body vertical scroll trap: ${document.body.scrollHeight} > ${vh}`)

    const children = Array.from(layout.children)
      .filter((el) => {
        if (el.getClientRects().length === 0) return false
        if (el.classList.contains('quick-pick')) return false
        const position = getComputedStyle(el).position
        return position !== 'fixed' && position !== 'absolute'
      })
      .map((el) => {
        const rect = el.getBoundingClientRect()
        return {
          cls: typeof el.className === 'string' ? el.className : el.tagName,
          left: rect.left,
          top: rect.top,
          right: rect.right,
          bottom: rect.bottom,
          width: rect.width,
          height: rect.height
        }
      })
      .filter((item) => item.width > 0 && item.height > 0)

    for (const item of children) {
      if (item.left < -1 || item.right > vw + 1) {
        issues.push(`${item.cls} is outside the window horizontally (${item.left.toFixed(0)}..${item.right.toFixed(0)} of ${vw})`)
      }
      if (item.top < -1 || item.bottom > vh + 1) {
        issues.push(`${item.cls} is outside the window vertically (${item.top.toFixed(0)}..${item.bottom.toFixed(0)} of ${vh})`)
      }
    }

    for (let i = 0; i < children.length; i += 1) {
      for (let j = i + 1; j < children.length; j += 1) {
        const a = children[i]
        const b = children[j]
        const overlapW = Math.min(a.right, b.right) - Math.max(a.left, b.left)
        const overlapH = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)
        if (overlapW > 4 && overlapH > 4) {
          issues.push(`overlap between ${a.cls} and ${b.cls} (${overlapW.toFixed(0)}x${overlapH.toFixed(0)})`)
        }
      }
    }

    const activity = document.querySelector('.activity-bar')?.getBoundingClientRect()
    if (activity) {
      if (activity.left < -1 || activity.top < -1 || activity.right > vw + 1 || activity.bottom > vh + 1) {
        issues.push('activity bar is cut off by the window')
      }
      const items = Array.from(document.querySelectorAll('.activity-bar__item'))
      for (const item of items) {
        const r = item.getBoundingClientRect()
        if (r.width === 0 || r.height === 0) continue
        if (r.bottom > vh + 1 || r.top < -1) {
          issues.push(`activity bar item ${item.getAttribute('aria-label')} is cut off`)
        }
      }
    }

    const status = document.querySelector('.status-bar')
    if (status) {
      const r = status.getBoundingClientRect()
      if (r.bottom > vh + 1 || r.right > vw + 1 || r.left < -1) issues.push('status bar is cut off')
      const buttons = Array.from(status.querySelectorAll('button')).filter((b) => b.getClientRects().length > 0)
      for (const button of buttons) {
        const br = button.getBoundingClientRect()
        if (br.right > vw + 1 || br.left < -1 || br.bottom > vh + 1) {
          issues.push(`status bar control "${button.textContent.trim()}" is cut off`)
        }
      }
    }

    const terminal = document.querySelector('.terminal-panel')
    if (terminal && status) {
      const tr = terminal.getBoundingClientRect()
      const sr = status.getBoundingClientRect()
      if (tr.bottom > sr.top + 2) issues.push('terminal panel overlaps the status bar')
    }

    const composer = document.querySelector('.composer-wrap')
    if (composer) {
      const r = composer.getBoundingClientRect()
      if (r.bottom > vh + 1) issues.push('chat composer is cut off at the bottom')
    }

    return { issues, vw, vh }
  })
}

async function checkLayout(label) {
  const { issues } = await auditLayout()
  if (issues.length > 0) {
    throw new Error(`Layout problems (${label}): ${issues.join('; ')}`)
  }
}

async function runStep(id, title, fn) {
  currentStep = { id, title, screenshots: [] }
  const started = Date.now()
  try {
    const detail = await fn()
    const ms = Date.now() - started
    recordResult(id, title, 'PASS', currentStep.screenshots.join(', '), `${detail ? detail + ' · ' : ''}${ms} ms`)
    log(`PASS  ${id} - ${title}${detail ? ` (${detail})` : ''} [${ms} ms]`)
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    recordResult(id, title, 'FAIL', currentStep.screenshots.join(', '), message)
    log(`FAIL  ${id} - ${title}: ${message}`)
    if (page && !page.isClosed()) {
      try {
        await shot(`fail-${id}.png`)
      } catch {
        // Best effort only.
      }
      await page.keyboard.press('Escape').catch(() => undefined)
      await page.waitForTimeout(150)
    }
  }
  currentStep = null
}

/* ------------------------------------------------------------------ */
/* Main                                                                 */
/* ------------------------------------------------------------------ */

log('Starting local Ollama stub…')
stub = await startOllamaStub()
stubUrl = stub.url
log(`Ollama stub at ${stubUrl}`)

log('Creating workspace fixture…')
const workspace = await createWorkspace()
projectDir = workspace.project

userDataDir = await mkdtemp(join(tmpdir(), 'cometflow-app-test-user-'))
await writeFile(join(userDataDir, 'settings.json'), JSON.stringify({ ollamaUrl: stubUrl }, null, 2))

await mkdir(SHOT_DIR, { recursive: true })
for (const entry of await (await import('node:fs/promises')).readdir(SHOT_DIR)) {
  if (entry.endsWith('.png')) await rm(join(SHOT_DIR, entry), { force: true })
}

log('Launching the built Electron app…')
app = await electron.launch({
  args: ['--no-sandbox', OUT_MAIN],
  env: {
    ...process.env,
    COMETFLOW_USER_DATA: userDataDir,
    ELECTRON_DISABLE_SANDBOX: '1'
  },
  timeout: 90000
})

// Renderer console and crash tracking.
const pagePromise = app.firstWindow({ timeout: 60000 })
page = await pagePromise
page.on('console', (message) => {
  if (message.type() === 'error') consoleErrors.push(message.text())
})
page.on('pageerror', (error) => {
  pageErrors.push(error.message)
})
page.on('dialog', (dialog) => {
  dialog.accept().catch(() => undefined)
})
app.process().on('exit', () => {
  if (currentStep) pageErrors.push('Electron process exited during step ' + currentStep.id)
})
await page.waitForLoadState('domcontentloaded')

// The native folder picker is replaced with the test workspace, so the app's
// real Open Folder button and IPC flow run unchanged.
await app.evaluate(({ dialog }, folder) => {
  dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] })
}, projectDir)

/* ---------------------------- Steps ---------------------------- */

await runStep('launch', 'App launch: window, renderer, no errors', async () => {
  await page.waitForSelector('#root', { timeout: 30000 })
  await page.waitForTimeout(1500)
  const title = await page.title()
  assert.equal(title, 'Cometflow IDE', 'window title')
  assert.ok(page.url().startsWith('file://'), 'renderer loaded from built files: ' + page.url())
  const info = await app.evaluate(({ BrowserWindow }) => {
    const windows = BrowserWindow.getAllWindows()
    const win = windows[0]
    return {
      count: windows.length,
      visible: win ? win.isVisible() : false,
      size: win ? win.getSize() : null
    }
  })
  assert.equal(info.count, 1, 'one app window')
  assert.equal(info.visible, true, 'window is visible')
  const bodyText = (await page.locator('body').textContent()) ?? ''
  assert.ok(bodyText.length > 200, 'window is not blank')
  assert.equal(await page.evaluate(() => typeof window.cometflow), 'object', 'preload bridge exists')
  assert.deepEqual(pageErrors, [], 'no page errors')
  assert.deepEqual(consoleErrors, [], 'no console errors')
  await checkLayout('launch')
  await shot('01-launch-welcome.png')
  return `title "${title}", size ${info.size?.join('x')}, body ${bodyText.length} chars`
})

await runStep('welcome', 'Welcome dialog closes and start screen shows', async () => {
  const onboarding = page.locator('.onboarding-modal')
  await onboarding.waitFor({ state: 'visible', timeout: 10000 })
  assert.ok((await onboarding.textContent())?.includes('Welcome to Cometflow IDE'), 'welcome text')
  await page.locator('.onboarding-modal button', { hasText: 'Get started' }).click()
  await onboarding.waitFor({ state: 'hidden', timeout: 5000 })
  await page.waitForFunction(
    () => document.querySelector('.model-picker__trigger')?.textContent?.includes('llama3.2:3b'),
    { timeout: 15000 }
  )
  const composer = page.locator('textarea[aria-label="Message"]')
  await composer.waitFor({ state: 'visible' })
  assert.ok(((await page.locator('.sidebar').textContent()) ?? '').includes('New chat'), 'chat sidebar visible')
  assert.ok(((await page.locator('.main').textContent()) ?? '').includes('New conversation'), 'start screen visible')
  await checkLayout('welcome')
  await shot('02-welcome-start.png')
  return 'onboarding closed, local model auto-selected, composer ready'
})

await runStep('open-folder', 'Open a workspace folder through the real dialog flow', async () => {
  await openActivity('Code')
  const openFolder = page.locator('.editor-empty button', { hasText: 'Open Folder' })
  await openFolder.waitFor({ state: 'visible', timeout: 10000 })
  await openFolder.click()
  await page.waitForSelector('.sidebar--explorer', { timeout: 10000 })
  await page.waitForSelector('.explorer__row-main[title="README.md"]', { timeout: 10000 })
  const status = page.locator('.status-bar')
  await status.waitFor({ state: 'visible', timeout: 5000 })
  const statusText = (await status.textContent()) ?? ''
  assert.ok(statusText.includes('Ln') && statusText.includes('No file'), 'status bar shows empty state')
  const mainText = (await page.locator('.editor-main').textContent()) ?? ''
  assert.ok(mainText.includes('Start editing in project'), 'editor empty state for folder')
  const rootName = await page.evaluate(() => window.cometflow.project.readFile('README.md').then((r) => r.content.length))
  assert.ok(rootName > 20, 'main process reads files from the opened folder')
  await checkLayout('open folder')
