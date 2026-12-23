import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, win32 } from 'node:path'
import { describe, expect, it } from 'vitest'
import { resolveLanguageServerLaunch } from './resolve-server'

function createVirtualFs(entries: Record<string, string | null>) {
  return {
    exists: (candidatePath: string) => Object.prototype.hasOwnProperty.call(entries, candidatePath),
    readTextFile: (filePath: string) => entries[filePath] ?? null
  }
}

describe('resolveLanguageServerLaunch on Windows', () => {
  it('uses the real package script with the Electron runtime and keeps spaces intact', () => {
    const resourcesPath = 'C:\\Program Files\\Cometflow IDE\\resources'
    const modulesDir = win32.join(resourcesPath, 'app.asar.unpacked', 'node_modules')
    const packageDir = win32.join(modulesDir, 'typescript-language-server')
    const entryPath = win32.join(packageDir, 'lib', 'cli.mjs')
    const shimPath = win32.join(modulesDir, '.bin', 'typescript-language-server.cmd')
    const execPath = 'C:\\Program Files\\Cometflow IDE\\Cometflow IDE.exe'

    const launch = resolveLanguageServerLaunch('typescript', {
      platform: 'win32',
      resourcesPath,
      cwd: 'D:\\work',
      execPath,
      env: { PATH: '', ComSpec: 'C:\\Windows\\System32\\cmd.exe' },
      ...createVirtualFs({
        [win32.join(packageDir, 'package.json')]: JSON.stringify({
          bin: { 'typescript-language-server': './lib/cli.mjs' }
        }),
        [entryPath]: null,
        [shimPath]: null
      })
    })

    expect(launch).toEqual({
      command: execPath,
      args: [entryPath, '--stdio'],
      env: { ELECTRON_RUN_AS_NODE: '1' }
    })
  })

  it('wraps a .cmd shim in a safely quoted cmd.exe argument list', () => {
    const resourcesPath = 'C:\\Program Files\\Cometflow IDE\\resources'
    const modulesDir = win32.join(resourcesPath, 'app.asar.unpacked', 'node_modules')
    const shimPath = win32.join(modulesDir, '.bin', 'basedpyright-langserver.cmd')

    const launch = resolveLanguageServerLaunch('python', {
      platform: 'win32',
      resourcesPath,
      cwd: 'D:\\work',
      execPath: 'C:\\Program Files\\Cometflow IDE\\Cometflow IDE.exe',
      env: { PATH: '', ComSpec: 'C:\\Windows\\System32\\cmd.exe' },
      ...createVirtualFs({ [shimPath]: null })
    })

    expect(launch).toEqual({
      command: 'C:\\Windows\\System32\\cmd.exe',
      args: ['/d', '/s', '/c', `""${shimPath}" "--stdio""`],
      windowsVerbatimArguments: true
    })
  })

  it('spawns a native .exe server directly', () => {
    const resourcesPath = 'C:\\Program Files\\Cometflow IDE\\resources'
    const modulesDir = win32.join(resourcesPath, 'app.asar.unpacked', 'node_modules')
    const exePath = win32.join(modulesDir, '.bin', 'typescript-language-server.exe')

    const launch = resolveLanguageServerLaunch('typescript', {
      platform: 'win32',
      resourcesPath,
      cwd: 'D:\\work',
      execPath: 'C:\\Program Files\\Cometflow IDE\\Cometflow IDE.exe',
      env: { PATH: '', ComSpec: 'C:\\Windows\\System32\\cmd.exe' },
      ...createVirtualFs({ [exePath]: null })
    })

    expect(launch).toEqual({ command: exePath, args: ['--stdio'] })
  })

  it('finds a .exe or .cmd server on PATH', () => {
    const pathDir = 'C:\\Tools\\Server Bin'
    const shimPath = win32.join(pathDir, 'basedpyright-langserver.cmd')

    const launch = resolveLanguageServerLaunch('python', {
      platform: 'win32',
      resourcesPath: 'C:\\Missing',
      cwd: 'D:\\work',
      env: { PATH: `C:\\Empty;${pathDir}`, ComSpec: 'C:\\Windows\\System32\\cmd.exe' },
      ...createVirtualFs({ [shimPath]: null })
    })

    expect(launch?.command).toBe('C:\\Windows\\System32\\cmd.exe')
    expect(launch?.args[3]).toBe(`""${shimPath}" "--stdio""`)
    expect(launch?.windowsVerbatimArguments).toBe(true)
  })

  it('returns null when no server binary exists', () => {
    const launch = resolveLanguageServerLaunch('python', {
      platform: 'win32',
      resourcesPath: 'C:\\Missing',
      cwd: 'C:\\Work',
      env: { PATH: 'C:\\Empty;' },
      exists: () => false,
      readTextFile: () => null
    })

    expect(launch).toBeNull()
  })

  it('rejects a package entry point that escapes the package directory', () => {
    const resourcesPath = 'C:\\Program Files\\Cometflow IDE\\resources'
    const modulesDir = win32.join(resourcesPath, 'app.asar.unpacked', 'node_modules')
    const packageDir = win32.join(modulesDir, 'typescript-language-server')
    const escapedEntryPath = ['..', '..', 'evil.js'].join('/')
    const escapedEntry = win32.resolve(packageDir, escapedEntryPath)

    const launch = resolveLanguageServerLaunch('typescript', {
      platform: 'win32',
      resourcesPath,
      cwd: 'D:\\work',
      execPath: 'C:\\Program Files\\Cometflow IDE\\Cometflow IDE.exe',
      env: { PATH: '', ComSpec: 'C:\\Windows\\System32\\cmd.exe' },
      ...createVirtualFs({
        [win32.join(packageDir, 'package.json')]: JSON.stringify({
          bin: { 'typescript-language-server': escapedEntryPath }
        }),
        [escapedEntry]: null
      })
    })

    expect(launch).toBeNull()
  })

  it('rejects a .cmd shim path that cmd.exe could expand or reinterpret', () => {
    const resourcesPath = 'C:\\Temp\\%PATH%\\resources'
    const modulesDir = win32.join(resourcesPath, 'app.asar.unpacked', 'node_modules')
    const shimPath = win32.join(modulesDir, '.bin', 'typescript-language-server.cmd')

    const launch = resolveLanguageServerLaunch('typescript', {
      platform: 'win32',
      resourcesPath,
      cwd: 'D:\\work',
      execPath: 'C:\\Program Files\\Cometflow IDE\\Cometflow IDE.exe',
      env: { PATH: '', ComSpec: 'C:\\Windows\\System32\\cmd.exe' },
      ...createVirtualFs({ [shimPath]: null })
    })

    expect(launch).toBeNull()
  })
})

