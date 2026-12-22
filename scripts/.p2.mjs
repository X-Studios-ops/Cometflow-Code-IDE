await shoot('editor-problems.png', async (page) => {
  await page.locator('.activity-bar__item', { hasText: 'Code' }).click()
  const openFolder = page.locator('button', { hasText: 'Open Folder' })
  if (await openFolder.count()) await openFolder.first().click().catch(() => undefined)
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
  await page.mouse.move(720, 420)
  await page.waitForTimeout(600)
}, 'dark', ['.problems'])

// 3. source-control.png (light theme)
await shoot('source-control.png', async (page) => {
  await page.locator('.activity-bar__item', { hasText: 'Source' }).click()
  await page.waitForSelector('.github-panel', { timeout: 10000 })
  await page.waitForTimeout(500)
}, 'light', ['.github-panel'])

// 4. search.png (light theme)
await shoot('search.png', async (page) => {
  await page.locator('.activity-bar__item', { hasText: 'Code' }).click()
  await page.waitForTimeout(500)
  await page.keyboard.press('Control+Shift+F')
  await page.waitForSelector('.search-view', { timeout: 10000 })
  await page.locator('.search-view__input').fill('greet')
  await page.waitForTimeout(800)
}, 'light', ['.search-view'])

// 5. terminal.png (dark theme)
await shoot('terminal.png', async (page) => {
  await page.locator('.activity-bar__item', { hasText: 'Code' }).click()
  await page.waitForTimeout(500)
  await page.keyboard.press('Control+`')
  await page.waitForSelector('.terminal', { timeout: 10000 })
  await page.waitForTimeout(600)
}, 'dark', ['.terminal'])

// 6. agent.png (light theme)
await shoot('agent.png', async (page) => {
  await page.locator('.activity-bar__item', { hasText: 'Agent' }).click()
  await page.waitForSelector('.agent-panel', { timeout: 10000 })
  await page.waitForTimeout(500)
}, 'light', ['.agent-panel'])

// 7. tools.png (light theme)
await shoot('tools.png', async (page) => {
  await page.locator('.activity-bar__item', { hasText: 'Tools' }).click()
  await page.waitForSelector('.tools-panel', { timeout: 10000 })
  await page.waitForTimeout(500)
}, 'light', ['.tools-panel'])

// 8. models.png (light theme)
await shoot('models.png', async (page) => {
  await page.locator('.activity-bar__item', { hasText: 'Models' }).click()
  await page.waitForSelector('.models-panel', { timeout: 10000 })
  await page.waitForTimeout(500)
}, 'light', ['.models-panel'])

// 9. settings.png (light theme)
await shoot('settings.png', async (page) => {
  await page.locator('.activity-bar__item', { hasText: 'Code' }).click()
  await page.waitForTimeout(500)
  const settingsBtn = page.locator('button', { hasText: 'Settings' })
  if (await settingsBtn.count()) await settingsBtn.first().click()
  await page.waitForSelector('.settings-dialog', { timeout: 10000 })
  await page.waitForTimeout(500)
}, 'light', ['.settings-dialog'])

