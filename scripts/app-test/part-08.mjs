      return text.includes('Hello from the app test') && text.includes('Test reply from the local stub')
    },
    { timeout: 8000 }
  )
  const history = await page.locator('.main__scroll').innerText()
  assert.ok(history.includes('Please [SLOW] stream a long answer'), 'second user message kept in history')
  const workspaceJson = JSON.parse(await readFile(join(userDataDir, 'workspace.json'), 'utf8'))
  const thread = workspaceJson.threads.find((item) => item.title.includes('Hello from the app test'))
  assert.ok(thread && thread.messages.length >= 4, 'thread and messages saved to workspace.json')
  await checkLayout('chat history')
  await shot('20-ai-chat-history.png')
  return 'streamed reply, Stop aborted stream, history kept'
})

await runStep('agent-panel', 'Agent panel runs steps and Stop cancels a task', async () => {
  await openActivity('Agent')
  await page.waitForSelector('.agent-panel', { timeout: 8000 })
  await page.locator('#agent-prompt').fill('Create AGENT_NOTE.md with a short note')
  await page.locator('.agent-panel button', { hasText: 'Run agent' }).click()
  await page.waitForSelector('.agent-panel__review', { timeout: 15000 })
  const summary = await page.locator('.agent-panel__summary').innerText()
  assert.ok(summary.includes('Add agent note'), 'plan summary shown: ' + summary)
  const reviewText = await page.locator('.agent-panel__review').innerText()
  assert.ok(reviewText.includes('AGENT_NOTE.md'), 'plan lists AGENT_NOTE.md')
  const timeline = await page.locator('.agent-panel details.agent-panel__card').first().textContent()
  assert.ok(timeline.includes('status: thinking') && timeline.includes('status: reading') && timeline.includes('status: ready'), 'activity timeline records steps: ' + timeline)
  const existed = existsSync(join(projectDir, 'AGENT_NOTE.md'))
  assert.equal(existed, false, 'nothing is written before Apply')
  await checkLayout('agent plan')
  await shot('21-agent-plan.png')

  // Stop a slow task and check it is really cancelled.
  await page.locator('#agent-mode').selectOption('ask')
  await page.locator('#agent-prompt').fill('[SLOW] write a very long answer that we will stop')
  await page.locator('.agent-panel button', { hasText: 'Run agent' }).click()
  const stop = page.locator('.agent-panel button', { hasText: /^Stop$/ })
  await stop.waitFor({ state: 'visible', timeout: 8000 })
  await page.waitForFunction(
    () => (document.querySelector('.agent-panel')?.textContent ?? '').includes('status: reading'),
    undefined,
    { timeout: 10000 }
  )
  await page.waitForTimeout(600)
  await stop.click()
  await stop.waitFor({ state: 'hidden', timeout: 8000 })
  await page.waitForFunction(
    () => {
      const err = document.querySelector('.agent-panel__error')?.textContent ?? ''
      return err.includes('Stopped')
    },
    undefined,
    { timeout: 8000 }
  )
  const agentSlow = stub.state.chatRequests.filter((r) => r.kind === 'agent' && r.slow).pop()
  assert.ok(agentSlow, 'stub received the slow agent task')
  assert.equal(agentSlow.aborted, true, 'agent stream was cancelled')
  assert.equal(await page.locator('.agent-panel button', { hasText: 'Run agent' }).isEnabled(), true, 'agent can run again after Stop')
  await checkLayout('agent stopped')
  await shot('22-agent-stopped.png')
  return 'plan showed thinking/reading/ready steps; Stop cancelled the slow task'
})

await runStep('deploy-panel', 'Deploy panel shows empty token state honestly', async () => {
  await openActivity('Deploy')
  await page.waitForSelector('.deploy-panel', { timeout: 8000 })
  const panel = page.locator('.deploy-panel')
  const text = await panel.innerText()
  assert.ok(text.includes('No token saved'), 'empty token message shown')
  await panel.locator('#deploy-project').fill('app-test-site')
  await panel.locator('button', { hasText: /^Deploy$/ }).click()
  await page.waitForSelector('.deploy-panel .ds-notice--error', { timeout: 5000 })
  const error = await panel.locator('.ds-notice--error').innerText()
  assert.ok(error.includes('Save a deploy token in Settings first'), 'deploy blocked without token: ' + error)
  assert.equal(await panel.locator('.deploy-panel__status').count(), 0, 'no fake deployment progress')
  await checkLayout('deploy panel')
  await shot('23-deploy-empty-token.png')
  return 'empty token state and blocked deploy verified; no token faked'
})

