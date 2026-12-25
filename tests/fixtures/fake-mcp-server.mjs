// Minimal MCP stdio server for tests. Newline-delimited JSON-RPC on stdin/stdout.
// Modes: --crash-start (exit at once), --hang-init (never reply to initialize),
// --pid-file=<path> (write the pid so a test can check that the child stops).
import { writeFileSync } from 'node:fs'

const args = process.argv.slice(2)
const mode = args.find((arg) => arg.startsWith('--')) ?? ''
const pidArg = args.find((arg) => arg.startsWith('--pid-file='))
if (pidArg) {
  try {
    writeFileSync(pidArg.slice('--pid-file='.length), String(process.pid), 'utf8')
  } catch {
    // Ignore a missing test folder.
  }
}
if (mode === '--crash-start') {
  process.stderr.write('fake server crashed on start\n')
  process.exit(2)
}

let buffer = ''
process.stdin.setEncoding('utf8')

function send(payload) {
  process.stdout.write(`${JSON.stringify(payload)}\n`)
}

function handle(message) {
  const { id, method, params } = message
  if (method === 'initialize') {
    if (mode === '--hang-init') return
    send({
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: { name: 'fake-mcp', version: '1.0.0' }
      }
    })
    return
  }
  if (method === 'tools/list') {
    send({
      jsonrpc: '2.0',
      id,
      result: {
        tools: [
          {
            name: 'echo',
            description: 'Echo the given text back.',
            inputSchema: { type: 'object', properties: { text: { type: 'string' } } }
          },
          { name: 'hang', description: 'Never answers.', inputSchema: { type: 'object' } },
          { name: 'badjson', description: 'Sends malformed JSON.', inputSchema: { type: 'object' } },
          { name: 'crash', description: 'Exits the server.', inputSchema: { type: 'object' } },
          { name: 'fail', description: 'Returns a JSON-RPC error.', inputSchema: { type: 'object' } }
        ]
      }
    })
    return
  }
  if (method === 'tools/call') {
    const name = params && params.name
    const toolArgs = (params && params.arguments) || {}
    if (name === 'echo') {
      send({
        jsonrpc: '2.0',
        id,
        result: { content: [{ type: 'text', text: String(toolArgs.text ?? '') }] }
      })
      return
    }
    if (name === 'hang') return
    if (name === 'badjson') {
      process.stdout.write('this is not json\n')
      return
    }
    if (name === 'crash') {
      process.stderr.write('fake server crashed\n')
      process.exit(1)
      return
    }
    send({ jsonrpc: '2.0', id, error: { code: -32601, message: `Unknown tool: ${String(name)}` } })
  }
}

process.stdin.on('data', (chunk) => {
  buffer += chunk
  let newline = buffer.indexOf('\n')
  while (newline !== -1) {
    const line = buffer.slice(0, newline).trim()
    buffer = buffer.slice(newline + 1)
    if (line.length > 0) {
      try {
        handle(JSON.parse(line))
      } catch {
        process.stdout.write('bad request line\n')
      }
    }
    newline = buffer.indexOf('\n')
  }
})
