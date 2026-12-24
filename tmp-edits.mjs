import { readFileSync, writeFileSync } from 'node:fs'

function replace(path, from, to) {
  const text = readFileSync(path, 'utf8')
  if (!text.includes(from)) throw new Error('Missing text in ' + path)
  writeFileSync(path, text.replace(from, to))
}

replace('package.json', '"version": "2.2.0"', '"version": "2.2.1"')
const lock = readFileSync('package-lock.json', 'utf8')
writeFileSync('package-lock.json', lock.replace('"version": "2.2.0"', '"version": "2.2.1"').replace('"version": "2.2.0"', '"version": "2.2.1"'))
replace('scripts/mock-bridge.js', "version: '2.2.0'", "version: '2.2.1'")
replace('src/main/ipc/register-ipc.updates.test.ts', "getVersion: () => '2.2.0'", "getVersion: () => '2.2.1'")
replace('electron-builder.yml', 'win:\n  icon: build/icon.png', 'extraResources:\n  - from: build/icon.ico\n    to: icon.ico\n\nwin:\n  icon: build/icon.ico')
replace('.github/workflows/build-windows.yml', '      - name: Lint\n', '      - name: Check icon files\n        run: npx vitest run tests/icon-assets.test.ts\n\n      - name: Lint\n')
replace('.github/workflows/build-windows.yml', '      - name: Smoke test the packaged app\n', String.raw`      - name: Check that the built EXE files carry an icon resource
        shell: pwsh
        run: |
          $exes = @((Get-Item 'release\win-unpacked\Cometflow IDE.exe').FullName) + @(Get-ChildItem 'release\*.exe' | ForEach-Object { $_.FullName })
          node scripts/check-exe-icon.mjs @exes

      - name: Smoke test the packaged app
`)
replace('CHANGELOG.md', '## 2.2.0 - 2026-12-24', String.raw`## 2.2.1 - 2026-12-24

- Fixed the missing Windows app icon by replacing the corrupt build/icon.png and build/icon.ico files with valid icon files.
- The Windows window now uses build/icon.ico (shipped as an extra resource) for the taskbar and Alt-Tab.
- win.icon in electron-builder now points at build/icon.ico.
- Added unit tests that validate the PNG and every ICO frame.
- The Windows build workflow now fails early if the icon files are invalid and checks that the built EXE files contain icon resources.
- Version bump to 2.2.1. No dependency changes.

## 2.2.0 - 2026-12-24`)
replace('src/main/app-shell/window.ts', "import { isSafeExternalUrl, openExternalSafe } from './external-links'\n", String.raw`import { isSafeExternalUrl, openExternalSafe } from './external-links'

/**
 * Windows uses the ICO file for the taskbar and Alt-Tab. Packaged builds read
 * it from extraResources; development reads it from the repository.
 */
function resolveWindowIcon(): string | undefined {
  if (process.platform !== 'win32') return undefined
  return app.isPackaged
    ? join(process.resourcesPath, 'icon.ico')
    : join(app.getAppPath(), 'build', 'icon.ico')
}
`)
replace('src/main/app-shell/window.ts', `  const isWindows = process.platform === 'win32'

  const window = new BrowserWindow({`, String.raw`  const isWindows = process.platform === 'win32'
  const windowIcon = resolveWindowIcon()

  const window = new BrowserWindow({`)
replace('src/main/app-shell/window.ts', "    title: 'Cometflow IDE',\n    ...(isWindows", String.raw`    title: 'Cometflow IDE',
    ...(windowIcon ? { icon: windowIcon } : {}),
    ...(isWindows`)
