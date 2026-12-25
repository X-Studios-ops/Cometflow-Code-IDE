export const MCP_CONFIG_PATH = '.cometflow/mcp.json'
export const DEFAULT_MCP_TIMEOUT_MS = 30_000

export type McpTransport = 'stdio' | 'http'

export interface McpServerConfig {
  name: string
  transport: McpTransport
  command?: string
  args?: string[]
  url?: string
}

export type McpServerState = 'connecting' | 'ready' | 'error'

export interface McpToolInfo {
  name: string
  description: string
  inputSchema: unknown
}

export interface McpServerStatus {
  name: string
  transport: McpTransport
  state: McpServerState
  error: string | null
  tools: McpToolInfo[]
}

export interface McpCallToolRequest {
  requestId: string
  server: string
  tool: string
  arguments: unknown
}

export interface McpToolCallResult {
  ok: boolean
  content: unknown
  error: string | null
  denied: boolean
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Reads the servers array from .cometflow/mcp.json text. Throws a clear error on bad JSON. */
export function parseMcpConfig(text: string): McpServerConfig[] {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new Error('The MCP config file is not valid JSON.')
  }
  if (!isRecord(parsed) || !Array.isArray(parsed.servers)) {
    throw new Error('The MCP config file must contain a "servers" list.')
  }
  const servers: McpServerConfig[] = []
  for (const item of parsed.servers) {
    if (!isRecord(item)) continue
    const name = typeof item.name === 'string' ? item.name.trim() : ''
    const transport = item.transport === 'http' ? 'http' : item.transport === 'stdio' ? 'stdio' : null
    if (!name || !transport) continue
    if (transport === 'stdio') {
      const command = typeof item.command === 'string' ? item.command.trim() : ''
      if (!command) continue
      const args = Array.isArray(item.args) ? item.args.filter((arg): arg is string => typeof arg === 'string') : []
      servers.push({ name, transport, command, args })
    } else {
      const url = typeof item.url === 'string' ? item.url.trim() : ''
      if (!url) continue
      servers.push({ name, transport, url })
    }
  }
  return servers
}
