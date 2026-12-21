export type AgentRole = 'planner' | 'coder' | 'reviewer' | 'tester' | 'docs'

export const AGENT_ROLES: AgentRole[] = ['planner', 'coder', 'reviewer', 'tester', 'docs']

export interface AgentBudget { usedTokens: number; maxTokens: number; steps: number; maxSteps: number }

export function canContinue(budget: AgentBudget): boolean {
  return budget.usedTokens < budget.maxTokens && budget.steps < budget.maxSteps
}

export function nextRole(current: AgentRole | null): AgentRole | null {
  if (current === null) return 'planner'
  const index = AGENT_ROLES.indexOf(current)
  if (index < 0 || index === AGENT_ROLES.length - 1) return null
  return AGENT_ROLES[index + 1] ?? null
}

export function addTokens(budget: AgentBudget, tokens: number): AgentBudget {
  return { ...budget, usedTokens: budget.usedTokens + tokens }
}