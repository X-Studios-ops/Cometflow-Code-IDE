import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import type { spawn as NodeSpawn } from 'node:child_process'
import { EventEmitter } from 'node:events'
import { checkOllamaCli, OllamaClient } from './ollama-client'

let server: http.Server
let baseUrl: string
let handler: (req: http.IncomingMessage, res: http.ServerResponse) => void = (_req, res) => {
  res.statusCode = 404
  res.end()
}

beforeAll(async () => {
  server = http.createServer((req, res) => handler(req, res))
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address() as AddressInfo
  baseUrl = `http://127.0.0.1:${address.port}`
})

afterEach(() => {
  handler = (_req, res) => {
    res.statusCode = 404
    res.end()
  }
})

afterAll(async () => {
  await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())))
})

describe('OllamaClient.listModels', () => {
  it('parses /api/tags into LocalModel entries', async () => {
    handler = (_req, res) => {
      res.setHeader('Content-Type', 'application/json')
      res.end(
        JSON.stringify({
          models: [
            {
              name: 'qwen2.5-coder:7b',
              size: 4_700_000_000,
              modified_at: '2026-01-01T00:00:00Z',
              details: { parameter_size: '7B', quantization_level: 'Q4_K_M', family: 'qwen2' }
            }
          ]
        })
      )
    }

    const client = new OllamaClient(baseUrl)
    const models = await client.listModels()
    expect(models).toHaveLength(1)
    expect(models[0]).toMatchObject({
      name: 'qwen2.5-coder:7b',
      sizeBytes: 4_700_000_000,
      parameterSize: '7B',
      quantization: 'Q4_K_M',
      family: 'qwen2'
    })
  })

  it('throws when the server is unreachable', async () => {
    const client = new OllamaClient('http://127.0.0.1:1')
    await expect(client.listModels()).rejects.toThrow(/did not answer/)
  })

  it('throws on a non-ok response', async () => {
    handler = (_req, res) => {
      res.statusCode = 500
      res.setHeader('Content-Type', 'application/json')
      res.end(JSON.stringify({ error: 'boom' }))
    }
    const client = new OllamaClient(baseUrl)
    await expect(client.listModels()).rejects.toThrow(/HTTP 500/)
  })
})

describe('OllamaClient.pull', () => {
  it('streams progress and resolves on success', async () => {
    handler = (_req, res) => {
      res.setHeader('Content-Type', 'application/x-ndjson')
      res.write(JSON.stringify({ status: 'pulling manifest' }) + '\n')
      res.write(JSON.stringify({ status: 'downloading', completed: 50, total: 100 }) + '\n')
      res.write(JSON.stringify({ status: 'success' }) + '\n')
      res.end()
    }

    const client = new OllamaClient(baseUrl)
    const events: Array<{ status: string; percent: number | null }> = []
    await client.pull('qwen2.5-coder:1.5b', (progress) => {
      events.push({ status: progress.status, percent: progress.percent })
    })
    expect(events).toEqual([
      { status: 'pulling manifest', percent: null },
      { status: 'downloading', percent: 50 },
      { status: 'success', percent: null }
    ])
  })

  it('throws when the server reports an error', async () => {
    handler = (_req, res) => {
      res.setHeader('Content-Type', 'application/x-ndjson')
      res.write(JSON.stringify({ status: 'pulling manifest' }) + '\n')
      res.write(JSON.stringify({ error: 'disk full' }) + '\n')
      res.end()
    }
    const client = new OllamaClient(baseUrl)
    await expect(client.pull('x', () => undefined)).rejects.toThrow(/disk full/)
  })

  it('throws on a non-ok response', async () => {
    handler = (_req, res) => {
      res.statusCode = 404
      res.setHeader('Content-Type', 'application/json')
      res.end(JSON.stringify({ error: 'model not found' }))
    }
    const client = new OllamaClient(baseUrl)
    await expect(client.pull('missing', () => undefined)).rejects.toThrow(/model not found/)
  })

  it('fails when the pull stream closes before Ollama reports success', async () => {
    handler = (_req, res) => {
      res.setHeader('Content-Type', 'application/x-ndjson')
      res.write(JSON.stringify({ status: 'downloading', completed: 10, total: 100 }) + '\n')
      res.end()
    }
    const client = new OllamaClient(baseUrl)
    await expect(client.pull('qwen2.5-coder:1.5b', () => undefined)).rejects.toThrow(/before the pull finished/)
  })
})

describe('checkOllamaCli', () => {
  it('resolves false once when the command errors and still closes', async () => {
    const proc = new EventEmitter() as EventEmitter & { kill: () => void }
    proc.kill = () => undefined
    const spawnImpl = (() => proc) as unknown as typeof NodeSpawn
    const result = checkOllamaCli(spawnImpl, 1_000)
    proc.emit('error', new Error('ENOENT'))
    proc.emit('close', 0)
    await expect(result).resolves.toBe(false)
  })

  it('resolves true when the command exits with code 0', async () => {
    const proc = new EventEmitter() as EventEmitter & { kill: () => void }
    proc.kill = () => undefined
    const spawnImpl = (() => proc) as unknown as typeof NodeSpawn
    const result = checkOllamaCli(spawnImpl, 1_000)
    proc.emit('close', 0)
    await expect(result).resolves.toBe(true)
  })

  it('stops a hanging command after the timeout', async () => {
    let killed = false
    const proc = new EventEmitter() as EventEmitter & { kill: () => void }
    proc.kill = () => {
      killed = true
    }
    const spawnImpl = (() => proc) as unknown as typeof NodeSpawn
    await expect(checkOllamaCli(spawnImpl, 30)).resolves.toBe(false)
    expect(killed).toBe(true)
  })
})

describe('OllamaClient.delete', () => {
  it('sends DELETE /api/delete and resolves on success', async () => {
    let method = ''
    let path = ''
    let body = ''
    handler = (req, res) => {
      method = req.method ?? ''
      path = req.url ?? ''
      req.on('data', (chunk) => {
        body += chunk.toString()
      })
      req.on('end', () => {
        res.statusCode = 200
        res.end()
      })
    }
    const client = new OllamaClient(baseUrl)
    await client.delete('qwen2.5-coder:1.5b')
    expect(method).toBe('DELETE')
    expect(path).toBe('/api/delete')
    expect(JSON.parse(body)).toEqual({ model: 'qwen2.5-coder:1.5b' })
  })

  it('throws on failure', async () => {
    handler = (_req, res) => {
      res.statusCode = 404
      res.setHeader('Content-Type', 'application/json')
      res.end(JSON.stringify({ error: 'model not found' }))
    }
    const client = new OllamaClient(baseUrl)
    await expect(client.delete('missing')).rejects.toThrow(/model not found/)
  })
})
