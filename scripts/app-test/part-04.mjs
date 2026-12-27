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
