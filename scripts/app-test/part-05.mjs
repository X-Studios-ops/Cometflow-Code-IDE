  await page.keyboard.press('Control+f')
  await page.waitForTimeout(1000)
  await page.waitForSelector('.find-widget.visible', { state: 'visible', timeout: 5000 })
  await page.keyboard.type('line40')
  await page.waitForTimeout(700)
  const findText = await page.locator('.find-widget').innerText()
  assert.ok(/1\s*(of|\/)\s*1|1 result/i.test(findText) || findText.includes('1 of 1'), 'find widget shows a match: ' + findText.replace(/\n/g, ' '))
  await page.keyboard.press('Enter')
  await page.waitForTimeout(200)
  await checkLayout('find widget')
  await shot('08-editor-find.png')
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => !document.querySelector('.find-widget.visible'), { timeout: 5000 })
  return 'find widget found line40'
})

await runStep('quick-open', 'Ctrl+P quick open jumps to a file', async () => {
  await page.keyboard.press('Control+p')
  await page.waitForSelector('.quick-pick[aria-label="Quick open file"]', { timeout: 5000 })
  await page.keyboard.type('style')
  await page.waitForTimeout(300)
  const picker = page.locator('.quick-pick[aria-label="Quick open file"]')
  assert.ok((await picker.innerText()).includes('styles.css'), 'quick open lists styles.css')
  await shot('09-quick-open.png')
  await page.keyboard.press('Enter')
  await page.waitForSelector('.tab--active .tab__select[title="styles.css"]', { timeout: 8000 })
  await waitForEditor()
  assert.equal(await activeTabTitle(), 'styles.css', 'quick open opened styles.css')
  return 'opened styles.css'
})

await runStep('command-palette', 'Ctrl+Shift+P command palette runs a command', async () => {
  await page.keyboard.press('Control+Shift+P')
  await page.waitForSelector('.quick-pick[aria-label="Command palette"]', { timeout: 5000 })
  await page.keyboard.type('Toggle Problems Panel')
  await page.waitForTimeout(250)
  const palette = page.locator('.quick-pick[aria-label="Command palette"]')
  assert.ok((await palette.innerText()).includes('Toggle Problems Panel'), 'palette lists the command')
  await checkLayout('command palette')
  await shot('10-command-palette.png')
  await page.keyboard.press('Enter')
  await page.waitForSelector('.problems', { state: 'visible', timeout: 5000 })
  return 'Toggle Problems Panel ran from the palette'
})

await runStep('problems-panel', 'Problems panel shows real diagnostics', async () => {
  await openExplorerFile('src/broken.ts')
  await waitForEditor()
  await page.waitForFunction(
    () => {
      const status = document.querySelector('.status-bar')?.textContent ?? ''
      return /[1-9]\d* (error|warning|note)/.test(status)
    },
    { timeout: 15000 }
  )
  const panel = page.locator('.problems')
  await panel.waitFor({ state: 'visible' })
  await page.waitForFunction(() => document.querySelectorAll('.problems__item').length > 0, { timeout: 15000 })
  const panelText = (await panel.textContent()) ?? ''
  assert.ok(panelText.includes('Problems'), 'panel title')
  assert.ok((await page.locator('.problems__item').count()) >= 1, 'problem row listed')
  await page.locator('.problems__item').first().click()
  await page.waitForTimeout(300)
  assert.equal(await activeTabTitle(), 'src/broken.ts', 'clicking a problem opens the file')
  await checkLayout('problems panel')
  await shot('11-problems-panel.png')
  await page.locator('.problems button[aria-label="Close problems panel"]').click()
  await page.waitForSelector('.problems', { state: 'hidden', timeout: 5000 })
  return 'syntax error shown in Problems and status bar'
})

await runStep('project-search', 'Search across the project finds matches in files', async () => {
  await page.locator('.status-bar button', { hasText: 'Search' }).click()
  await page.waitForSelector('.sidebar--search', { timeout: 5000 })
  const input = page.locator('input[aria-label="Search text"]')
  await input.fill('greet')
  await page.waitForFunction(
    () => {
      const text = document.querySelector('.sidebar--search')?.textContent ?? ''
      return text.includes('index.ts') && text.includes('app.py')
    },
    undefined,
    { timeout: 12000 }
  )
  const text = await page.locator('.sidebar--search').innerText()
  assert.ok(text.includes('index.ts') && text.includes('app.py'), 'matches in index.ts and app.py')
  const hits = await page.locator('.sidebar--search mark.search-hit').count()
  assert.ok(hits >= 2, 'highlighted hits: ' + hits)
  await checkLayout('project search')
  await shot('12-project-search.png')
  await page.locator('.sidebar--search button[aria-label="Close search"]').click()
  await page.waitForSelector('.sidebar--explorer', { timeout: 5000 })
  return `matches highlighted: ${hits}`
})

