import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { AgentEvent } from '@shared/agent'
import type { PermissionApprovalRequest, PermissionPolicies } from '@shared/permission-gate'
import { createDefaultSettings } from '@shared/settings'
import type { ProjectFiles } from '../files/file-service'
import type { ModelManager } from '../model-manager/model-manager'
import type { SettingsStore } from '../settings/settings-store'
import { AgentService, type ApprovalRequester } from './agent-service'

interface FakeFiles {
  files: Map<string, string>
  failWrites: Set<string>
  failRemoves: Set<string>
  projectFiles: ProjectFiles
}

function createFakeFiles(initial: Record<string, string>): FakeFiles {
  const files = new Map(Object.entries(initial))
  const failWrites = new Set<string>()
  const failRemoves = new Set<string>()
  const projectFiles = {
    async readFile(path: string) {
      const content = files.get(path)
      if (content === undefined) throw new Error(`No file: ${path}`)
      return { path, content, sizeBytes: content.length }
    },
    async applyWrite(path: string, content: string) {
      if (failWrites.has(path)) throw new Error(`Write failed: ${path}`)
      files.set(path, content)
    },
    async remove(path: string) {
      if (failRemoves.has(path)) throw new Error(`Delete failed: ${path}`)
      files.delete(path)
    },
    async searchFiles() {
      return { files: [...files.keys()] }
    },
    async list() {
      return []
    }
  } as unknown as ProjectFiles
  return { files, failWrites, failRemoves, projectFiles }
}

let backupDir: string
let rootDir: string

beforeEach(async () => {
  backupDir = await mkdtemp(join(tmpdir(), 'cometflow-agent-'))
  // A real folder on every platform, so terminal commands start in an existing working directory.
  rootDir = await mkdtemp(join(tmpdir(), 'cometflow-agent-root-'))
})

afterEach(async () => {
  await rm(backupDir, { recursive: true, force: true })
  await rm(rootDir, { recursive: true, force: true })
})

function createService(
  fake: FakeFiles,
  options: {
    streamChat?: (request: { messages: { role: string; content: string }[] }) => Promise<void>
    policies?: Partial<PermissionPolicies>
    requestApproval?: ApprovalRequester
    mcpManager?: { callTool: (server: string, tool: string, args: unknown) => Promise<unknown> }
  } = {}
): AgentService {
  const defaults = createDefaultSettings()
  const settings = {
    ...defaults,
    selectedModel: 'test-model',
    agentVerificationCommand: null,
    permissionPolicies: { ...defaults.permissionPolicies, ...options.policies }
  }
  const settingsStore = { get: async () => settings } as unknown as SettingsStore
  const modelManager = {
    prepareChat: async () => ({
      provider: {
        id: 'test',
        label: 'Test',
        baseUrl: 'http://127.0.0.1:11434',
        streamChat: async (request: { messages: { role: string; content: string }[] }, _signal: unknown, _onDelta: (delta: string) => void) => {
          if (options.streamChat) await options.streamChat(request)
        }
      },
      settings
    })
  } as unknown as ModelManager
  return new AgentService({
    getRoot: () => rootDir,
    projectFiles: fake.projectFiles,
    modelManager,
    settingsStore,
    backupDir,
    requestApproval: options.requestApproval ?? (async () => true),
    mcpManager: options.mcpManager
  })
}

