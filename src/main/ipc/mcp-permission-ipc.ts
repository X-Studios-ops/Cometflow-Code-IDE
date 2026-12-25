import { BrowserWindow, ipcMain, type WebContents } from 'electron'
import { IPC } from '@shared/contracts'
import type { PermissionApprovalRequest } from '@shared/permission-gate'
import type { McpCallToolRequest, McpToolCallResult } from '@shared/mcp'
import type { AgentService } from '../agent/agent-service'
import type { McpManager } from '../mcp/mcp-client'

export interface McpPermissionIpcOptions {
  agentService: AgentService
  mcpManager?: McpManager
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readText(raw: unknown, label: string, maxLength: number): string {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > maxLength) {
    throw new Error(`The ${label} is not valid.`)
  }
  return raw
}

/**
 * Registers the MCP tool IPC handlers and the approval broker that shows the
 * agent permission dialog in the app window. A missing window or a stopped
 * request counts as "deny".
 */
export function registerMcpPermissionIpc({
  agentService,
  mcpManager
}: McpPermissionIpcOptions): () => void {
  const pendingPermissions = new Map<string, { senderId: number; resolve: (allow: boolean) => void }>()
  const approvalSenders = new Map<string, WebContents>()

  const requestApproval = (request: PermissionApprovalRequest, signal: AbortSignal): Promise<boolean> => {
    return new Promise<boolean>((resolve) => {
      const mapped = approvalSenders.get(request.requestId)
      const sender = mapped && !mapped.isDestroyed()
        ? mapped
        : BrowserWindow.getAllWindows().find((window) => !window.isDestroyed())?.webContents
      if (!sender || sender.isDestroyed()) {
        resolve(false)
        return
      }
      const state: { timer?: NodeJS.Timeout } = {}
      const finish = (allow: boolean): void => {
        if (state.timer) clearTimeout(state.timer)
        signal.removeEventListener('abort', onAbort)
        if (pendingPermissions.get(request.id)?.resolve === finish) pendingPermissions.delete(request.id)
        resolve(allow)
      }
      const onAbort = (): void => finish(false)
      state.timer = setTimeout(() => finish(false), 120_000)
      state.timer.unref?.()
      signal.addEventListener('abort', onAbort, { once: true })
      pendingPermissions.set(request.id, { senderId: sender.id, resolve: finish })
      sender.send(IPC.agentPermission, request)
    })
  }
  agentService.setApprovalRequester(requestApproval)

  ipcMain.handle(IPC.agentPermissionResponse, (_event, rawId: unknown, rawAllow: unknown) => {
    if (typeof rawId !== 'string' || rawId.length === 0 || rawId.length > 200) return
    if (typeof rawAllow !== 'boolean') return
    const pending = pendingPermissions.get(rawId)
    if (!pending) return
    pending.resolve(rawAllow)
  })

  ipcMain.handle(IPC.mcpList, async () => (mcpManager ? mcpManager.list() : []))
  ipcMain.handle(IPC.mcpRefresh, async () => (mcpManager ? mcpManager.refresh() : []))
  ipcMain.handle(IPC.mcpCallTool, async (event, raw: unknown): Promise<McpToolCallResult> => {
    if (!isRecord(raw)) throw new Error('The MCP tool request is not valid.')
    const requestId = readText(raw.requestId, 'request id', 100)
    const server = readText(raw.server, 'server name', 200)
    const tool = readText(raw.tool, 'tool name', 200)
    const request: McpCallToolRequest = { requestId, server, tool, arguments: raw.arguments ?? {} }
    approvalSenders.set(requestId, event.sender)
    try {
      return await agentService.callMcpTool(request, new AbortController().signal)
    } finally {
      approvalSenders.delete(requestId)
    }
  })

  return () => {
    for (const pending of pendingPermissions.values()) pending.resolve(false)
    pendingPermissions.clear()
    approvalSenders.clear()
    agentService.setApprovalRequester(null)
    mcpManager?.dispose()
    for (const channel of [IPC.agentPermissionResponse, IPC.mcpList, IPC.mcpRefresh, IPC.mcpCallTool]) {
      ipcMain.removeHandler(channel)
    }
  }
}
