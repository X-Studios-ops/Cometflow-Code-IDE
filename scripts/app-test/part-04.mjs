  await shot('03-open-folder.png')
  return 'explorer, editor and status bar visible'
})

await runStep('explorer-files', 'Explorer opens folders and files of every type', async () => {
  const iconCount = await page.locator('.explorer__row .file-icon').count()
  assert.ok(iconCount >= 8, 'file/folder icons render: ' + iconCount)

  const srcRow = page.locator('.explorer__row-main[title="src"]')
  await srcRow.click()
  await page.waitForSelector('.explorer__row-main[title="src/index.ts"]', { timeout: 10000 })
  assert.equal(await page.locator('.explorer__row[aria-expanded="true"]').count() >= 1, true, 'folder expanded')

  const cases = [
    ['index.html', 'HTML', '.monaco-editor'],
    ['src/index.ts', 'TypeScript', '.monaco-editor'],
    ['app.py', 'Python', '.monaco-editor'],
    ['styles.css', 'CSS', '.monaco-editor'],
    ['data.json', 'JSON', '.monaco-editor'],
    ['README.md', 'Markdown', '.monaco-editor']
  ]
  for (const [path, language, selector] of cases) {
    await openExplorerFile(path)
    await page.waitForSelector(selector, { timeout: 10000 })
    await waitForEditor()
    assert.equal(await activeTabTitle(), path, 'active tab for ' + path)
    const statusText = await page.locator('.status-bar').innerText()
    assert.ok(statusText.includes(language), `status bar language for ${path}: ${statusText.replace(/\n/g, ' ')}`)
    const preview = await page.evaluate(() => {
      const lines = Array.from(document.querySelectorAll('.monaco-editor .view-lines .view-line'))
      return lines.map((el) => el.textContent).join('\n')
    })
    assert.ok(preview.trim().length > 0, 'file content rendered for ' + path)
  }
  const tabs = await page.locator('.tab').count()
  assert.equal(tabs, 6, 'six file tabs open')
  await checkLayout('explorer files')
  await shot('04-explorer-files.png')
  return '6 file types opened, icons and languages verified'
})

await runStep('editor-edit-save', 'Editor: click middle of line, type, undo, redo, Ctrl+S save', async () => {
  await page.locator('.tab__select[title="src/index.ts"]').click()
  await waitForEditor()
  const line = '  return \'Hello, \' + name'
  const offset = 12
  const rect = await editorCharRect(line, offset)
  assert.ok(rect, 'target line is visible')
  await page.mouse.click(rect.x + Math.min(2, rect.width / 4), rect.y + rect.height / 2)
  await page.waitForTimeout(150)
  const pos = await cursorPosition()
  assert.deepEqual(pos, { line: 2, column: offset + 1 }, 'click placed the caret mid-line')

  const typed = 'ZZZ'
  await page.keyboard.type(typed)
  await page.waitForTimeout(150)
  const expectedLine = line.slice(0, offset) + typed + line.slice(offset)
  assert.equal(await editorLineText(2), expectedLine, 'typed text appears on line 2')
  await page.waitForSelector('.tab--dirty .tab__dirty', { timeout: 5000 })

  // Undo and redo through real key presses.
  await page.keyboard.press('Control+z')
  await page.waitForTimeout(200)
  assert.equal(await editorLineText(2), line, 'undo restores the line')
  await page.keyboard.press('Control+y')
  await page.waitForTimeout(200)
  const afterRedo = await editorLineText(2)
  assert.ok(afterRedo.includes(typed), 'redo brings the typed text back: ' + afterRedo)

  await page.keyboard.press('Control+s')
  await page.waitForFunction(() => !document.querySelector('.tab--dirty'), { timeout: 8000 })
  const onDisk = await readFile(join(projectDir, 'src', 'index.ts'), 'utf8')
  assert.ok(onDisk.includes(typed), 'Ctrl+S wrote the edit to disk')
  assert.equal(await page.locator('.tab--dirty').count(), 0, 'dirty dot cleared')
  await checkLayout('editor save')
  await shot('05-editor-saved.png')
  return 'caret at Ln 2 Col 13, undo/redo and disk save verified'
})

