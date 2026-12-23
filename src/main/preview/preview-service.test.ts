import { EventEmitter } from 'node:events'
import { mkdtemp, writeFile } from 'node:fs/promises'
import { PassThrough } from 'node:stream'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { PreviewService } from './preview-service'

function createFakeChild() {
  const proc = new EventEmitter() as EventEmitter & {
    stdout: PassThrough
    stderr: PassThrough
    pid: number
    kill: () => void
    kills: number
  }
  proc.stdout = new PassThrough()
  proc.stderr = new PassThrough()
  proc.pid = 4321
  proc.kills = 0
  proc.kill = () => {
    proc.kills += 1
  }
  return proc
}

describe('PreviewService', () => {
  it('keeps the new server when an older server exits late', async () => {
    const children: ReturnType<typeof createFakeChild>[] = []
    const spawnImpl = (() => {
      const child = createFakeChild()
      children.push(child)
      return child
    }) as never

    const service = new PreviewService({ spawnImpl })
    await service.start('npm run dev', '/tmp', () => undefined)
    const first = children[0]
    await service.start('npm start', '/tmp', () => undefined)
    const second = children[1]
    expect(first?.kills).toBe(1)

    // The first server was stopped, but its exit event arrives after the second started.
    first?.emit('exit', 0)
    await service.stop()
    expect(second?.kills).toBe(1)
  })

  it('forgets a server that exits on its own', async () => {
    const child = createFakeChild()
    const service = new PreviewService({ spawnImpl: (() => child) as never })
    const events: unknown[] = []
    await service.start('npm run dev', '/tmp', (event) => events.push(event))
    child.emit('exit', 1)
    await service.stop()
    expect(child.kills).toBe(0)
    expect(events).toContainEqual({ type: 'exit', code: 1 })
  })
})

describe('PreviewService static', () => {
  it('serves index.html from a folder', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'preview-'))
    await writeFile(join(dir, 'index.html'), '<h1>Hello preview</h1>')
    const service = new PreviewService()
    const events: unknown[] = []
    const url = await service.serveStatic(dir, (event) => events.push(event))
    expect(typeof url).toBe('string')
    const response = await fetch(url)
    expect(response.status).toBe(200)
    expect(await response.text()).toContain('Hello preview')
    await service.stop()
  })

  it('returns 404 for missing files', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'preview-'))
    await writeFile(join(dir, 'index.html'), 'ok')
    const service = new PreviewService()
    const url = await service.serveStatic(dir)
    const response = await fetch(`${url}missing.txt`)
    expect(response.status).toBe(404)
    await service.stop()
  })
})
