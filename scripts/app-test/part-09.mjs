    undefined,
    { timeout: 30000 }
  )
  const nodes = await page.locator('.visualizer__svg g rect').count()
  assert.ok(nodes >= 2, 'graph renders nodes: ' + nodes)
  const zoomBefore = await page.locator('.visualizer__zoom').innerText()
  await page.locator('button[aria-label="Zoom in"]').click()
  const zoomAfter = await page.locator('.visualizer__zoom').innerText()
  assert.notEqual(zoomAfter, zoomBefore, 'zoom in changes the zoom label')
  await checkLayout('visualizer')
  await shot('28-visualizer.png')
  return `${nodes} graph nodes, zoom ${zoomBefore} -> ${zoomAfter}`
})

await runStep('settings', 'Settings: theme light/dark and editor font size (zoom)', async () => {
  await openActivity('Chat')
  await page.waitForSelector('.sidebar__settings[title="Settings"]', { timeout: 8000 })
  await page.locator('.sidebar__settings[title="Settings"]').click()
  await page.waitForSelector('.settings-modal[open]', { timeout: 5000 })

  // Application theme dark.
  await page.locator('section[aria-labelledby="settings-app-theme-title"] button', { hasText: 'Dark' }).click()
  await page.locator('.settings-modal button[type="submit"]').click()
  await page.waitForSelector('.settings-modal', { state: 'hidden', timeout: 8000 })
  await page.waitForFunction(() => document.documentElement.dataset.appTheme === 'dark', { timeout: 5000 })
  await checkLayout('settings dark theme')
  await shot('29-settings-dark-theme.png')

  // Editor font size (zoom) and light theme.
  await page.locator('.sidebar__settings[title="Settings"]').click()
  await page.waitForSelector('.settings-modal[open]', { timeout: 5000 })
  await page.locator('section[aria-labelledby="settings-app-theme-title"] button', { hasText: 'Light' }).click()
  await page.locator('#settings-editor-font-size').evaluate((el, value) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
    setter.call(el, String(value))
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
  }, 16)
  await page.waitForFunction(() => document.querySelector('#settings-editor-font-size')?.value === '16', { timeout: 3000 })
  await page.locator('.settings-modal button[type="submit"]').click()
  await page.waitForSelector('.settings-modal', { state: 'hidden', timeout: 8000 })
  await page.waitForFunction(() => document.documentElement.dataset.appTheme === 'light', { timeout: 5000 })
  const saved = JSON.parse(await readFile(join(userDataDir, 'settings.json'), 'utf8'))
  assert.equal(saved.appTheme, 'light', 'light theme saved')
  assert.equal(saved.editorFontSize, 16, 'font size saved')
  await checkLayout('settings light theme')
  await shot('30-settings-light-theme.png')

  // Applied to a real editor file.
  await openActivity('Code')
  if ((await page.locator('.tab__select[title="README.md"]').count()) === 0) {
    await openExplorerFile('README.md')
    await waitForEditor()
  } else {
    await page.locator('.tab__select[title="README.md"]').click()
    await waitForEditor()
  }
  if (await page.locator('.editor-breadcrumbs button', { hasText: 'Edit' }).count()) {
    await page.locator('.editor-breadcrumbs button', { hasText: 'Edit' }).click()
    await waitForEditor()
  }
  const fontSize = await page.evaluate(() => {
    const line = document.querySelector('.monaco-editor .view-lines .view-line')
    return line ? parseFloat(getComputedStyle(line).fontSize) : 0
  })
  assert.equal(fontSize, 16, 'editor uses the saved 16px font size')
  return 'dark and light app theme + 16px editor zoom persisted and applied'
})

await runStep('layout-default', 'Layout audit at the default window size', async () => {
  const vp = await page.evaluate(() => ({ w: window.innerWidth, h: window.innerHeight }))
  await checkLayout('default size code view')
  await openActivity('Chat')
  await checkLayout('default size chat view')
  await openActivity('Agent')
  await checkLayout('default size agent view')
  await openActivity('Models')
  await page.waitForSelector('.models-view', { timeout: 8000 })
  await checkLayout('default size models view')
  await openActivity('Code')
  await checkLayout('default size code view again')
  await shot('31-layout-default.png')
  return `window ${vp.w}x${vp.h}, code/chat/agent/models have no overflow or overlap`
})

