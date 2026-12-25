import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { HttpMcpClient, McpManager, StdioMcpClient } from './mcp-client'

const fakeScript = resolve(process.cwd(), 'tests/fixtures/fake-mcp-server.mjs')
const cleanup: (() => Promise<void> | void)[] = []

afterEach(async () => {
  while (cleanup.length > 0) {
    const fn = cleanup.pop()
    try {
      await fn?.()
    } catch {
      // Keep cleaning up the rest.
    }
  }
})

function stdioClient(extraArgs: string[] = [], timeoutMs = 3_000): StdioMcpClient {
  const client = new StdioMcpClient(
    { name: 'fake', transport: 'stdio', command: process.execPath, args: [fakeScript, ...extraArgs] },
    { timeoutMs }
  )
  cleanup.push(() => client.close())
  return client
}

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

async function waitFor(check: () => boolean | Promise<boolean>, label: string, timeoutMs = 5_000): Promise<void> {
  const started = Date.now()
  while (Date.now() - started < timeoutMs) {
    if (await check()) return
    await new Promise((done) => setTimeout(done, 25))
  }
  throw new Error(`Timed out waiting for ${label}.`)
}

describe('StdioMcpClient', () => {
  it('connects, lists tools, and calls a tool over stdio', async () => {
    const client = stdioClient()
    const tools = await client.connect()
    expect(tools.map((tool) => tool.name)).toContain('echo')
    expect(tools.find((tool) => tool.name === 'echo')?.description).toBe('Echo the given text back.')
    expect(client.status().state).toBe('ready')
    expect(client.status().error).toBeNull()

    const result = await client.callTool('echo', { text: 'hello mcp' })
    expect(result).toEqual({ content: [{ type: 'text', text: 'hello mcp' }] })
  }, 15_000)

  it('returns a clear error when a tool call times out', async () => {
    const client = stdioClient([], 200)
    await client.connect()
    await expect(client.callTool('hang', {})).rejects.toThrow(/timed out after 200 ms/)
  }, 15_000)

  it('returns a clear error when initialize times out', async () => {
    const client = stdioClient(['--hang-init'], 200)
    await expect(client.connect()).rejects.toThrow(/timed out after 200 ms/)
    expect(client.status().state).toBe('error')
  }, 15_000)

  it('reports bad JSON from the server', async () => {
    const client = stdioClient()
    await client.connect()
    await expect(client.callTool('badjson', {})).rejects.toThrow(/sent invalid JSON/)
    expect(client.status().state).toBe('error')
  }, 15_000)

  it('reports a server crash with a clear message', async () => {
    const client = stdioClient()
    await client.connect()
    await expect(client.callTool('crash', {})).rejects.toThrow(/stopped unexpectedly/)
  }, 15_000)

  it('turns a JSON-RPC error into a readable message', async () => {
    const client = stdioClient()
    await client.connect()
    await expect(client.callTool('missing-tool', {})).rejects.toThrow(/MCP error -32601: Unknown tool/)
  }, 15_000)

  it('reports a command that cannot start', async () => {
    const client = new StdioMcpClient(
      { name: 'missing', transport: 'stdio', command: resolve(process.cwd(), 'no-such-mcp-binary'), args: [] },
      { timeoutMs: 1_000 }
    )
    cleanup.push(() => client.close())
    await expect(client.connect()).rejects.toThrow(/Could not start MCP server "missing"/)
    expect(client.status().state).toBe('error')
  }, 15_000)
})

