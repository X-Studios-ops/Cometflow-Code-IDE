export type WorkflowStepKind = 'task' | 'shell' | 'git-commit' | 'git-push' | 'deploy' | 'test'

export interface WorkflowStep {
  id: string
  kind: WorkflowStepKind
  command?: string
  continueOnError?: boolean
}

export interface Workflow {
  name: string
  steps: WorkflowStep[]
}

export function validateWorkflow(workflow: Workflow): string | null {
  if (!workflow.name.trim()) return 'Workflow name is required.'
  if (workflow.steps.length === 0) return 'Workflow needs at least one step.'
  for (const step of workflow.steps) {
    if (!step.id.trim()) return 'Step id is required.'
    if (step.kind === 'shell' && !step.command?.trim()) return 'Shell step needs a command.'
  }
  return null
}

export function orderedSteps(workflow: Workflow): WorkflowStep[] {
  return [...workflow.steps]
}

export function shouldStopAfterFailure(step: WorkflowStep, failed: boolean): boolean {
  if (!failed) return false
  return !(step.continueOnError === true)
}