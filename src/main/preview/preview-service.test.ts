import { EventEmitter } from 'node:events'
import { mkdir, mkdtemp, symlink, writeFile } from 'node:fs/promises'
import { PassThrough } from 'node:stream'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { PreviewService } from './preview-service'

/** Creates a symlink. Returns false only when the platform denies symlink permission. */
async function makeLink(target: string, linkPath: string, kind: 'file' | 'dir' = 'file'): Promise<boolean> {
  try {
    await symlink(target, linkPath, process.platform === 'win32' && kind === 'dir' ? 'junction' : kind)
    return true
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code
    if (process.platform !== 'linux' && (code === 'EPERM' || code === 'EACCES' || code === 'ENOSYS')) return false
    throw error
  }
}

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

  it('serves normal files inside the workspace', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'preview-'))
    await writeFile(join(dir, 'index.html'), 'home')
    await writeFile(join(dir, 'app.js'), 'console.log(1)')
    const service = new PreviewService()
    const url = await service.serveStatic(dir)
    const response = await fetch(`${url}app.js`)
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toContain('text/javascript')
    expect(await response.text()).toBe('console.log(1)')
    await service.stop()
  })

  it('refuses a symlink to a file outside the workspace', async () => {
    const base = await mkdtemp(join(tmpdir(), 'preview-'))
    const root = join(base, 'root')
    await mkdir(root)
    await writeFile(join(root, 'index.html'), 'home')
    await writeFile(join(base, 'secret.txt'), 'TOP SECRET')
    if (!(await makeLink(join(base, 'secret.txt'), join(root, 'leak.txt')))) return

    const service = new PreviewService()
    const url = await service.serveStatic(root)
    const response = await fetch(`${url}leak.txt`)
    expect(response.status).toBe(403)
    expect(await response.text()).not.toContain('TOP SECRET')
    await service.stop()
  })

  it('refuses a symlink to a directory outside the workspace', async () => {
    const base = await mkdtemp(join(tmpdir(), 'preview-'))
    const root = join(base, 'root')
    const outside = join(base, 'outside')
    await mkdir(root)
    await mkdir(outside)
    await writeFile(join(root, 'index.html'), 'home')
    await writeFile(join(outside, 'secret.txt'), 'TOP SECRET')
    await writeFile(join(outside, 'index.html'), 'OUTSIDE HOME')
    if (!(await makeLink(outside, join(root, 'linked'), 'dir'))) return

    const service = new PreviewService()
    const url = await service.serveStatic(root)
    const file = await fetch(`${url}linked/secret.txt`)
    expect(file.status).toBe(403)
    expect(await file.text()).not.toContain('TOP SECRET')
    const home = await fetch(`${url}linked/`)
    expect(home.status).toBe(403)
    expect(await home.text()).not.toContain('OUTSIDE HOME')
    await service.stop()
  })

  it('allows a symlink inside the workspace that points to a file inside', async () => {
    const base = await mkdtemp(join(tmpdir(), 'preview-'))
    const root = join(base, 'root')
    await mkdir(root)
    await writeFile(join(root, 'index.html'), 'home')
    await writeFile(join(root, 'inside.txt'), 'inside text')
    if (!(await makeLink(join(root, 'inside.txt'), join(root, 'alias.txt')))) return

    const service = new PreviewService()
    const url = await service.serveStatic(root)
    const response = await fetch(`${url}alias.txt`)
    expect(response.status).toBe(200)
    expect(await response.text()).toBe('inside text')
    await service.stop()
  })

  it('works when the workspace root itself is a symlink', async () => {
    const base = await mkdtemp(join(tmpdir(), 'preview-'))
    const realRoot = join(base, 'real-root')
    const rootLink = join(base, 'root-link')
    await mkdir(realRoot)
    await writeFile(join(realRoot, 'index.html'), 'linked root works')
    if (!(await makeLink(realRoot, rootLink, 'dir'))) return

    const service = new PreviewService()
    const url = await service.serveStatic(rootLink)
    const response = await fetch(url)
    expect(response.status).toBe(200)
    expect(await response.text()).toContain('linked root works')
    await service.stop()
  })

  it('refuses encoded .. traversal and a sibling folder with a shared name prefix', async () => {
    const base = await mkdtemp(join(tmpdir(), 'preview-'))
    const root = join(base, 'root')
    const sibling = join(base, 'root-a')
    await mkdir(root)
    await mkdir(sibling)
    await writeFile(join(root, 'index.html'), 'home')
    await writeFile(join(sibling, 'secret.txt'), 'SIBLING SECRET')

    const service = new PreviewService()
    const url = await service.serveStatic(root)
    const traversal = await fetch(`${url}%2e%2e%2froot-a%2fsecret.txt`)
    expect(traversal.status).toBe(403)
    expect(await traversal.text()).not.toContain('SIBLING SECRET')
    await service.stop()
  })

  it('refuses to save a screenshot through a symlinked screenshots folder outside the workspace', async () => {
    const base = await mkdtemp(join(tmpdir(), 'preview-'))
    const root = join(base, 'root')
    const outside = join(base, 'outside')
    await mkdir(root)
    await mkdir(outside)
    if (!(await makeLink(outside, join(root, 'screenshots'), 'dir'))) return

    const service = new PreviewService()
    await expect(service.saveScreenshot(Buffer.from('png').toString('base64'), root)).rejects.toThrow(
      /outside/i
    )
  })

  it('saves a screenshot inside the workspace when the folder is normal', async () => {
    const root = await mkdtemp(join(tmpdir(), 'preview-'))
    const service = new PreviewService()
    const saved = await service.saveScreenshot(Buffer.from('png').toString('base64'), root)
    expect(saved.startsWith(root)).toBe(true)
  })
})