await runStep('layout-small', 'Layout audit at the minimum window size', async () => {
  await app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows()[0]
    win.setSize(1024, 660)
  })
  await page.waitForTimeout(600)
  const vp = await page.evaluate(() => ({ w: window.innerWidth, h: window.innerHeight }))
  assert.ok(vp.w <= 1030 && vp.h <= 700, 'window resized to a small size: ' + vp.w + 'x' + vp.h)

  await openActivity('Code')
  if ((await page.locator('.tab').count()) === 0) {
    await openExplorerFile('src/index.ts')
    await waitForEditor()
  }
  await checkLayout('small size code view')
  await shot('32-layout-small-code.png')

  await openActivity('Chat')
  await page.waitForSelector('textarea[aria-label="Message"]', { timeout: 5000 })
  await checkLayout('small size chat view')
  await shot('33-layout-small-chat.png')

  await openActivity('Source')
  await page.waitForSelector('.git-section[aria-label="Repository"]', { timeout: 8000 })
  await checkLayout('small size source view')
  await openActivity('Code')

  await app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows()[0]
    win.setSize(1360, 880)
  })
  await page.waitForTimeout(500)
  return `code/chat/source clean at ${vp.w}x${vp.h}`
})

await runStep('runtime-clean', 'No console errors, no page errors, app still running', async () => {
  assert.deepEqual(pageErrors, [], 'page errors: ' + pageErrors.join(' | '))
  assert.deepEqual(consoleErrors, [], 'console errors: ' + consoleErrors.join(' | '))
  const alive = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((win) => !win.isDestroyed() && win.isVisible()))
  assert.equal(alive, true, 'app window still open')
  assert.equal(await page.locator('.startup-error').count(), 0, 'no startup error screen')
  return 'no renderer errors during the full run'
})

/* ---------------------------- Report ---------------------------- */

const passed = results.filter((r) => r.status === 'PASS').length
const failed = results.filter((r) => r.status !== 'PASS').length

function escapeCell(value) {
  return String(value ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ')
}

const report = `# Cometflow IDE app test report

Generated by \`npm run test:app\` on ${new Date().toISOString().slice(0, 10)} against the built Electron app (\`out/main/index.js\`, \`out/preload/index.js\`, \`out/renderer/\`).

- Result: **${passed} passed, ${failed} failed** of ${results.length} steps
- Environment: Electron ${await app.evaluate(() => process.versions.electron).catch(() => 'unknown')}, Node ${process.version}, ${process.platform}
- AI provider: local Ollama HTTP stub (speaks \`/api/tags\`, \`/api/version\`, \`/api/chat\` NDJSON). No real model and no provider key was used.
- Workspace: a real temp folder with a real local git repository (branch \`main\`, one modified file), opened through the app's Open Folder button and real native-dialog IPC.
- Every screenshot is saved under \`docs/screenshots/app-test/\`. A step passes only when its assertions pass.

| # | Step | Result | Screenshot(s) | Detail |
|---|------|--------|---------------|--------|
${results.map((r, i) => `| ${i + 1} | ${escapeCell(r.title)} (\`${r.id}\`) | ${r.status} | ${r.screenshot ? r.screenshot.split(', ').map((s) => '`' + s + '`').join(', ') : '—'} | ${escapeCell(r.detail)} |`).join('\n')}

## Not run because a provider key or account is missing (not faked)

- Cloud models (Google Gemini, OpenAI, Anthropic, OpenRouter free-tier models): no API key is saved, so no cloud reply is requested. The Models picker only checks that the free-model group and tier badges render and that no cloud models are listed without keys.
- Deploy to Vercel or Cloudflare Pages: no deploy token is saved. The panel is checked for its empty-token message and its "Save a deploy token in Settings first" guard. Nothing is uploaded.
- GitHub sign-in, push, pull and PR actions: no GitHub account/token is connected in the test profile. Only local git branch and status are verified against the real local repository.
- Real Ollama model quality is not checked; chat, agent and inline edit are verified end to end through the local HTTP stub.

## Notes

- Settings has no separate application zoom or UI-scale control. Zoom is covered by the editor font size setting (applied to Monaco and checked) and the Visualizer zoom; interface size is covered by the default and minimum window-size layout audits.
- Screenshots in this folder are additional to the main UI screenshot set; \`npm run shot-check\` still checks \`docs/screenshots/*.png\`, and this script runs the same blank-pixel check on every app-test screenshot.
`

await writeFile(REPORT_PATH, report, 'utf8')

log('')
log(`App test finished: ${passed} passed, ${failed} failed. Report: docs/app-test-report.md`)

