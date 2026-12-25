import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDefaultSettings } from '@shared/settings'
import type { ProjectFiles } from '../files/file-service'
import type { ModelManager } from '../model-manager/model-manager'
import type { SettingsStore } from '../settings/settings-store'
import { AgentService } from './agent-service'
import { pickMcpTools, webSearch } from '@shared/agent'

vi.mock('../util/timeout', () => ({
  runChildProcess: vi.fn()
}))

import { runChildProcess } from '../util/timeout'

interface FakeFiles { files: Map<string, string>; projectFiles: ProjectFiles }
function createFakeFiles(initial: Record<string, string>): FakeFiles {
  const files = new Map(Object.entries(initial))
  const projectFiles = {
    async readFile(path: string) { const c = files.get(path); if (c === undefined) throw new Error('no'); return { path, content: c, sizeBytes: c.length } },
    async applyWrite(path: string, content: string) { files.set(path, content) },
    async remove(path: string) { files.delete(path) },
    async searchFiles() { return { files: [...files.keys()] } },
    async list() { return [] }
  } as unknown as ProjectFiles
  return { files, projectFiles }
}

let backupDir: string
let rootDir: string
beforeEach(async () => {
  backupDir = await mkdtemp(join(tmpdir(), 'cometflow-tools-'))
  rootDir = await mkdtemp(join(tmpdir(), 'cometflow-tools-root-'))
  vi.mocked(runChildProcess).mockReset()
})
afterEach(async () => {
  await rm(backupDir, { recursive: true, force: true })
  await rm(rootDir, { recursive: true, force: true })
})

describe('agent tools', () => {
  it('auto-picks relevant MCP tools from two fake servers', () => {
    const servers = [
      { name: 'files', tools: [{ name: 'read_file', description: 'Read a file from disk' }] },
      { name: 'git', tools: [{ name: 'commit', description: 'Commit changes' }] }
    ]
    const picked = pickMcpTools('read a file', servers)
    expect(picked).toHaveLength(1)
    expect(picked[0]).toMatchObject({ server: 'files', tool: 'read_file' })
  })

  it('calls web_search and returns a result shape', async () => {
    const fetchMock = vi.fn(async () => ({
      json: async () => ({ results: [{ title: 'Example', url: 'https://example.com', snippet: 'text' }] })
    }))
    const result = await webSearch('example', fetchMock as unknown as typeof fetch)
    expect(fetchMock).toHaveBeenCalled()
    expect(Array.isArray(result)).toBe(true)
    expect(result).toHaveLength(1)
    expect(result[0]).toMatchObject({ title: 'Example', url: 'https://example.com', snippet: 'text' })
    expect((result as { results: unknown[] }).results).toHaveLength(1)
  })

  it('returns seeded diagnostics', () => {
    const fake = createFakeFiles({ 'a.txt': 'x' })
    const defaults = createDefaultSettings()
    const settings = { ...defaults, selectedModel: 'test-model', agentVerificationCommand: null, permissionPolicies: { ...defaults.permissionPolicies, 'file-edit': 'allow', 'terminal-command': 'allow' } }
    const settingsStore = { get: async () => settings } as unknown as SettingsStore
    const modelManager = { prepareChat: async () => ({ provider: { id: 't', label: 'T', baseUrl: '', streamChat: async () => undefined }, settings }) } as unknown as ModelManager
    const seeded = [{ level: 'error', file: 'a.ts', line: 2, message: 'boom' }]
    const service = new AgentService({ getRoot: () => rootDir, projectFiles: fake.projectFiles, modelManager, settingsStore, backupDir, diagnostics: seeded })
    expect(service.getDiagnostics()).toEqual(seeded)
    expect(service.callDiagnostics().content).toEqual(seeded)
  })

  it('runs two passes when the first verification check fails', async () => {
    const fake = createFakeFiles({ 'a.txt': 'old\n' })
    const defaults = createDefaultSettings()
    const settings = { ...defaults, selectedModel: 'test-model', agentVerificationCommand: 'npm test', permissionPolicies: { ...defaults.permissionPolicies, 'file-edit': 'allow', 'terminal-command': 'allow', 'mcp-tool': 'allow' } }
    const settingsStore = { get: async () => settings } as unknown as SettingsStore
    const planJson = JSON.stringify({ summary: 'update', operations: [{ path: 'a.txt', action: 'update', content: 'new\n' }] })
    const streamChat = vi.fn(async (_request: unknown, _signal: unknown, onDelta?: (delta: string) => void) => {
      onDelta?.(planJson)
    })
    const modelManager = { prepareChat: async () => ({ provider: { id: 't', label: 'T', baseUrl: '', streamChat }, settings }) } as unknown as ModelManager
    const service = new AgentService({ getRoot: () => rootDir, projectFiles: fake.projectFiles, modelManager, settingsStore, backupDir })
    vi.mocked(runChildProcess)
      .mockResolvedValueOnce({ stdout: '', stderr: 'fail', code: 1, signal: null, timedOut: false, error: null })
      .mockResolvedValueOnce({ stdout: 'ok', stderr: '', code: 0, signal: null, timedOut: false, error: null })
    const result = await service.verifyFixLoop({ requestId: 'r', mode: 'agent', prompt: 'fix', scope: 'project', scopePath: null, openFilePath: null, customAgent: null } as never)
    expect(streamChat).toHaveBeenCalledTimes(2)
    expect(result.passes).toBe(2)
  })
})

