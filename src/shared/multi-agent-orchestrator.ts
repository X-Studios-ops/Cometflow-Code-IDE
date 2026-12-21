import { type AgentBudget, canContinue, nextRole, addTokens } from './multi-agent'

export interface OrchestratorTransport {
  call(role: string, prompt: string): Promise<{ text: string; tokens: number }>
}

export interface OrchestratorResult {
  timeline: { role: string; text: string }[]
  stoppedReason: string | null
}

export async function runOrchestrator(task: string, transport: OrchestratorTransport, budget: AgentBudget, approveWrite: () => boolean): Promise<OrchestratorResult> {
  const timeline: { role: string; text: string }[] = []
  let current: string | null = null
  let stoppedReason: string | null = null
  let state: AgentBudget = budget
  while (true) {
    const next = nextRole(current as 'planner' | null)
    if (next === null) break
    if (!canContinue(state)) { stoppedReason = 'budget or step limit reached'; break }
    const prompt = `Task: ${task}\nRole: ${next}`
    let result
    try {
      result = await transport.call(next, prompt)
    } catch (error) {
      stoppedReason = `call failed: ${error instanceof Error ? error.message : String(error)}`
      break
    }
    if (next === 'coder' && !approveWrite()) {
      stoppedReason = 'approval required'
      break
    }
    timeline.push({ role: next, text: result.text })
    state = addTokens({ ...state, steps: state.steps + 1 }, result.tokens)
    current = next
  }
  return { timeline, stoppedReason }
}