describe('HttpMcpClient', () => {
  function startHttpServer(onRequest: (method: string, body: Record<string, unknown>, res: ServerResponse) => void): Promise<{ url: string; seenSessions: string[] }> {
    const seenSessions: string[] = []
    const server = createServer((req: IncomingMessage, res: ServerResponse) => {
      let raw = ''
      req.setEncoding('utf8')
      req.on('data', (chunk: string) => {
        raw += chunk
      })
      req.on('end', () => {
        const session = req.headers['mcp-session-id']
        if (typeof session === 'string') seenSessions.push(session)
        let body: Record<string, unknown>
        try {
          body = JSON.parse(raw) as Record<string, unknown>
        } catch {
          res.statusCode = 400
          res.end('bad request')
          return
        }
        const method = typeof body.method === 'string' ? body.method : ''
        onRequest(method, body, res)
      })
    })
    cleanup.push(() => new Promise<void>((done) => server.close(() => done())))
    return new Promise((resolveUrl) => {
      server.listen(0, '127.0.0.1', () => {
        const address = server.address()
        if (address && typeof address === 'object') {
          resolveUrl({ url: `http://127.0.0.1:${address.port}/mcp`, seenSessions })
        }
      })
    })
  }

  it('connects over streamable HTTP, lists tools, and reads an SSE tool reply', async () => {
    const { url, seenSessions } = await startHttpServer((method, body, res) => {
      const sendJson = (payload: unknown): void => {
        res.setHeader('Content-Type', 'application/json')
        res.setHeader('mcp-session-id', 'sess-1')
        res.end(JSON.stringify(payload))
      }
      if (method === 'initialize') {
        sendJson({ jsonrpc: '2.0', id: body.id, result: { protocolVersion: '2024-11-05', capabilities: { tools: {} }, serverInfo: { name: 'http-fake', version: '1.0.0' } } })
        return
      }
      if (method === 'notifications/initialized') {
        res.statusCode = 202
        res.end()
        return
      }
      if (method === 'tools/list') {
        sendJson({ jsonrpc: '2.0', id: body.id, result: { tools: [{ name: 'echo', description: 'Echo', inputSchema: null }] } })
        return
      }
      if (method === 'tools/call') {
        const params = body.params as { name?: string; arguments?: { text?: string } } | undefined
        if (params?.name === 'badjson') {
          res.setHeader('Content-Type', 'application/json')
          res.end('not-json')
          return
        }
        if (params?.name === 'fail') {
          res.statusCode = 500
          res.end('server exploded')
          return
        }
        res.setHeader('Content-Type', 'text/event-stream')
        res.setHeader('mcp-session-id', 'sess-1')
        const reply = { jsonrpc: '2.0', id: body.id, result: { content: [{ type: 'text', text: `http ${params?.arguments?.text ?? ''}` }] } }
        res.end(`event: message\ndata: ${JSON.stringify(reply)}\n\n`)
        return
      }
      sendJson({ jsonrpc: '2.0', id: body.id, error: { code: -32601, message: 'Unknown method' } })
    })

    const client = new HttpMcpClient({ name: 'http-fake', transport: 'http', url }, { timeoutMs: 2_000 })
    const tools = await client.connect()
    expect(tools).toEqual([{ name: 'echo', description: 'Echo', inputSchema: null }])
    expect(client.status().state).toBe('ready')
    expect(client.status().error).toBeNull()
    const result = await client.callTool('echo', { text: 'hi' })
    expect(result).toEqual({ content: [{ type: 'text', text: 'http hi' }] })
    expect(seenSessions).toContain('sess-1')
    await expect(client.callTool('badjson', {})).rejects.toThrow(/sent invalid JSON/)
    await expect(client.callTool('fail', {})).rejects.toThrow(/HTTP 500: server exploded/)
  }, 15_000)

  it('returns a clear error when the HTTP server cannot be reached', async () => {
    const client = new HttpMcpClient({ name: 'down', transport: 'http', url: 'http://127.0.0.1:1/mcp' }, { timeoutMs: 500 })
    await expect(client.connect()).rejects.toThrow(/Could not reach MCP server "down"/)
    expect(client.status().state).toBe('error')
  }, 15_000)
})

describe('McpManager', () => {
  it('loads .cometflow/mcp.json, reports server state and tools, reconnects, calls tools, and stops children on dispose', async () => {
    const root = await mkdtemp(join(tmpdir(), 'cometflow-mcp-'))
    cleanup.push(() => rm(root, { recursive: true, force: true }))
    const pidFile = join(root, 'server.pid')
    const config = {
      servers: [
        {
          name: 'fake',
          transport: 'stdio',
          command: process.execPath,
          args: [fakeScript, `--pid-file=${pidFile}`]
        }
      ]
    }
    await writeFile(join(root, 'mcp.json'), JSON.stringify(config), 'utf8')
    const projectFiles = {
      readFile: async (path: string) => {
        if (path !== '.cometflow/mcp.json') throw new Error('missing')
        return { content: await readFile(join(root, 'mcp.json'), 'utf8') }
      }
    }
    const manager = new McpManager({ getRoot: () => root, projectFiles, timeoutMs: 3_000 })
    cleanup.push(() => manager.dispose())

    const statuses = await manager.list()
    expect(statuses).toHaveLength(1)
    expect(statuses[0]).toMatchObject({ name: 'fake', transport: 'stdio', state: 'ready', error: null })
    expect(statuses[0]?.tools.map((tool) => tool.name)).toContain('echo')

    const called = await manager.callTool('fake', 'echo', { text: 'manager' })
    expect(called).toEqual({ content: [{ type: 'text', text: 'manager' }] })
    await expect(manager.callTool('fake', 'missing-tool', {})).rejects.toThrow(/MCP error -32601/)

    const firstPid = Number((await readFile(pidFile, 'utf8')).trim())
    expect(firstPid).toBeGreaterThan(0)
    const refreshed = await manager.refresh()
    expect(refreshed[0]?.state).toBe('ready')
    await waitFor(async () => Number((await readFile(pidFile, 'utf8')).trim()) !== firstPid, 'new child pid')

    manager.dispose()
    await waitFor(() => !isAlive(firstPid), 'first child process to stop')
  }, 20_000)

  it('reports an invalid MCP config file with a clear message', async () => {
    const manager = new McpManager({
      getRoot: () => '/workspace',
      projectFiles: { readFile: async () => ({ content: '{ nope' }) }
    })
    await expect(manager.list()).rejects.toThrow(/not valid JSON/)
  })

  it('returns no servers when the folder is not open or the config file is missing', async () => {
    const noFolder = new McpManager({ getRoot: () => null, projectFiles: { readFile: async () => ({ content: '' }) } })
    expect(await noFolder.list()).toEqual([])
    const noConfig = new McpManager({
      getRoot: () => '/workspace',
      projectFiles: { readFile: async () => { throw new Error('no file') } }
    })
    expect(await noConfig.list()).toEqual([])
  })
})
