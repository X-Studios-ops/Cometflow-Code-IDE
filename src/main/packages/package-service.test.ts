import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { NODE_HELP, PYTHON_HELP, type PackageJobEvent } from '@shared/packages'
import { PackageService, type ToolRunOptions, type ToolRunResult, type ToolRunner } from './package-service'

const ok = (stdout = ''): ToolRunResult => ({ code: 0, stdout, stderr: '', errorCode: null, timedOut: false })
const fail = (stderr: string, code: number | null = 1): ToolRunResult => ({
  code,
  stdout: '',
  stderr,
  errorCode: null,
  timedOut: false
})
const enoent = (): ToolRunResult => ({ code: null, stdout: '', stderr: '', errorCode: 'ENOENT', timedOut: false })

interface Call {
  command: string
  args: string[]
  cwd: string | undefined
}

function makeRunner(handler: (command: string, args: string[], options: ToolRunOptions) => ToolRunResult | Promise<ToolRunResult>): {
  runner: ToolRunner
  calls: Call[]
} {
  const calls: Call[] = []
  const runner: ToolRunner = async (command, args, options) => {
    calls.push({ command, args, cwd: options.cwd })
    return handler(command, args, options)
  }
  return { runner, calls }
}

const PIP_LIST = JSON.stringify([
  { name: 'requests', version: '2.32.3' },
  { name: 'Click', version: '8.1.7' }
])

describe('PackageService.list', () => {
  let root: string

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'cometflow-packages-'))
  })

  afterEach(async () => {
    await rm(root, { recursive: true, force: true })
  })

  it('lists Python packages from pip and Node packages from package.json', async () => {
    await writeFile(
      join(root, 'package.json'),
      JSON.stringify({ dependencies: { react: '^19.0.0' }, devDependencies: { typescript: '~5.9.0' } }),
      'utf8'
    )
    const { runner, calls } = makeRunner((command, args) => {
      if (command === 'python3' && args[0] === '--version') return ok('Python 3.12.3\n')
      if (command === 'python3') return ok(PIP_LIST)
      if (command === 'npm' && args[0] === '--version') return ok('10.9.0\n')
      return enoent()
    })
    const service = new PackageService({ getRoot: () => root, runner, platform: 'linux' })
    const listing = await service.list()

    expect(listing.projectName).toBe(basename(root))
    expect(listing.python.available).toBe(true)
    expect(listing.python.manager).toBe('pip')
    expect(listing.python.packages.map((item) => `${item.name}==${item.version}`)).toEqual([
      'Click==8.1.7',
      'requests==2.32.3'
    ])
    expect(listing.node.available).toBe(true)
    expect(listing.node.packages.map((item) => `${item.name}@${item.version}`)).toEqual([
      'react@^19.0.0',
      'typescript@~5.9.0'
    ])
    expect(calls.some((call) => call.command === 'python3' && call.args.join(' ') === '-m pip list --format=json')).toBe(true)
  })

  it('says Python and pip are missing, with an install link and no fake list', async () => {
    const { runner, calls } = makeRunner((command) => (command === 'npm' ? ok('10.0.0') : enoent()))
    const service = new PackageService({ getRoot: () => root, runner, platform: 'linux' })
    const listing = await service.list()

    expect(listing.python.available).toBe(false)
    expect(listing.python.packages).toEqual([])
    expect(listing.python.error).toBe(PYTHON_HELP.missing.text)
    expect(listing.python.helpUrl).toBe('https://www.python.org/downloads/')
    // It tried every Python command name before giving up.
    expect(calls.filter((call) => call.args[0] === '--version').map((call) => call.command).sort()).toEqual([
      'npm',
      'python',
      'python3'
    ])
  })

  it('reports a missing pip when Python exists', async () => {
    const { runner } = makeRunner((command, args) => {
      if (command === 'python3' && args[0] === '--version') return ok('Python 3.12.3')
      if (command === 'python3') return fail('/usr/bin/python3: No module named pip\n')
      return ok('10.0.0')
    })
    const service = new PackageService({ getRoot: () => root, runner, platform: 'linux' })
    const listing = await service.list()

    expect(listing.python.available).toBe(false)
    expect(listing.python.error).toBe(PYTHON_HELP.pip.text)
    expect(listing.python.helpUrl).toBe(PYTHON_HELP.pip.url)
  })

  it('says npm is missing, with an install link', async () => {
    const { runner } = makeRunner((command, args) => {
      if (command === 'python3' && args[0] === '--version') return ok('Python 3.12.3')
      if (command === 'python3') return ok(PIP_LIST)
      return enoent()
    })
    const service = new PackageService({ getRoot: () => root, runner, platform: 'linux' })
    const listing = await service.list()
    expect(listing.node.available).toBe(false)
    expect(listing.node.packages).toEqual([])
    expect(listing.node.error).toBe(NODE_HELP.missing.text)
    expect(listing.node.helpUrl).toBe('https://nodejs.org/en/download')
  })

  it('notes a missing or broken package.json instead of inventing Node packages', async () => {
    const { runner } = makeRunner((command) => (command === 'npm' ? ok('10.0.0') : ok(PIP_LIST)))
    const service = new PackageService({ getRoot: () => root, runner, platform: 'linux' })

    const noFile = await service.list()
    expect(noFile.node.available).toBe(true)
    expect(noFile.node.packages).toEqual([])
    expect(noFile.node.note).toBe('This folder has no package.json, so it has no Node packages.')

    await writeFile(join(root, 'package.json'), '{ broken', 'utf8')
    const broken = await service.list()
    expect(broken.node.packages).toEqual([])
    expect(broken.node.error).toBe('package.json could not be read. Check that it is valid JSON.')
  })

  it('uses Windows command names on Windows', async () => {
    const { runner, calls } = makeRunner((command, args) => {
      if (args[0] === '--version') return ok(command === 'npm.cmd' ? '10.0.0' : 'Python 3.12')
      if (command === 'python') return ok(PIP_LIST)
      return enoent()
    })
    const service = new PackageService({ getRoot: () => root, runner, platform: 'win32' })
    const listing = await service.list()
    expect(listing.python.available).toBe(true)
    expect(listing.node.available).toBe(true)
    expect(calls.some((call) => call.command === 'npm.cmd')).toBe(true)
  })
})

