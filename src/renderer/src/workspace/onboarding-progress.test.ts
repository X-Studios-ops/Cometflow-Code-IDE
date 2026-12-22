import { describe, expect, it } from 'vitest'
import type { StorageLike } from './onboarding-progress'
import {
  ONBOARDING_STEPS,
  defaultProgress,
  dismissOnboarding,
  isOnboardingVisible,
  markStepComplete,
  markStepIncomplete,
  progressPercent,
  readProgress,
  stepAction,
  writeProgress
} from './onboarding-progress'

function memoryStorage(): StorageLike {
  const data = new Map<string, string>()
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value)
    },
    removeItem: (key) => {
      data.delete(key)
    }
  }
}

describe('onboarding progress', () => {
  it('starts empty and visible', () => {
    const storage = memoryStorage()
    const progress = readProgress(storage)
    expect(progress.completed).toEqual([])
    expect(progress.dismissed).toBe(false)
    expect(isOnboardingVisible(progress)).toBe(true)
    expect(progressPercent(progress)).toBe(0)
  })

  it('marks a step complete and persists', () => {
    const storage = memoryStorage()
    const next = markStepComplete(storage, 'open-folder')
    expect(next.completed).toContain('open-folder')
    const reloaded = readProgress(storage)
    expect(reloaded.completed).toContain('open-folder')
  })

  it('does not duplicate a completed step', () => {
    const storage = memoryStorage()
    markStepComplete(storage, 'open-folder')
    const second = markStepComplete(storage, 'open-folder')
    expect(second.completed.filter((id) => id === 'open-folder')).toHaveLength(1)
  })

  it('marks a step incomplete', () => {
    const storage = memoryStorage()
    markStepComplete(storage, 'open-folder')
    const next = markStepIncomplete(storage, 'open-folder')
    expect(next.completed).not.toContain('open-folder')
  })

  it('computes progress percent', () => {
    const storage = memoryStorage()
    markStepComplete(storage, 'open-folder')
    markStepComplete(storage, 'connect-provider')
    const progress = readProgress(storage)
    expect(progressPercent(progress)).toBe(50)
  })

  it('dismisses and stays dismissed after reload', () => {
    const storage = memoryStorage()
    const dismissed = dismissOnboarding(storage)
    expect(dismissed.dismissed).toBe(true)
    expect(isOnboardingVisible(dismissed)).toBe(false)
    const reloaded = readProgress(storage)
    expect(reloaded.dismissed).toBe(true)
  })

  it('ignores unknown step ids in stored data', () => {
    const storage = memoryStorage()
    storage.setItem('cometflow.onboarding.checklist.v1', JSON.stringify({ completed: ['nope', 'open-folder'], dismissed: false }))
    const progress = readProgress(storage)
    expect(progress.completed).toEqual(['open-folder'])
  })

  it('handles corrupt storage', () => {
    const storage = memoryStorage()
    storage.setItem('cometflow.onboarding.checklist.v1', '{not json')
    expect(readProgress(storage)).toEqual(defaultProgress())
  })

  it('writes progress directly', () => {
    const storage = memoryStorage()
    writeProgress(storage, { completed: ['ask-question'], dismissed: false })
    expect(readProgress(storage).completed).toEqual(['ask-question'])
  })

  it('has four steps', () => {
    expect(ONBOARDING_STEPS).toHaveLength(4)
  })

  it('maps each step to an action', () => {
    expect(stepAction('open-folder')).toBe('open-folder')
    expect(stepAction('connect-provider')).toBe('open-models')
    expect(stepAction('ask-question')).toBe('focus-chat')
    expect(stepAction('commit-push')).toBe('open-source-control')
  })
})