describe('AgentService', () => {
  it('rolls back files it already changed when a later write fails', async () => {
    const fake = createFakeFiles({ 'a.txt': 'old a\n', 'b.txt': 'old b\n' })
    fake.failWrites.add('b.txt')
    const service = createService(fake)
    const events: AgentEvent[] = []

    await expect(
      service.apply(
        {
          summary: 'Update both files',
          operations: [
            { path: 'a.txt', action: 'update', content: 'new a\n' },
            { path: 'b.txt', action: 'update', content: 'new b\n' }
          ]
        },
        ['a.txt', 'b.txt'],
        (event) => events.push(event),
        'req-1'
      )
    ).rejects.toThrow(/put back/)

    expect(fake.files.get('a.txt')).toBe('old a\n')
    expect(fake.files.get('b.txt')).toBe('old b\n')
    expect(service.hasUndo()).toBe(false)
    expect(service.recovery()).toBeNull()
  })

  it('reports a failed delete and rolls back earlier changes instead of claiming success', async () => {
    const fake = createFakeFiles({ 'a.txt': 'old a\n', 'c.txt': 'keep me\n' })
    fake.failRemoves.add('c.txt')
    const service = createService(fake)

    await expect(
      service.apply(
        {
          summary: 'Edit and delete',
          operations: [
            { path: 'a.txt', action: 'update', content: 'new a\n' },
            { path: 'c.txt', action: 'delete', content: null }
          ]
        },
        ['a.txt', 'c.txt'],
        () => undefined,
        'req-2'
      )
    ).rejects.toThrow(/Delete failed/)

    expect(fake.files.get('a.txt')).toBe('old a\n')
    expect(fake.files.get('c.txt')).toBe('keep me\n')
  })

  it('rejects invalid operations from the renderer and skips files the user did not approve', async () => {
    const fake = createFakeFiles({ 'a.txt': 'old\n', 'b.txt': 'old b\n' })
    const service = createService(fake)

    await expect(
      service.apply(
        {
          summary: 'Bad action',
          operations: [{ path: 'a.txt', action: 'overwrite' as never, content: 'x' }]
        },
        ['a.txt'],
        () => undefined,
        'req-3'
      )
    ).rejects.toThrow(/unknown action/)

    await expect(
      service.apply(
        {
          summary: 'No content',
          operations: [{ path: 'a.txt', action: 'update', content: null }]
        },
        ['a.txt'],
        () => undefined,
        'req-4'
      )
    ).rejects.toThrow(/missing the new content/)

    const result = await service.apply(
      {
        summary: 'Only a is approved',
        operations: [
          { path: 'a.txt', action: 'update', content: 'new\n' },
          { path: 'b.txt', action: 'update', content: 'new b\n' }
        ]
      },
      ['a.txt'],
      () => undefined,
      'req-5'
    )
    expect(result.files).toEqual(['a.txt'])
    expect(fake.files.get('a.txt')).toBe('new\n')
    expect(fake.files.get('b.txt')).toBe('old b\n')
  })

  it('stops a paused run when it is cancelled and reports the stop', async () => {
    const fake = createFakeFiles({})
    const service = createService(fake)
    const controller = new AbortController()
    const events: AgentEvent[] = []
    service.pause('req-paused')

    const running = service.run(
      {
        requestId: 'req-paused',
        mode: 'agent',
        prompt: 'Change something',
        scope: 'project',
        scopePath: null,
        openFilePath: null
      },
      controller.signal,
      (event) => events.push(event)
    )
    await new Promise((resolve) => setTimeout(resolve, 10))
    controller.abort()
    await running

    expect(events).toContainEqual({ requestId: 'req-paused', type: 'error', message: 'Stopped.' })
  })

  it('forgets per-request failure history after clearRequest', async () => {
    const fake = createFakeFiles({})
    const service = createService(fake, {
      streamChat: async () => {
        throw new Error('model is down')
      }
    })
    const request = {
      requestId: 'req-fail',
      mode: 'agent' as const,
      prompt: 'Do the task',
      scope: 'project' as const,
      scopePath: null,
      openFilePath: null
    }
    const run = async (): Promise<AgentEvent | undefined> => {
      const events: AgentEvent[] = []
      await service.run(request, new AbortController().signal, (event) => events.push(event))
      return events.find((event) => event.type === 'error')
    }

    expect(await run()).toMatchObject({ message: 'model is down', retryable: true })
    expect(await run()).toMatchObject({ message: 'model is down', retryable: false })
    service.clearRequest('req-fail')
    expect(await run()).toMatchObject({ message: 'model is down', retryable: true })
  })

  it('includes project memory and rules in agent context', async () => {
    const fake = createFakeFiles({ 'AGENTS.md': 'rule one', '.cometflow/memory.md': 'remember this' })
    let captured = ''
    const service = createService(fake, {
      streamChat: async (request) => {
        captured = request.messages[1]?.content ?? ''
      }
    })
    const request = {
      requestId: 'req-memory',
      mode: 'ask' as const,
      prompt: 'Do the task',
      scope: 'project' as const,
      scopePath: null,
      openFilePath: null
    }
    const events: AgentEvent[] = []
    await service.run(request, new AbortController().signal, (event) => events.push(event))
    expect(captured).toContain('AGENTS.md')
    expect(captured).toContain('rule one')
    expect(captured).toContain('.cometflow/memory.md')
    expect(captured).toContain('remember this')
  })

  it('applies a custom agent override for model and system prompt', async () => {
    const fake = createFakeFiles({
      '.cometflow/agents.json': JSON.stringify({
        agents: [{ name: 'Reviewer', description: '', systemPrompt: 'REVIEW PROMPT', model: 'custom-model', allowedTools: [] }]
      })
    })
    let capturedModel = ''
    let capturedSystem = ''
    const service = createService(fake, {
      streamChat: async (request: { model?: string; messages?: { role: string; content: string }[] }) => {
        capturedModel = request.model ?? ''
        capturedSystem = request.messages?.[0]?.content ?? ''
      }
    })
    const request = {
      requestId: 'req-custom',
      mode: 'ask' as const,
      prompt: 'Do the task',
      scope: 'project' as const,
      scopePath: null,
      openFilePath: null,
      customAgent: 'Reviewer'
    }
    const events: AgentEvent[] = []
    await service.run(request, new AbortController().signal, (event) => events.push(event))
    expect(capturedModel).toBe('custom-model')
    expect(capturedSystem).toBe('REVIEW PROMPT')
    expect(events).toContainEqual({ requestId: 'req-custom', type: 'status', status: 'done' })
  })

  it('keeps the built-in prompt and model when no custom agent is selected', async () => {
    const fake = createFakeFiles({})
    let capturedModel = ''
    let capturedSystem = ''
    const service = createService(fake, {
      streamChat: async (request: { model?: string; messages?: { role: string; content: string }[] }) => {
        capturedModel = request.model ?? ''
        capturedSystem = request.messages?.[0]?.content ?? ''
      }
    })
    const request = {
      requestId: 'req-builtin',
      mode: 'ask' as const,
      prompt: 'Do the task',
      scope: 'project' as const,
      scopePath: null,
      openFilePath: null
    }
    await service.run(request, new AbortController().signal, () => undefined)
    expect(capturedModel).toBe('test-model')
    expect(capturedSystem).toContain('coding agent inside Cometflow IDE')
  })

  it('includes approved specs in agent context', async () => {
    const fake = createFakeFiles({ '.cometflow/specs/foo.md': 'SPEC CONTENT HERE' })
    let captured = ''
    const service = createService(fake, {
      streamChat: async (request: { messages?: { role: string; content: string }[] }) => {
        captured = request.messages?.[1]?.content ?? ''
      }
    })
    const request = {
      requestId: 'req-spec',
      mode: 'ask' as const,
      prompt: 'Do the task',
      scope: 'project' as const,
      scopePath: null,
      openFilePath: null
    }
    await service.run(request, new AbortController().signal, () => undefined)
    expect(captured).toContain('SPEC CONTENT HERE')
  })

  it('includes a spec saved through the real docs/specs path in agent context', async () => {
    const fake = createFakeFiles({ 'docs/specs/saved-spec.md': 'SAVED SPEC CONTENT' })
    let captured = ''
    const service = createService(fake, {
      streamChat: async (request: { messages?: { role: string; content: string }[] }) => {
        captured = request.messages?.[1]?.content ?? ''
      }
    })
    const request = {
      requestId: 'req-saved-spec',
      mode: 'ask' as const,
      prompt: 'Do the task',
      scope: 'project' as const,
      scopePath: null,
      openFilePath: null
    }
    await service.run(request, new AbortController().signal, () => undefined)
    expect(captured).toContain('SAVED SPEC CONTENT')
  })

  it('still reads a legacy spec from .cometflow/specs', async () => {
    const fake = createFakeFiles({ '.cometflow/specs/legacy-spec.md': 'LEGACY SPEC CONTENT' })
    let captured = ''
    const service = createService(fake, {
      streamChat: async (request: { messages?: { role: string; content: string }[] }) => {
        captured = request.messages?.[1]?.content ?? ''
      }
    })
    const request = {
      requestId: 'req-legacy-spec',
      mode: 'ask' as const,
      prompt: 'Do the task',
      scope: 'project' as const,
      scopePath: null,
      openFilePath: null
    }
    await service.run(request, new AbortController().signal, () => undefined)
    expect(captured).toContain('LEGACY SPEC CONTENT')
  })
})

