export type PermissionPolicy = 'allow' | 'ask' | 'deny'

export type PermissionAction =
  | 'terminal-command'
  | 'file-edit'
  | 'network-request'
  | 'dependency-install'
  | 'deploy'
  | 'destructive'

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
}

export const DEFAULT_POLICIES: PermissionPolicies = {
  'terminal-command': 'ask',
  'file-edit': 'ask',
  'network-request': 'deny',
  'dependency-install': 'ask',
  deploy: 'ask',
  destructive: 'ask'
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
  }
}
