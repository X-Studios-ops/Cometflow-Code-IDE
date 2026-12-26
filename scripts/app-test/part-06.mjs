    (dir) => (document.querySelector('.terminal-output')?.textContent ?? '').includes(dir),
    projectDir,
    { timeout: 10000 }
  )

  // Split the terminal and run a command in the second shell.
  await page.locator('button[aria-label="Split terminal"]').click()
  await page.waitForSelector('.terminal-pane--secondary', { timeout: 8000 })
  const splitInput = page.locator('input[aria-label="Terminal command (split)"]')
  await splitInput.waitFor({ state: 'visible', timeout: 10000 })
  await splitInput.fill('echo split-ok')
  await splitInput.press('Enter')
  await page.waitForFunction(
    () => (document.querySelector('.terminal-pane--secondary .terminal-output')?.textContent ?? '').includes('split-ok'),
    { timeout: 10000 }
  )
  const primaryText = await page.locator('.terminal-pane').first().innerText()
  const secondaryText = await page.locator('.terminal-pane--secondary').innerText()
  assert.ok(primaryText.includes(projectDir), 'primary pane still shows pwd output')
  assert.ok(secondaryText.includes('split-ok'), 'split pane shows its own output')
  assert.notEqual(primaryText, secondaryText, 'panes have separate output')
  await checkLayout('terminal split')
  await shot('15-terminal-split.png')

  // Kill the primary shell; its pane empties while the split shell stays.
  await page.locator('button[aria-label="Stop this terminal"]').click()
  await page.waitForFunction(
    () => (document.querySelector('.terminal-pane:not(.terminal-pane--secondary)')?.textContent ?? '').includes('No terminal is open'),
    { timeout: 8000 }
  )
  await page.locator('button[aria-label="Stop the split terminal"]').click()
  await page.waitForFunction(
    () => (document.querySelector('.terminal-pane--secondary')?.textContent ?? '').includes('No shell in this pane'),
    { timeout: 8000 }
  )
  await page.locator('button[aria-label="Close split pane"]').click()
  await page.locator('button[aria-label="Hide the terminal panel"]').click()
  return 'echo hi, pwd, split echo, and stopped both shells'
})

await runStep('source-control', 'Source control reads branch and status from a real git repo', async () => {
  await openActivity('Source')
  await page.waitForSelector('.git-section[aria-label="Repository"]', { timeout: 10000 })
  await page.waitForFunction(
    () => (document.querySelector('.git-chip--branch')?.textContent ?? '').includes('main'),
    { timeout: 15000 }
  )
  const branch = await page.locator('.git-chip--branch').innerText()
  assert.ok(branch.includes('main'), 'branch chip shows main')
  // Earlier steps saved an edit to src/index.ts, so the working tree has more than one change.
  const expectedChanges = execFileSync('git', ['status', '--porcelain'], { cwd: projectDir, encoding: 'utf8' })
    .split('\n')
    .filter((line) => line.trim().length > 0).length
  assert.ok(expectedChanges >= 1, 'git reports working tree changes')
  await page.waitForFunction(
    () => {
      const changes = document.querySelector('.git-section[aria-label="Changes"]')?.textContent ?? ''
      return changes.includes('README.md') && /Changes\s*·\s*2(?!\d)/.test(changes)
    },
    { timeout: 15000 }
  )
  const changesText = await page.locator('.git-section[aria-label="Changes"]').innerText()
  assert.ok(changesText.includes('README.md'), 'status lists modified README.md')
  assert.ok(changesText.includes('index.ts'), 'status lists the edited src/index.ts')
  const alertTexts = await page.locator('.git-section [role="alert"]').allTextContents()
  const gitAlerts = alertTexts.filter((text) => !/secure storage/i.test(text) && /git (status|log|diff|commit|branch)|repository/i.test(text))
  assert.equal(gitAlerts.length, 0, 'no git error alerts: ' + JSON.stringify(alertTexts))
  await checkLayout('source control')
  await shot('16-source-control.png')
  return `branch ${branch.trim()}, ${expectedChanges} working tree changes`
})

