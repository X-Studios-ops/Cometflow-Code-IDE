export type PermissionPolicy = 'allow' | 'ask' | 'deny'

export type PermissionAction =
  | 'terminal-command'
  | 'file-edit'
  | 'network-request'
  | 'dependency-install'
  | 'deploy'
  | 'destructive'
  | 'mcp-tool'

export interface PermissionDecision {
  action: PermissionAction
  policy: PermissionPolicy
  allowed: boolean
  needsApproval: boolean
}

export interface PermissionPolicies {
  'terminal-command': PermissionPolicy
  'file-edit': PermissionPolicy
  'network-request': PermissionPolicy
  'dependency-install': PermissionPolicy
  deploy: PermissionPolicy
  destructive: PermissionPolicy
  'mcp-tool': PermissionPolicy
}

export const PERMISSION_POLICIES: PermissionPolicy[] = ['allow', 'ask', 'deny']

export const PERMISSION_ACTION_LABELS: Record<PermissionAction, string> = {
  'terminal-command': 'Terminal commands',
  'file-edit': 'File edits',
  'network-request': 'Network requests',
  'dependency-install': 'Dependency installs',
  deploy: 'Deploys',
  destructive: 'Destructive commands',
  'mcp-tool': 'MCP tool calls'
}

export const DEFAULT_POLICIES: PermissionPolicies = {
  'terminal-command': 'ask',
  'file-edit': 'ask',
  'network-request': 'deny',
  'dependency-install': 'ask',
  deploy: 'ask',
  destructive: 'ask',
  'mcp-tool': 'ask'
}

export function decidePermission(
  policies: Partial<PermissionPolicies>,
  action: PermissionAction
): PermissionDecision {
  const policy = (policies[action] ?? DEFAULT_POLICIES[action]) as PermissionPolicy
  return {
    action,
    policy,
    allowed: policy !== 'deny',
    needsApproval: policy === 'ask'
  }
}

export function permissionPrompt(action: PermissionAction, detail: string): string {
  switch (action) {
    case 'terminal-command':
      return `The agent wants to run a terminal command: ${detail}. Allow?`
    case 'file-edit':
      return `The agent wants to edit a file: ${detail}. Allow?`
    case 'network-request':
      return `The agent wants to make a network request: ${detail}. Allow?`
    case 'dependency-install':
      return `The agent wants to install a dependency: ${detail}. Allow?`
    case 'deploy':
      return `The agent wants to deploy: ${detail}. Allow?`
    case 'destructive':
      return `The agent wants to perform a destructive action: ${detail}. Allow?`
    case 'mcp-tool':
      return `The agent wants to call an MCP tool: ${detail}. Allow?`
  }
}

export interface PermissionApprovalRequest {
  id: string
  requestId: string
  action: PermissionAction
  detail: string
  prompt: string
  server?: string
  tool?: string
  arguments?: unknown
}