describe('PackageService.startJob', () => {
  let root: string

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'cometflow-packages-'))
  })

  afterEach(async () => {
    await rm(root, { recursive: true, force: true })
  })

  function collect(): { events: PackageJobEvent[]; onEvent: (event: PackageJobEvent) => void } {
    const events: PackageJobEvent[] = []
    return { events, onEvent: (event) => events.push(event) }
  }

  async function waitForDone(events: PackageJobEvent[]): Promise<PackageJobEvent> {
    for (let attempt = 0; attempt < 200; attempt += 1) {
      const done = events.find((event) => event.type === 'done')
      if (done) return done
      await new Promise((resolve) => setTimeout(resolve, 5))
    }
    throw new Error('The package job did not finish.')
  }

  it('installs a Python package and streams the real output', async () => {
    const { runner, calls } = makeRunner((_command, args, options) => {
      if (args[0] === '--version') return ok('Python 3.12.3')
      options.onOutput?.('stdout', 'Collecting rich\n')
      options.onOutput?.('stdout', 'Successfully installed rich-13.9.4\n')
      return ok('Successfully installed rich-13.9.4\n')
    })
    const service = new PackageService({ getRoot: () => root, runner, platform: 'linux' })
    const { events, onEvent } = collect()

    const { jobId } = service.startJob({ ecosystem: 'python', action: 'install', name: 'rich' }, onEvent)
    const done = await waitForDone(events)

    expect(done).toEqual({ jobId, type: 'done', ok: true, message: 'Installed rich.' })
    expect(events[0]).toEqual({ jobId, type: 'started', message: 'Installing rich…' })
    expect(events.filter((event) => event.type === 'output')).toEqual([
      { jobId, type: 'output', stream: 'stdout', text: 'Collecting rich\n' },
      { jobId, type: 'output', stream: 'stdout', text: 'Successfully installed rich-13.9.4\n' }
    ])
    expect(events.every((event) => event.jobId === jobId)).toBe(true)
    expect(calls.some((call) => call.args.join(' ') === '-m pip install rich' && call.cwd === root)).toBe(true)
  })

  it('builds uninstall and upgrade commands for npm', async () => {
    const { runner, calls } = makeRunner((_command, args) => {
      if (args[0] === '--version') return ok('10.0.0')
      return ok('changed 1 package\n')
    })
    const service = new PackageService({ getRoot: () => root, runner, platform: 'linux' })

    const uninstall = collect()
    service.startJob({ ecosystem: 'node', action: 'uninstall', name: 'express' }, uninstall.onEvent)
    expect(await waitForDone(uninstall.events)).toMatchObject({ ok: true, message: 'Uninstalled express.' })

    const upgrade = collect()
    service.startJob({ ecosystem: 'node', action: 'upgrade', name: '@types/node' }, upgrade.onEvent)
    expect(await waitForDone(upgrade.events)).toMatchObject({ ok: true, message: 'Upgraded @types/node.' })

    const npmCalls = calls.filter((call) => call.command === 'npm' && call.args[0] !== '--version')
    expect(npmCalls.map((call) => call.args.join(' '))).toEqual(['uninstall express', 'install @types/node@latest'])
    expect(npmCalls.every((call) => call.cwd === root)).toBe(true)
  })

  it('shows the real error output and a failed result when pip exits with an error', async () => {
    const { runner } = makeRunner((_command, args, options) => {
      if (args[0] === '--version') return ok('Python 3.12.3')
      options.onOutput?.('stderr', 'ERROR: No matching distribution found for nope\n')
      return fail('ERROR: No matching distribution found for nope\n')
    })
    const service = new PackageService({ getRoot: () => root, runner, platform: 'linux' })
    const { events, onEvent } = collect()

    service.startJob({ ecosystem: 'python', action: 'install', name: 'nope' }, onEvent)
    const done = await waitForDone(events)

    expect(done).toMatchObject({
      type: 'done',
      ok: false,
      message: 'Could not install nope (exit code 1). ERROR: No matching distribution found for nope'
    })
    expect(events.some((event) => event.type === 'output' && event.stream === 'stderr')).toBe(true)
  })

  it('refuses unsafe package names before running anything', async () => {
    const { runner, calls } = makeRunner(() => ok(''))
    const service = new PackageService({ getRoot: () => root, runner, platform: 'linux' })
    const { events, onEvent } = collect()

    service.startJob({ ecosystem: 'python', action: 'install', name: '--index-url' }, onEvent)
    const done = await waitForDone(events)
    expect(done).toMatchObject({ type: 'done', ok: false })
    expect(done.type === 'done' && done.message).toContain('cannot start with a dash')
    expect(calls).toEqual([])
  })

  it('reports missing pip honestly instead of faking the result', async () => {
    const { runner } = makeRunner(() => enoent())
    const service = new PackageService({ getRoot: () => root, runner, platform: 'linux' })
    const { events, onEvent } = collect()

    service.startJob({ ecosystem: 'python', action: 'install', name: 'rich' }, onEvent)
    const done = await waitForDone(events)
    expect(done).toMatchObject({ type: 'done', ok: false, message: PYTHON_HELP.missing.text })
    expect(events.some((event) => event.type === 'started')).toBe(false)
  })

  it('requires an open folder for Node packages', async () => {
    const { runner } = makeRunner(() => ok('10.0.0'))
    const service = new PackageService({ getRoot: () => null, runner, platform: 'linux' })
    const { events, onEvent } = collect()

    service.startJob({ ecosystem: 'node', action: 'install', name: 'express' }, onEvent)
    const done = await waitForDone(events)
    expect(done).toMatchObject({ type: 'done', ok: false, message: 'Open a folder first to install Node packages.' })
  })

  it('runs only one job at a time and says so when busy', async () => {
    let release: () => void = () => undefined
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const { runner } = makeRunner(async (_command, args) => {
      if (args[0] === '--version') return ok('Python 3.12.3')
      await gate
      return ok('done\n')
    })
    const service = new PackageService({ getRoot: () => root, runner, platform: 'linux' })

    const first = collect()
    const second = collect()
    service.startJob({ ecosystem: 'python', action: 'install', name: 'rich' }, first.onEvent)
    await new Promise((resolve) => setTimeout(resolve, 20))
    service.startJob({ ecosystem: 'python', action: 'install', name: 'click' }, second.onEvent)

    const secondDone = await waitForDone(second.events)
    expect(secondDone).toMatchObject({
      type: 'done',
      ok: false,
      message: 'Another package job is still running. Wait for it to finish, then try again.'
    })

    release()
    expect(await waitForDone(first.events)).toMatchObject({ type: 'done', ok: true, message: 'Installed rich.' })
  })
})