await runStep('models-picker', 'Models picker: free groups, badges, selection, persistence', async () => {
  await openActivity('Chat')
  await page.waitForSelector('.model-picker__trigger', { timeout: 8000 })
  await page.locator('.model-picker__trigger').click()
  await page.waitForSelector('.model-picker__popover', { timeout: 8000 })
  const popover = page.locator('.model-picker__popover')
  const popText = await popover.innerText()
  assert.ok(popText.includes('2 installed models'), 'installed models listed')
  const freeList = page.locator('.model-picker__list[aria-label="Free models"]')
  await freeList.waitFor({ state: 'visible', timeout: 5000 })
  assert.ok(popText.includes('Free models'), 'free model group visible')
  assert.ok((await freeList.locator('.model-option').count()) >= 2, 'free model options listed')
  const badges = await popover.locator('.model-tier-badge').count()
  assert.ok(badges >= 2, 'free tier badges shown: ' + badges)
  const cloudCount = await page.locator('.model-picker__list[aria-label="Cloud models"]').count()
  assert.equal(cloudCount, 0, 'no cloud models without provider keys (honest empty state)')

  // Select a specific installed model and reopen to confirm the selection sticks.
  const option = page.locator('.model-picker__list[aria-label="Installed models"] .model-option', { hasText: 'qwen2.5-coder:7b' })
  await option.click()
  await page.waitForFunction(
    () => document.querySelector('.model-picker__trigger')?.textContent?.includes('qwen2.5-coder:7b'),
    { timeout: 5000 }
  )
  await page.locator('.model-picker__trigger').click()
  await page.waitForSelector('.model-picker__popover', { timeout: 5000 })
  const selected = page.locator('.model-picker__list[aria-label="Installed models"] .model-option[aria-selected="true"]')
  assert.ok((await selected.textContent())?.includes('qwen2.5-coder:7b'), 'selection marked after reopening')
  await page.waitForTimeout(250)
  const savedSettings = JSON.parse(await readFile(join(userDataDir, 'settings.json'), 'utf8'))
  assert.equal(savedSettings.selectedModel, 'qwen2.5-coder:7b', 'selection saved in settings.json')
  await checkLayout('models picker')
  await shot('17-models-picker.png')
  await page.keyboard.press('Escape')
  return '2 installed models, free group, tier badges, qwen2.5-coder:7b persisted'
})

await runStep('ai-chat', 'AI chat streams a reply, Stop works, history is kept', async () => {
  const composer = page.locator('textarea[aria-label="Message"]')
  await composer.fill('Hello from the app test')
  await composer.press('Enter')
  await page.waitForSelector('.message--user', { timeout: 5000 })
  await page.waitForFunction(
    () => {
      const replies = document.querySelectorAll('.message--assistant')
      return replies.length > 0 && (replies[replies.length - 1].textContent ?? '').includes('Test reply from the local stub')
    },
    { timeout: 12000 }
  )
  await page.waitForFunction(() => !document.querySelector('.message__status--live'), { timeout: 12000 })
  const reply = await page.locator('.message--assistant').last().innerText()
  assert.ok(reply.includes('Test reply from the local stub'), 'assistant reply streamed in')
  assert.ok((await page.locator('.thread-item__title').first().innerText()).includes('Hello from the app test'), 'thread appears in history')
  await checkLayout('chat reply')
  await shot('18-ai-chat-reply.png')

  // Send a slow prompt and press Stop while it streams.
  const requestsBefore = stub.state.chatRequests.length
  await composer.fill('Please [SLOW] stream a long answer')
  await composer.press('Enter')
  const stopButton = page.locator('button[aria-label="Stop generating"]')
  await stopButton.waitFor({ state: 'visible', timeout: 8000 })
  await page.waitForFunction(
    () => {
      const replies = document.querySelectorAll('.message--assistant')
      const last = replies[replies.length - 1]
      return Boolean(last && (last.textContent ?? '').includes('slow-'))
    },
    undefined,
    { timeout: 10000 }
  )
  await stopButton.click()
  await page.waitForSelector('.message__status', { timeout: 8000 })
  await page.waitForFunction(
    () => Array.from(document.querySelectorAll('.message__status')).some((el) => el.textContent?.trim() === 'Stopped'),
    { timeout: 8000 }
  )
  const stoppedText = await page.locator('.message--assistant').last().innerText()
  assert.ok(stoppedText.includes('Stopped'), 'reply marked Stopped')
  await page.waitForTimeout(500)
  const afterStopText = await page.locator('.message--assistant').last().innerText()
  assert.equal(afterStopText, stoppedText, 'reply does not grow after Stop')
  assert.ok(stub.state.chatRequests.length > requestsBefore, 'stub received the slow chat request')
  const slowRequest = stub.state.chatRequests[stub.state.chatRequests.length - 1]
  assert.equal(slowRequest.aborted, true, 'main process aborted the stub stream')
  await checkLayout('chat stopped')
  await shot('19-ai-chat-stopped.png')

  // New chat, then reopen the old thread and check its history is still there.
  await page.locator('.sidebar__new-chat').click()
  await page.waitForFunction(
    () => document.querySelector('.main__title')?.textContent?.includes('New conversation'),
    { timeout: 5000 }
  )
  await page.locator('.thread-item__select', { hasText: 'Hello from the app test' }).first().click()
  await page.waitForFunction(
    () => {
      const text = document.querySelector('.main__scroll')?.textContent ?? ''