describe('resolveLanguageServerLaunch on POSIX', () => {
  it('resolves a package script inside a path with spaces and runs it with the current runtime', () => {
    const base = mkdtempSync(join(tmpdir(), 'cometflow lsp '))
    try {
      const cwd = join(base, 'my project')
      const packageDir = join(cwd, 'node_modules', 'basedpyright')
      const entryPath = join(packageDir, 'langserver.index.js')
      mkdirSync(packageDir, { recursive: true })
      writeFileSync(join(packageDir, 'package.json'), JSON.stringify({ bin: { 'basedpyright-langserver': 'langserver.index.js' } }))
      writeFileSync(entryPath, '')

      const launch = resolveLanguageServerLaunch('python', {
        platform: process.platform,
        resourcesPath: '',
        cwd,
        execPath: process.execPath,
        env: { PATH: '' }
      })

      expect(launch).toEqual({
        command: process.execPath,
        args: [entryPath, '--stdio'],
        env: { ELECTRON_RUN_AS_NODE: '1' }
      })
    } finally {
      rmSync(base, { recursive: true, force: true })
    }
  })

  it('returns null when no server binary exists', () => {
    const launch = resolveLanguageServerLaunch('typescript', {
      platform: 'linux',
      resourcesPath: '',
      cwd: '/missing',
      env: { PATH: '/usr/bin:/bin' },
      exists: () => false,
      readTextFile: () => null
    })

    expect(launch).toBeNull()
  })
})
