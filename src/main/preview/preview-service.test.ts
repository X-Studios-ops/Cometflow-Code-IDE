import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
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