await runStep('editor-tabs-caret-scroll', 'Tab switch restores caret and scroll position', async () => {
  await page.keyboard.press('Control+p')
  await page.waitForSelector('.quick-pick', { timeout: 5000 })
  await page.keyboard.type('long.ts')
  await page.waitForTimeout(250)
  await page.keyboard.press('Enter')
  await page.waitForSelector('.tab--active .tab__select[title="src/long.ts"]', { timeout: 8000 })
  await waitForEditor()

  // Put the caret in the middle of a line and scroll the editor down with the wheel.
  const targetLine = 'export const line40 = 40'
  const rect = await editorCharRect(targetLine, 12)
  assert.ok(rect, 'line 40 is visible')
  await page.mouse.click(rect.x + 1, rect.y + rect.height / 2)
  await page.waitForTimeout(150)
  const posBefore = await cursorPosition()
  assert.equal(posBefore.line, 40, 'caret placed on line 40')
  const scroller = page.locator('.monaco-editor .monaco-scrollable-element').first()
  const scrollerBox = await scroller.boundingBox()
  assert.ok(scrollerBox, 'editor scroller exists')
  await page.mouse.move(scrollerBox.x + scrollerBox.width / 2, scrollerBox.y + scrollerBox.height / 2)
  await page.mouse.wheel(0, 260)
  await page.waitForTimeout(300)
  const scrollBefore = await page.evaluate(() => {
    const top = document.querySelector('.monaco-editor .lines-content')?.style.top ?? '0px'
    return Math.abs(parseFloat(top))
  })
  assert.ok(scrollBefore > 20, 'editor scrolled: ' + scrollBefore)

  // Switch to another tab and back.
  await page.locator('.tab__select[title="src/index.ts"]').click()
  await waitForEditor()
  assert.equal(await activeTabTitle(), 'src/index.ts', 'switched to index.ts')
  await page.locator('.tab__select[title="src/long.ts"]').click()
  await waitForEditor()
  const posAfter = await cursorPosition()
  assert.deepEqual(posAfter, posBefore, 'caret restored after tab switch')
  const scrollAfter = await page.evaluate(() => {
    const top = document.querySelector('.monaco-editor .lines-content')?.style.top ?? '0px'
    return Math.abs(parseFloat(top))
  })
  assert.ok(Math.abs(scrollAfter - scrollBefore) <= 6, `scroll restored (${scrollBefore} -> ${scrollAfter})`)
  await checkLayout('tab restore')
  await shot('06-tabs-caret-restored.png')
  return `caret Ln ${posAfter.line} Col ${posAfter.column}, scroll ${Math.round(scrollAfter)} restored`
})

await runStep('editor-wordwrap-fontsize', 'Word wrap and editor font size change', async () => {
  const wrapButton = page.locator('.status-bar button', { hasText: /^Wrap$/ }).first()
  await wrapButton.click()
  await page.waitForFunction(
    () => document.querySelector('.status-bar button[title="Word wrap is on"]')?.getAttribute('aria-pressed') === 'true',
    { timeout: 5000 }
  )

  const sizeBefore = await page.evaluate(() => {
    const line = document.querySelector('.monaco-editor .view-lines .view-line')
    return line ? parseFloat(getComputedStyle(line).fontSize) : 0
  })
  assert.ok(sizeBefore >= 10, 'font size before change: ' + sizeBefore)

  // Run a real command palette command to increase the font size.
  await page.keyboard.press('Control+Shift+P')
  await page.waitForSelector('.quick-pick[aria-label="Command palette"]', { timeout: 5000 })
  await page.keyboard.type('Increase Font Size')
  await page.waitForTimeout(250)
  await page.keyboard.press('Enter')
  await page.waitForFunction(
    (before) => {
      const line = document.querySelector('.monaco-editor .view-lines .view-line')
      return line ? parseFloat(getComputedStyle(line).fontSize) > before : false
    },
    sizeBefore,
    { timeout: 8000 }
  )
  const sizeAfter = await page.evaluate(() => {
    const line = document.querySelector('.monaco-editor .view-lines .view-line')
    return line ? parseFloat(getComputedStyle(line).fontSize) : 0
  })
  const saved = JSON.parse(await readFile(join(userDataDir, 'settings.json'), 'utf8'))
  assert.equal(saved.editorWordWrap, true, 'word wrap saved in settings')
  assert.ok(saved.editorFontSize > sizeBefore, `font size saved: ${saved.editorFontSize}`)
  await checkLayout('word wrap and font size')
  await shot('07-wordwrap-fontsize.png')
  return `wrap on, font ${sizeBefore}px -> ${sizeAfter}px`
})

await runStep('editor-find', 'Ctrl+F find inside the current file', async () => {
  await page.locator('.tab__select[title="src/long.ts"]').click()
  await waitForEditor()
  await page.locator('.monaco-editor .view-lines').click({ position: { x: 120, y: 60 } })
