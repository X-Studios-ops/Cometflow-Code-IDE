import { describe, expect, it } from 'vitest'
import {
  appendTerminalOutput,
  cleanTerminalText,
  detectRunCommands,
  resolveShellCandidates,
  stripAnsi,
  terminalHelp
} from './terminal'

describe('shell candidates', () => {
  it('prefers PowerShell on Windows, then the Command Prompt', () => {
    const candidates = resolveShellCandidates('win32', { COMSPEC: 'C:\\Windows\\System32\\cmd.exe' })
    expect(candidates.map((item) => item.command)).toEqual([
      'powershell.exe',
      'C:\\Windows\\System32\\cmd.exe'
    ])
    expect(candidates[0]?.label).toBe('PowerShell')
    expect(candidates[1]?.label).toBe('Command Prompt')
  })

  it('falls back to cmd.exe when COMSPEC is missing or odd', () => {
    expect(resolveShellCandidates('win32', {})[1]?.command).toBe('cmd.exe')
    expect(resolveShellCandidates('win32', { COMSPEC: 'relative\\cmd.exe' })[1]?.command).toBe('cmd.exe')
  })

  it('uses the user shell first on macOS and Linux, then bash and sh', () => {
    const linux = resolveShellCandidates('linux', { SHELL: '/usr/bin/fish' })
    expect(linux.map((item) => item.command)).toEqual(['/usr/bin/fish', '/bin/bash', '/bin/sh'])
    expect(linux[0]?.label).toBe('fish')

    const mac = resolveShellCandidates('darwin', {})
    expect(mac.map((item) => item.command)).toEqual(['/bin/zsh', '/bin/bash', '/bin/sh'])

    const withBash = resolveShellCandidates('linux', { SHELL: '/bin/bash' })
    expect(withBash.map((item) => item.command)).toEqual(['/bin/bash', '/bin/sh'])
  })

  it('ignores a relative or odd SHELL value', () => {
    expect(resolveShellCandidates('linux', { SHELL: 'fish;rm' })[0]?.command).toBe('/bin/bash')
    expect(resolveShellCandidates('linux', { SHELL: './bash' })[0]?.command).toBe('/bin/bash')
  })

  it('has a clear missing-shell message with a help link per platform', () => {
    expect(terminalHelp('win32').message).toContain('PowerShell')
    expect(terminalHelp('win32').url).toContain('https://')
    expect(terminalHelp('linux').message).toContain('shell')
    expect(terminalHelp('linux').url).toContain('https://')
  })
})

describe('run command detection', () => {
  it('lists npm scripts in a stable order and adds python main.py', () => {
    const commands = detectRunCommands({ mainPy: true, packageScripts: ['test', 'dev', 'start'], isWindows: false })
    expect(commands.map((item) => item.command)).toEqual([
      'npm run dev',
      'npm start',
      'npm test',
      'python3 main.py'
    ])
    expect(commands[0]?.description).toContain('development script')
  })

  it('uses python on Windows', () => {
    const commands = detectRunCommands({ mainPy: true, packageScripts: [], isWindows: true })
    expect(commands.map((item) => item.command)).toEqual(['python main.py'])
  })

  it('returns nothing when the folder has no known project files', () => {
    expect(detectRunCommands({ mainPy: false, packageScripts: [], isWindows: false })).toEqual([])
    expect(detectRunCommands({ mainPy: false, packageScripts: ['lint', 'build'], isWindows: false })).toEqual([])
  })
})

describe('terminal text cleanup', () => {
  it('removes color and cursor escape sequences', () => {
    expect(stripAnsi('\u001b[31merror\u001b[0m: bad')).toBe('error: bad')
    expect(stripAnsi('\u001b]0;title\u0007ok')).toBe('ok')
    expect(stripAnsi('plain text')).toBe('plain text')
  })

  it('normalizes line breaks and carriage returns', () => {
    expect(cleanTerminalText('one\r\ntwo\rthree\n')).toBe('one\ntwo\nthree\n')
  })

  it('keeps terminal output bounded and keeps the newest text', () => {
    expect(appendTerminalOutput('abc', 'def')).toBe('abcdef')
    const big = appendTerminalOutput('a'.repeat(50), 'b'.repeat(50), 60)
    expect(big.length).toBeLessThanOrEqual(60 + '… earlier output was dropped …\n'.length)
    expect(big.endsWith('b'.repeat(50))).toBe(true)
    expect(big).toContain('earlier output was dropped')
  })
})