await runStep('inline-edit', 'Inline edit asks the model and applies a replacement', async () => {
  await openActivity('Code')
  await page.waitForSelector('.sidebar--explorer', { timeout: 5000 })
  if ((await page.locator('.tab__select[title="src/index.ts"]').count()) === 0) {
    await openExplorerFile('src/index.ts')
  } else {
    await page.locator('.tab__select[title="src/index.ts"]').click()
  }
  await waitForEditor()
  await page.locator('.monaco-editor .view-lines').click({ position: { x: 140, y: 40 } })
  await page.keyboard.press('Control+a')
  await page.waitForTimeout(250)
  await page.keyboard.press('Control+k')
  await page.waitForSelector('[aria-label="Inline edit"]', { timeout: 8000 })
  await page.locator('input[aria-label="Inline edit instruction"]').fill('Rewrite as a welcome template literal')
  await page.locator('[aria-label="Inline edit"] button', { hasText: 'Apply' }).click()
  await page.waitForSelector('[aria-label="Inline edit diff"]', { timeout: 15000 })
  const diff = await page.locator('[aria-label="Inline edit diff"]').innerText()
  assert.ok(diff.includes('Welcome'), 'model replacement appears in the diff: ' + diff)
  await checkLayout('inline edit')
  await shot('24-inline-edit.png')
  await page.locator('[aria-label="Inline edit"] button', { hasText: 'Accept' }).click()
  await page.waitForSelector('[aria-label="Inline edit"]', { state: 'hidden', timeout: 5000 })
  await waitForEditor()
  const editorText = await page.evaluate(() => {
    const lines = Array.from(document.querySelectorAll('.monaco-editor .view-lines .view-line'))
    return lines.map((el) => el.textContent).join('\n')
  })
  assert.ok(editorText.includes('Welcome'), 'accepted replacement inserted into the editor')
  return 'diff contained Welcome and Accept inserted it'
})

await runStep('markdown-preview', 'Markdown preview renders README', async () => {
  await openExplorerFile('README.md')
  await waitForEditor()
  await page.locator('.editor-breadcrumbs button', { hasText: 'Preview' }).click()
  await page.waitForSelector('.markdown-preview h1', { timeout: 8000 })
  const preview = page.locator('.markdown-preview')
  const text = await preview.innerText()
  assert.ok(text.includes('Cometflow App Test'), 'heading rendered')
  assert.ok(text.includes('Fast editor') && text.includes('Local chat'), 'list rendered')
  assert.ok((await preview.locator('pre, code').count()) >= 1, 'code block rendered')
  await checkLayout('markdown preview')
  await shot('25-markdown-preview.png')
  await page.locator('.editor-breadcrumbs button', { hasText: 'Edit' }).click()
  await waitForEditor()
  return 'heading, list and code block rendered'
})

await runStep('notebook-viewer', 'Notebook viewer renders cells and outputs', async () => {
  await openExplorerFile('notebook.ipynb')
  await page.waitForSelector('.notebook-viewer .notebook-cell', { timeout: 8000 })
  const cells = await page.locator('.notebook-viewer .notebook-cell').count()
  const outputs = await page.locator('.notebook-viewer .notebook-output').count()
  assert.equal(cells, 2, 'two notebook cells')
  assert.equal(outputs, 1, 'one notebook output')
  const text = await page.locator('.notebook-viewer').innerText()
  assert.ok(text.includes('hello from notebook'), 'stream output text shown')
  await checkLayout('notebook viewer')
  await shot('26-notebook-viewer.png')
  return '2 cells, 1 output'
})

await runStep('workflow-canvas', 'Workflow canvas renders and runs steps', async () => {
  await openActivity('Flow')
  await page.waitForSelector('.workflow-panel', { timeout: 8000 })
  assert.equal(await page.locator('.wf-node').count(), 3, 'three workflow steps')
  assert.ok((await page.locator('.wf-edge').count()) >= 2, 'two edges')
  await page.locator('.workflow-panel button', { hasText: 'Add step' }).click()
  await page.waitForFunction(() => document.querySelectorAll('.wf-node').length === 4, { timeout: 5000 })
  await page.locator('.workflow-panel button', { hasText: /^Run$/ }).click()
  await waitForText(page.locator('.workflow-panel'), 'Run order:')
  await checkLayout('workflow canvas')
  await shot('27-workflow-canvas.png')
  return '3 nodes + 2 edges, added a step, Run reported the order'
})

await runStep('visualizer', 'Visualizer graph builds and zoom controls work', async () => {
  await openActivity('Graph')
  await page.waitForSelector('.visualizer', { timeout: 8000 })
  // Build the codebase index if it is not ready yet.
  const vizText = (await page.locator('.visualizer').textContent()) ?? ''
  if (vizText.includes('No index yet')) {
    const buildBtn = page.locator('.visualizer button', { hasText: 'Build index' })
    if (await buildBtn.count() > 0) await buildBtn.click()
  }
  await page.waitForFunction(
    () => {
      const svg = document.querySelector('.visualizer__svg')
      return Boolean(svg && svg.querySelectorAll('g rect').length > 0)
    },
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
