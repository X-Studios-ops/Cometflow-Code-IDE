import { describe, expect, it } from 'vitest'
import {
  buildPackageCommand,
  NODE_HELP,
  packageActionDone,
  packageActionRunning,
  parsePackageJsonDependencies,
  parsePipListJson,
  PYTHON_HELP,
  validatePackageName
} from './packages'

describe('package name validation', () => {
  it('accepts normal Python names', () => {
    expect(validatePackageName('python', 'requests')).toBeNull()
    expect(validatePackageName('python', 'Pillow')).toBeNull()
    expect(validatePackageName('python', 'pytest-asyncio')).toBeNull()
    expect(validatePackageName('python', 'zope.interface')).toBeNull()
    expect(validatePackageName('python', ' numpy ')).toBeNull()
  })

  it('accepts npm names and scoped names', () => {
    expect(validatePackageName('node', 'express')).toBeNull()
    expect(validatePackageName('node', 'left-pad')).toBeNull()
    expect(validatePackageName('node', '@types/node')).toBeNull()
    expect(validatePackageName('node', '@scope/pkg_name.js')).toBeNull()
  })

  it('rejects option-like, empty, and unsafe names', () => {
    expect(validatePackageName('python', '')).toBe('Enter a package name.')
    expect(validatePackageName('python', '--index-url')).not.toBeNull()
    expect(validatePackageName('node', '-g')).not.toBeNull()
    expect(validatePackageName('python', 'pkg; rm -rf /')).not.toBeNull()
    expect(validatePackageName('node', 'bad name')).not.toBeNull()
    expect(validatePackageName('node', '../evil')).not.toBeNull()
    expect(validatePackageName('python', 'a..b')).not.toBeNull()
    expect(validatePackageName('python', 'x'.repeat(300))).not.toBeNull()
    expect(validatePackageName('node', '.hidden')).not.toBeNull()
    expect(validatePackageName('node', '@scope')).not.toBeNull()
  })
})

describe('pip and package.json parsing', () => {
  it('reads pip list JSON and sorts by name', () => {
    const result = parsePipListJson(
      JSON.stringify([
        { name: 'requests', version: '2.32.3' },
        { name: 'Click', version: '8.1.7' },
        { name: 'pip', version: '24.0' }
      ])
    )
    expect(result.error).toBeNull()
    expect(result.packages.map((item) => `${item.name}==${item.version}`)).toEqual([
      'Click==8.1.7',
      'pip==24.0',
      'requests==2.32.3'
    ])
    expect(result.packages.every((item) => item.ecosystem === 'python')).toBe(true)
  })

  it('reports unreadable pip output instead of guessing', () => {
    expect(parsePipListJson('not json').error).toBe('pip returned a list that could not be read.')
    expect(parsePipListJson('{"a":1}').packages).toEqual([])
  })

  it('reads dependencies and devDependencies from package.json', () => {
    const result = parsePackageJsonDependencies(
      JSON.stringify({
        name: 'demo',
        dependencies: { react: '^19.0.0', shared: '1.0.0' },
        devDependencies: { typescript: '~5.9.0', shared: '2.0.0' }
      })
    )
    expect(result.error).toBeNull()
    expect(result.packages.map((item) => `${item.name}@${item.version}`)).toEqual([
      'react@^19.0.0',
      'shared@1.0.0',
      'typescript@~5.9.0'
    ])
  })

  it('reports broken package.json and accepts a file with no dependencies', () => {
    expect(parsePackageJsonDependencies('{ nope').error).toBe(
      'package.json could not be read. Check that it is valid JSON.'
    )
    expect(parsePackageJsonDependencies('{"name":"x"}')).toEqual({ packages: [], error: null })
  })
})

describe('package commands', () => {
  it('builds pip commands', () => {
    expect(buildPackageCommand('python', 'install', 'requests', 'linux')).toEqual({
      command: 'python3',
      args: ['-m', 'pip', 'install', 'requests']
    })
    expect(buildPackageCommand('python', 'uninstall', 'requests', 'win32')).toEqual({
      command: 'python',
      args: ['-m', 'pip', 'uninstall', '-y', 'requests']
    })
    expect(buildPackageCommand('python', 'upgrade', 'requests', 'linux')).toEqual({
      command: 'python3',
      args: ['-m', 'pip', 'install', '--upgrade', 'requests']
    })
    expect(buildPackageCommand('python', 'install', 'requests', 'linux', '/usr/bin/python3.12')).toEqual({
      command: '/usr/bin/python3.12',
      args: ['-m', 'pip', 'install', 'requests']
    })
  })

  it('builds npm commands', () => {
    expect(buildPackageCommand('node', 'install', 'express', 'linux')).toEqual({
      command: 'npm',
      args: ['install', 'express']
    })
    expect(buildPackageCommand('node', 'uninstall', 'express', 'win32')).toEqual({
      command: 'npm.cmd',
      args: ['uninstall', 'express']
    })
    expect(buildPackageCommand('node', 'upgrade', '@types/node', 'linux')).toEqual({
      command: 'npm',
      args: ['install', '@types/node@latest']
    })
  })

  it('has honest wording for running and finished jobs', () => {
    expect(packageActionRunning('install', 'rich')).toBe('Installing rich…')
    expect(packageActionRunning('uninstall', 'rich')).toBe('Uninstalling rich…')
    expect(packageActionRunning('upgrade', 'rich')).toBe('Upgrading rich…')
    expect(packageActionDone('install', 'rich')).toBe('Installed rich.')
    expect(packageActionDone('uninstall', 'rich')).toBe('Uninstalled rich.')
    expect(packageActionDone('upgrade', 'rich')).toBe('Upgraded rich.')
  })

  it('ships install links for missing tools', () => {
    expect(PYTHON_HELP.missing.url).toBe('https://www.python.org/downloads/')
    expect(PYTHON_HELP.missing.text).toContain('Python and pip were not found')
    expect(PYTHON_HELP.pip.url).toBe('https://pip.pypa.io/en/stable/installation/')
    expect(NODE_HELP.missing.url).toBe('https://nodejs.org/en/download')
    expect(NODE_HELP.missing.text).toContain('Node.js and npm were not found')
  })
})
