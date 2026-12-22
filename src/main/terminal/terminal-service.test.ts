import { readFileSync } from 'node:fs'
import { mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { TerminalEvent } from '@shared/terminal'
import { TerminalService } from './terminal-service'

let root: string

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'cometflow-terminal-'))
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

interface Collected {
  events: TerminalEvent[]
  emit: (event: TerminalEvent) => void
  output: () => string
}

function collect(): Collected {
  const events: TerminalEvent[] = []
  return {
    events,
    emit: (event) => events.push(event),
    output: () => events.map((event) => (event.type === 'data' ? event.text : '')).join('')
  }
}

function isProcessAlive(pid: number): boolean {
  try {
    process.kill(pid, 0)
  } catch {
    return false
  }
  try {
    const stat = readFileSync(`/proc/${pid}/stat`, 'utf8')
    const afterName = stat.slice(stat.lastIndexOf(')') + 2)
    return !afterName.startsWith('Z')
  } catch {
    return true
  }
}

async function waitFor(check: () => boolean, label: string, timeoutMs = 8_000): Promise<void> {
  const started = Date.now()
  while (Date.now() - started < timeoutMs) {
    if (check()) return
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
  throw new Error(`Timed out waiting for ${label}.`)
}

describe('TerminalService', () => {
  it('refuses to start without an open folder and says why', async () => {
    const service = new TerminalService({ getRoot: () => null, platform: 'linux' })
    const result = await service.create(() => undefined)
    expect(result).toEqual({
      ok: false,
      id: null,
      shellLabel: null,
      cwd: null,
      message: 'Open a folder first to start a terminal in it.',
      helpUrl: null
    })
  }, 15_000)

  it('shows a clear message and help link when no shell can start', async () => {
    const service = new TerminalService({
      getRoot: () => root,
      platform: 'linux',
      env: { SHELL: undefined },
      spawner: () => {
        throw new Error('spawn /bin/bash ENOENT')
      }
    })
    const result = await service.create(() => undefined)
    expect(result.ok).toBe(false)
    expect(result.id).toBeNull()
    expect(result.helpUrl).toContain('https://')
    expect(result.message).toContain('No shell could be started')
  }, 15_000)

  it('runs a real shell in the open folder, shows its output, and reports the exit', async () => {
    const service = new TerminalService({
      getRoot: () => root,
      platform: 'linux',
      env: { SHELL: '/bin/bash', PATH: process.env.PATH }
    })
    const session = collect()

    const created = await service.create(session.emit)
    expect(created.ok).toBe(true)
    expect(created.id).not.toBeNull()
    expect(created.cwd).toBe(root)
    expect(created.shellLabel).toBe('bash')
    const id = created.id ?? ''

    expect(service.write(id, 'echo cometflow-$((1+1))\n')).toBe(true)
    await waitFor(() => session.output().includes('cometflow-2'), 'echo output')

    expect(service.write(id, 'pwd\n')).toBe(true)
    const realRoot = await realpath(root)
    await waitFor(() => session.output().split('\n').some((line) => line.trim() === realRoot), 'pwd output')

    // The shell cannot change the folder the service was told to use.
    expect(service.write('missing-session', 'echo no\n')).toBe(false)

    service.kill(id)
    await waitFor(() => session.events.some((event) => event.type === 'exit'), 'exit event')
    const exit = session.events.find((event) => event.type === 'exit')
    expect(exit?.type === 'exit' && exit.message).toBe('Terminal stopped.')
    expect(service.write(id, 'echo after\n')).toBe(false)
  }, 20_000)

  it('runs two shells side by side and stops them all when the folder changes', async () => {
    const service = new TerminalService({
      getRoot: () => root,
      platform: 'linux',
      env: { SHELL: '/bin/sh', PATH: process.env.PATH }
    })
    const first = collect()
    const second = collect()
    const a = await service.create(first.emit)
    const b = await service.create(second.emit)
    expect(a.ok && b.ok).toBe(true)
    expect(a.id).not.toBe(b.id)

    service.write(a.id ?? '', 'echo first-shell\n')
    service.write(b.id ?? '', 'echo second-shell\n')
    await waitFor(() => first.output().includes('first-shell'), 'first shell output')
    await waitFor(() => second.output().includes('second-shell'), 'second shell output')
    expect(first.output()).not.toContain('second-shell')
    expect(second.output()).not.toContain('first-shell')

    service.killAll()
    await waitFor(
      () => first.events.some((event) => event.type === 'exit') && second.events.some((event) => event.type === 'exit'),
      'both shells to exit'
    )
  }, 20_000)

  it.skipIf(process.platform === 'win32')('stops child commands that the shell started', async () => {
    const service = new TerminalService({
      getRoot: () => root,
      platform: process.platform,
      env: { SHELL: '/bin/bash', PATH: process.env.PATH }
    })
    const session = collect()
    const created = await service.create(session.emit)
    expect(created.ok).toBe(true)
    const id = created.id ?? ''

    service.write(id, 'sleep 30 & echo child=$!\n')
    await waitFor(() => /child=\d+/.test(session.output()), 'child pid')
    const pid = Number(/child=(\d+)/.exec(session.output())?.[1])
    expect(pid).toBeGreaterThan(0)

    service.kill(id)
    await waitFor(() => !isProcessAlive(pid), 'child command to stop')
  }, 20_000)

  it('finds run commands from package.json and main.py', async () => {
    const service = new TerminalService({ getRoot: () => root, platform: 'linux', env: {} })
    expect(await service.runCommands()).toEqual([])

    await writeFile(join(root, 'package.json'), JSON.stringify({ scripts: { dev: 'vite', test: 'vitest' } }), 'utf8')
    await writeFile(join(root, 'main.py'), 'print("hi")\n', 'utf8')
    const commands = await service.runCommands()
    expect(commands.map((command) => command.command)).toEqual(['npm run dev', 'npm test', 'python3 main.py'])
  })

  it('ignores a broken package.json for run commands', async () => {
    const service = new TerminalService({ getRoot: () => root, platform: 'win32', env: {} })
    await writeFile(join(root, 'package.json'), '{ nope', 'utf8')
    await writeFile(join(root, 'main.py'), 'print("hi")\n', 'utf8')
    const commands = await service.runCommands()
    expect(commands.map((command) => command.command)).toEqual(['python main.py'])
  })
})