describe('AgentService permission gate', () => {
  const plan = {
    summary: 'Update a file',
    operations: [{ path: 'a.txt', action: 'update' as const, content: 'new a\n' }]
  }

  it('allows a file edit without asking when the file-edit policy is allow', async () => {
    const fake = createFakeFiles({ 'a.txt': 'old a\n' })
    let asked = 0
    const service = createService(fake, {
      policies: { 'file-edit': 'allow' },
      requestApproval: async () => {
        asked += 1
        return true
      }
    })
    const result = await service.apply(plan, ['a.txt'], () => undefined, 'req-allow')
    expect(result.files).toEqual(['a.txt'])
    expect(fake.files.get('a.txt')).toBe('new a\n')
    expect(asked).toBe(0)
  })

  it('asks before a file edit and leaves the file unchanged when the user denies', async () => {
    const fake = createFakeFiles({ 'a.txt': 'old a\n' })
    const requests: PermissionApprovalRequest[] = []
    let allow = false
    const service = createService(fake, {
      policies: { 'file-edit': 'ask' },
      requestApproval: async (request) => {
        requests.push(request)
        return allow
      }
    })
    await expect(service.apply(plan, ['a.txt'], () => undefined, 'req-ask-deny')).rejects.toThrow(/Permission denied/)
    expect(fake.files.get('a.txt')).toBe('old a\n')
    expect(requests).toHaveLength(1)
    expect(requests[0]).toMatchObject({ requestId: 'req-ask-deny', action: 'file-edit' })
    expect(requests[0]?.detail).toContain('update a.txt')

    allow = true
    const result = await service.apply(plan, ['a.txt'], () => undefined, 'req-ask-allow')
    expect(result.files).toEqual(['a.txt'])
    expect(fake.files.get('a.txt')).toBe('new a\n')
    expect(requests).toHaveLength(2)
  })

  it('refuses a file edit when the policy is deny and does not ask', async () => {
    const fake = createFakeFiles({ 'a.txt': 'old a\n' })
    let asked = 0
    const service = createService(fake, {
      policies: { 'file-edit': 'deny' },
      requestApproval: async () => {
        asked += 1
        return true
      }
    })
    await expect(service.apply(plan, ['a.txt'], () => undefined, 'req-deny')).rejects.toThrow(/Permission denied/)
    expect(fake.files.get('a.txt')).toBe('old a\n')
    expect(asked).toBe(0)
    expect(service.hasUndo()).toBe(false)
  })

  it('routes an MCP tool call through the gate: ask shows server, tool and arguments, deny goes back to the model', async () => {
    const fake = createFakeFiles({})
    const requests: PermissionApprovalRequest[] = []
    let allow = false
    const calls: { server: string; tool: string; args: unknown }[] = []
    const service = createService(fake, {
      policies: { 'mcp-tool': 'ask' },
      mcpManager: {
        callTool: async (server, tool, args) => {
          calls.push({ server, tool, args })
          return { content: [{ type: 'text', text: 'tool result' }] }
        }
      },
      requestApproval: async (request) => {
        requests.push(request)
        return allow
      }
    })
    const input = { requestId: 'req-mcp-1', server: 'files', tool: 'read_file', arguments: { path: 'src/a.ts' } }
    const denied = await service.callMcpTool(input, new AbortController().signal)
    expect(denied).toMatchObject({ ok: false, denied: true, error: expect.stringContaining('Permission denied') })
    expect(calls).toHaveLength(0)
    expect(requests).toHaveLength(1)
    expect(requests[0]).toMatchObject({
      requestId: 'req-mcp-1',
      action: 'mcp-tool',
      server: 'files',
      tool: 'read_file',
      arguments: { path: 'src/a.ts' }
    })
    expect(requests[0]?.prompt).toContain('files/read_file')

    allow = true
    const allowed = await service.callMcpTool(input, new AbortController().signal)
    expect(allowed).toEqual({ ok: true, content: { content: [{ type: 'text', text: 'tool result' }] }, error: null, denied: false })
    expect(calls).toEqual([{ server: 'files', tool: 'read_file', args: { path: 'src/a.ts' } }])
  })

  it('refuses an MCP tool call when the mcp-tool policy is deny', async () => {
    const fake = createFakeFiles({})
    let asked = 0
    let called = 0
    const service = createService(fake, {
      policies: { 'mcp-tool': 'deny' },
      mcpManager: {
        callTool: async () => {
          called += 1
          return null
        }
      },
      requestApproval: async () => {
        asked += 1
        return true
      }
    })
    const result = await service.callMcpTool(
      { requestId: 'req-mcp-deny', server: 'files', tool: 'read_file', arguments: {} },
      new AbortController().signal
    )
    expect(result.ok).toBe(false)
    expect(result.denied).toBe(true)
    expect(result.error).toContain('Permission denied')
    expect(asked).toBe(0)
    expect(called).toBe(0)
  })

  it('kills a destructive terminal command when the destructive policy is deny, even if terminal-command is allow', async () => {
    const fake = createFakeFiles({})
    let asked = 0
    const service = createService(fake, {
      policies: { 'terminal-command': 'allow', destructive: 'deny' },
      requestApproval: async () => {
        asked += 1
        return true
      }
    })
    await expect(
      service.runTerminalCommand('rm -rf build', 'req-destructive', new AbortController().signal)
    ).rejects.toThrow(/Permission denied/)
    expect(asked).toBe(0)
  })

  it('runs a terminal command after the ask dialog is approved and refuses it when denied', async () => {
    const fake = createFakeFiles({})
    const requests: PermissionApprovalRequest[] = []
    let allow = false
    const service = createService(fake, {
      policies: { 'terminal-command': 'ask' },
      requestApproval: async (request) => {
        requests.push(request)
        return allow
      }
    })
    await expect(
      service.runTerminalCommand('echo gate-should-not-run', 'req-term-deny', new AbortController().signal)
    ).rejects.toThrow(/Permission denied/)
    expect(requests[0]).toMatchObject({ action: 'terminal-command', detail: 'echo gate-should-not-run' })

    allow = true
    const result = await service.runTerminalCommand('echo gate-approved', 'req-term-allow', new AbortController().signal)
    expect(result.stdout).toContain('gate-approved')
    expect(requests).toHaveLength(2)
  })
})