describe('agent native tool calling', () => {
  it('runs two tool calls (first executed, second denied) then finishes', async () => {
    const fake = createFakeFiles({ 'a.txt': 'x' })
    const defaults = createDefaultSettings()
    let streamIndex = 0
    let approvalCount = 0
    const requestApproval = vi.fn(async () => {
      approvalCount += 1
      return approvalCount === 1
    })
    const fetchMock = vi.fn(async () => ({ json: async () => ({ results: [{ title: 'Ex', url: 'https://e.com', snippet: 't' }] }) }))
    vi.stubGlobal('fetch', fetchMock)
    const settings = { ...defaults, selectedModel: 'test-model', agentVerificationCommand: null, permissionPolicies: { ...defaults.permissionPolicies, 'mcp-tool': 'ask' } }
    const settingsStore = { get: async () => settings } as unknown as SettingsStore
    const capturedRequests: { messages: { role: string; content: string }[] }[] = []
    const streamChat = vi.fn(async (request: unknown, _signal: unknown, onDelta?: (d: string) => void, onToolCall?: (tc: { id: string; name: string; arguments: unknown }) => void) => {
      capturedRequests.push(request as { messages: { role: string; content: string }[] })
      if (streamIndex === 0) {
        onToolCall?.({ id: 'tc1', name: 'web_search', arguments: { query: 'first' } })
        onToolCall?.({ id: 'tc2', name: 'web_search', arguments: { query: 'second' } })
      } else {
        onDelta?.('final reply')
      }
      streamIndex += 1
    })
    const modelManager = { prepareChat: async () => ({ provider: { id: 't', label: 'T', baseUrl: '', streamChat }, settings }) } as unknown as ModelManager
    const service = new AgentService({ getRoot: () => rootDir, projectFiles: fake.projectFiles, modelManager, settingsStore, backupDir, requestApproval, diagnostics: [] })
    const events: { type: string; content?: string }[] = []
    await service.run({ requestId: 'r1', mode: 'ask', prompt: 'do thing', scope: 'project', scopePath: null, openFilePath: null, customAgent: null } as never, new AbortController().signal, (e) => events.push(e as { type: string; content?: string }))
    expect(streamChat).toHaveBeenCalledTimes(2)
    expect(requestApproval).toHaveBeenCalledTimes(2)
    expect(fetchMock).toHaveBeenCalled()
    const secondMessages = capturedRequests[1]?.messages ?? []
    expect(secondMessages.some((m) => m.content.includes('Tool result for web_search'))).toBe(true)
    expect(secondMessages.some((m) => m.content.includes('Permission denied'))).toBe(true)
    expect(events.some((e) => e.type === 'answer' && e.content === 'final reply')).toBe(true)
    vi.unstubAllGlobals()
  })

  it('caps tool calls at 8', async () => {
    const fake = createFakeFiles({ 'a.txt': 'x' })
    const defaults = createDefaultSettings()
    let streamIndex = 0
    const fetchMock = vi.fn(async () => ({ json: async () => ({ results: [] }) }))
    vi.stubGlobal('fetch', fetchMock)
    const settings = { ...defaults, selectedModel: 'test-model', agentVerificationCommand: null, permissionPolicies: { ...defaults.permissionPolicies, 'mcp-tool': 'allow' } }
    const settingsStore = { get: async () => settings } as unknown as SettingsStore
    const streamChat = vi.fn(async (_request: unknown, _signal: unknown, _onDelta?: (d: string) => void, onToolCall?: (tc: { id: string; name: string; arguments: unknown }) => void) => {
      onToolCall?.({ id: `tc${streamIndex}`, name: 'web_search', arguments: { query: 'q' } })
      streamIndex += 1
    })
    const modelManager = { prepareChat: async () => ({ provider: { id: 't', label: 'T', baseUrl: '', streamChat }, settings }) } as unknown as ModelManager
    const service = new AgentService({ getRoot: () => rootDir, projectFiles: fake.projectFiles, modelManager, settingsStore, backupDir, diagnostics: [] })
    await service.run({ requestId: 'r2', mode: 'ask', prompt: 'loop', scope: 'project', scopePath: null, openFilePath: null, customAgent: null } as never, new AbortController().signal, () => undefined)
    expect(streamChat.mock.calls.length).toBeLessThanOrEqual(8)
    expect(fetchMock.mock.calls.length).toBeLessThanOrEqual(8)
    vi.unstubAllGlobals()
  })

  it('falls back to text prompt when no tool calls are streamed', async () => {
    const fake = createFakeFiles({ 'a.txt': 'x' })
    const defaults = createDefaultSettings()
    const planJson = JSON.stringify({ summary: 's', operations: [{ path: 'a.txt', action: 'update', content: 'new' }] })
    const settings = { ...defaults, selectedModel: 'test-model', agentVerificationCommand: null, permissionPolicies: { ...defaults.permissionPolicies } }
    const settingsStore = { get: async () => settings } as unknown as SettingsStore
    const streamChat = vi.fn(async (_request: unknown, _signal: unknown, onDelta?: (d: string) => void) => {
      onDelta?.(planJson)
    })
    const modelManager = { prepareChat: async () => ({ provider: { id: 't', label: 'T', baseUrl: '', streamChat }, settings }) } as unknown as ModelManager
    const service = new AgentService({ getRoot: () => rootDir, projectFiles: fake.projectFiles, modelManager, settingsStore, backupDir })
    const events: { type: string; plan?: unknown }[] = []
    await service.run({ requestId: 'r3', mode: 'agent', prompt: 'do', scope: 'project', scopePath: null, openFilePath: null, customAgent: null } as never, new AbortController().signal, (e) => events.push(e as { type: string; plan?: unknown }))
    expect(streamChat).toHaveBeenCalledTimes(1)
    expect(events.some((e) => e.type === 'plan')).toBe(true)
  })

  it('reaches web_search through the loop', async () => {
    const fake = createFakeFiles({ 'a.txt': 'x' })
    const defaults = createDefaultSettings()
    const fetchMock = vi.fn(async () => ({ json: async () => ({ results: [{ title: 'Ex', url: 'https://e.com', snippet: 't' }] }) }))
    vi.stubGlobal('fetch', fetchMock)
    let streamIndex = 0
    const settings = { ...defaults, selectedModel: 'test-model', agentVerificationCommand: null, permissionPolicies: { ...defaults.permissionPolicies, 'mcp-tool': 'allow' } }
    const settingsStore = { get: async () => settings } as unknown as SettingsStore
    const capturedRequests: { messages: { role: string; content: string }[] }[] = []
    const streamChat = vi.fn(async (request: unknown, _signal: unknown, onDelta?: (d: string) => void, onToolCall?: (tc: { id: string; name: string; arguments: unknown }) => void) => {
      capturedRequests.push(request as { messages: { role: string; content: string }[] })
      if (streamIndex === 0) onToolCall?.({ id: 'w1', name: 'web_search', arguments: { query: 'hello' } })
      else onDelta?.('done')
      streamIndex += 1
    })
    const modelManager = { prepareChat: async () => ({ provider: { id: 't', label: 'T', baseUrl: '', streamChat }, settings }) } as unknown as ModelManager
    const service = new AgentService({ getRoot: () => rootDir, projectFiles: fake.projectFiles, modelManager, settingsStore, backupDir, diagnostics: [] })
    await service.run({ requestId: 'r4', mode: 'ask', prompt: 'search', scope: 'project', scopePath: null, openFilePath: null, customAgent: null } as never, new AbortController().signal, () => undefined)
    expect(fetchMock).toHaveBeenCalled()
    const secondMessages = capturedRequests[1]?.messages ?? []
    expect(secondMessages.some((m) => m.content.includes('https://e.com'))).toBe(true)
    vi.unstubAllGlobals()
  })

  it('reaches diagnostics through the loop', async () => {
    const fake = createFakeFiles({ 'a.txt': 'x' })
    const defaults = createDefaultSettings()
    const seeded = [{ level: 'error', file: 'a.ts', line: 2, message: 'boom' }]
    let streamIndex = 0
    const settings = { ...defaults, selectedModel: 'test-model', agentVerificationCommand: null, permissionPolicies: { ...defaults.permissionPolicies } }
    const settingsStore = { get: async () => settings } as unknown as SettingsStore
    const capturedRequests: { messages: { role: string; content: string }[] }[] = []
    const streamChat = vi.fn(async (request: unknown, _signal: unknown, onDelta?: (d: string) => void, onToolCall?: (tc: { id: string; name: string; arguments: unknown }) => void) => {
      capturedRequests.push(request as { messages: { role: string; content: string }[] })
      if (streamIndex === 0) onToolCall?.({ id: 'd1', name: 'diagnostics', arguments: {} })
      else onDelta?.('done')
      streamIndex += 1
    })
    const modelManager = { prepareChat: async () => ({ provider: { id: 't', label: 'T', baseUrl: '', streamChat }, settings }) } as unknown as ModelManager
    const service = new AgentService({ getRoot: () => rootDir, projectFiles: fake.projectFiles, modelManager, settingsStore, backupDir, diagnostics: seeded })
    await service.run({ requestId: 'r5', mode: 'ask', prompt: 'diag', scope: 'project', scopePath: null, openFilePath: null, customAgent: null } as never, new AbortController().signal, () => undefined)
    const secondMessages = capturedRequests[1]?.messages ?? []
    expect(secondMessages.some((m) => m.content.includes('boom'))).toBe(true)
  })
})