await runStep('packages-panel', 'Packages panel opens without errors', async () => {
  await openActivity('Packages')
  await page.waitForSelector('.packages-view', { timeout: 10000 })
  await page.waitForFunction(() => document.querySelectorAll('.pkg-card').length >= 2, { timeout: 60000 })
  const text = await page.locator('.packages-view').innerText()
  assert.ok(text.includes('Install and manage packages'), 'packages heading')
  const cards = await page.locator('.pkg-card').count()
  assert.ok(cards >= 2, 'python and node cards: ' + cards)
  assert.equal(await page.locator('.pkg-card[aria-label="Node packages · package.json"]').count(), 1, 'node packages card')
  await checkLayout('packages panel')
  await shot('13-packages-panel.png')
  return `${cards} package cards rendered`
})

await runStep('tabs', 'Tabs open, switch, close, and close all', async () => {
  await openActivity('Code')
  await page.waitForSelector('.tab-bar', { timeout: 5000 })
  const before = await page.locator('.tab').count()
  assert.ok(before >= 6, 'multiple tabs open: ' + before)

  // Switch tabs.
  await page.locator('.tab__select[title="styles.css"]').click()
  await waitForEditor()
  assert.equal(await activeTabTitle(), 'styles.css', 'switched to styles.css')
  await checkLayout('tabs open')
  await shot('14-tabs.png')

  // Close one tab with its close button; dirty broken.ts needs confirm if present.
  const target = (await page.locator('.tab__select[title="styles.css"]').count()) ? 'styles.css' : await activeTabTitle()
  const closeButton = page.locator(`.tab button.tab__close[aria-label^="Close ${target.split('/').pop()}"]`).first()
  await closeButton.click()
  await page.waitForFunction(
    (title) => !document.querySelector(`.tab__select[title="${title}"]`),
    'styles.css',
    { timeout: 5000 }
  )

  // Close all through the command palette.
  await page.keyboard.press('Control+Shift+P')
  await page.waitForSelector('.quick-pick[aria-label="Command palette"]', { timeout: 5000 })
  await page.keyboard.type('Close All Tabs')
  await page.waitForTimeout(250)
  await page.keyboard.press('Enter')
  // broken.ts was never edited, so normally no confirm appears. Handle one if it does.
  if (await page.locator('.editor-dialog').count()) {
    const discard = page.locator('.editor-dialog button', { hasText: /Close all without saving/ })
    if (await discard.count()) await discard.first().click()
  }
  await page.waitForFunction(() => document.querySelectorAll('.tab').length === 0, undefined, { timeout: 8000 })
  await page.waitForSelector('.editor-empty', { timeout: 5000 })
  assert.equal(await page.locator('.tab').count(), 0, 'all tabs closed')
  return `switched, closed one of ${before}, closed all`
})

await runStep('terminal', 'Terminal runs real commands, splits, shows output, and kills', async () => {
  await openExplorerFile('src/index.ts')
  await waitForEditor()
  await page.locator('.status-bar button[title="Show or hide the terminal"]').click()
  await page.waitForSelector('.terminal-panel', { timeout: 8000 })
  const commandInput = page.locator('input[aria-label="Terminal command"]')
  await commandInput.waitFor({ state: 'visible', timeout: 10000 })

  await commandInput.fill('echo hi')
  await commandInput.press('Enter')
  await page.waitForFunction(
    () => (document.querySelector('.terminal-output')?.textContent ?? '').includes('hi'),
    { timeout: 10000 }
  )
  const firstOutput = await page.locator('.terminal-output').first().innerText()
  const echoLines = firstOutput.split('\n').filter((l) => l.trim() === 'hi')
  assert.ok(echoLines.length >= 1, 'echo hi output present')

  await commandInput.fill('pwd')
  await commandInput.press('Enter')
  await page.waitForFunction(
