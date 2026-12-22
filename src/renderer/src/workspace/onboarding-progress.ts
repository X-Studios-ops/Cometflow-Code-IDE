export const ONBOARDING_STORAGE_KEY = 'cometflow.onboarding.checklist.v1'

export const ONBOARDING_STEPS = [
  { id: 'open-folder', label: 'Open or clone a folder' },
  { id: 'connect-provider', label: 'Connect an AI provider or start Ollama' },
  { id: 'ask-question', label: 'Ask the AI one question' },
  { id: 'commit-push', label: 'Commit or push something' }
] as const

export type OnboardingStepId = (typeof ONBOARDING_STEPS)[number]['id']

export interface OnboardingProgress {
  completed: OnboardingStepId[]
  dismissed: boolean
}

export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export function defaultProgress(): OnboardingProgress {
  return { completed: [], dismissed: false }
}

export function readProgress(storage: StorageLike): OnboardingProgress {
  try {
    const raw = storage.getItem(ONBOARDING_STORAGE_KEY)
    if (!raw) return defaultProgress()
    const parsed = JSON.parse(raw) as Partial<OnboardingProgress>
    const completed = Array.isArray(parsed.completed)
      ? parsed.completed.filter((id): id is OnboardingStepId =>
          ONBOARDING_STEPS.some((step) => step.id === id)
        )
      : []
    return {
      completed,
      dismissed: parsed.dismissed === true
    }
  } catch {
    return defaultProgress()
  }
}

export function writeProgress(storage: StorageLike, progress: OnboardingProgress): void {
  storage.setItem(ONBOARDING_STORAGE_KEY, JSON.stringify(progress))
}

export function markStepComplete(
  storage: StorageLike,
  stepId: OnboardingStepId
): OnboardingProgress {
  const progress = readProgress(storage)
  if (!progress.completed.includes(stepId)) {
    progress.completed = [...progress.completed, stepId]
  }
  writeProgress(storage, progress)
  return progress
}

export function markStepIncomplete(
  storage: StorageLike,
  stepId: OnboardingStepId
): OnboardingProgress {
  const progress = readProgress(storage)
  progress.completed = progress.completed.filter((id) => id !== stepId)
  writeProgress(storage, progress)
  return progress
}

export function dismissOnboarding(storage: StorageLike): OnboardingProgress {
  const progress = readProgress(storage)
  progress.dismissed = true
  writeProgress(storage, progress)
  return progress
}

export function resetOnboarding(storage: StorageLike): OnboardingProgress {
  storage.removeItem(ONBOARDING_STORAGE_KEY)
  return defaultProgress()
}

export function isOnboardingVisible(progress: OnboardingProgress): boolean {
  return !progress.dismissed
}

export function progressCount(progress: OnboardingProgress): number {
  return progress.completed.length
}

export function progressPercent(progress: OnboardingProgress): number {
  return Math.round((progress.completed.length / ONBOARDING_STEPS.length) * 100)
}

export function isStepComplete(progress: OnboardingProgress, stepId: OnboardingStepId): boolean {
  return progress.completed.includes(stepId)
}

export type OnboardingAction =
  | 'open-folder'
  | 'open-models'
  | 'focus-chat'
  | 'open-source-control'

/** Maps each onboarding step to the UI action that completes it. */
export function stepAction(stepId: OnboardingStepId): OnboardingAction {
  switch (stepId) {
    case 'open-folder':
      return 'open-folder'
    case 'connect-provider':
      return 'open-models'
    case 'ask-question':
      return 'focus-chat'
    case 'commit-push':
      return 'open-source-control'
  }
}