import { useEffect, useState } from 'react'
import { Bug, Check, Code, ListChecks, X } from 'lucide-react'
import { CometOrbit } from '@renderer/app-shell/Brand'
import {
  ONBOARDING_STEPS,
  dismissOnboarding,
  isOnboardingVisible,
  markStepComplete,
  markStepIncomplete,
  progressPercent,
  readProgress,
  type OnboardingStepId
} from './onboarding-progress'
import './workspace.css'

const STARTERS = [
  {
    title: 'Untangle an error',
    description: 'Paste an error message and get a clear next step.',
    prompt: 'Explain this error and how to fix it:\n\n',
    icon: Bug
  },
  {
    title: 'Plan a feature',
    description: 'Turn a rough idea into a small, clear plan.',
    prompt: 'Help me plan a new feature. Ask me clarifying questions before you suggest steps.',
    icon: ListChecks
  },
  {
    title: 'Review some code',
    description: 'Catch bugs and readability issues before a commit.',
    prompt: 'Review this code for bugs, edge cases, and readability:\n\n',
    icon: Code
  }
]

interface EmptyStateProps {
  onPickPrompt: (prompt: string) => void
  onStepAction?: (stepId: OnboardingStepId) => void
}

function browserStorage() {
  return {
    getItem: (key: string) => {
      try {
        return window.localStorage.getItem(key)
      } catch {
        return null
      }
    },
    setItem: (key: string, value: string) => {
      try {
        window.localStorage.setItem(key, value)
      } catch {
        // Ignore storage failures.
      }
    },
    removeItem: (key: string) => {
      try {
        window.localStorage.removeItem(key)
      } catch {
        // Ignore storage failures.
      }
    }
  }
}

/** Shown when there is no active conversation. */
export function EmptyState({ onPickPrompt, onStepAction }: EmptyStateProps) {
  const [progress, setProgress] = useState(() => readProgress(browserStorage()))
  const [dismissed, setDismissed] = useState(() => readProgress(browserStorage()).dismissed)

  useEffect(() => {
    const next = readProgress(browserStorage())
    setProgress(next)
    setDismissed(next.dismissed)
  }, [])

  const toggleStep = (stepId: OnboardingStepId, checked: boolean): void => {
    const storage = browserStorage()
    const next = checked
      ? markStepComplete(storage, stepId)
      : markStepIncomplete(storage, stepId)
    setProgress(next)
  }

  const handleDismiss = (): void => {
    const storage = browserStorage()
    const next = dismissOnboarding(storage)
    setProgress(next)
    setDismissed(true)
  }

  const showChecklist = isOnboardingVisible(progress) && !dismissed

  return (
    <section className="empty-state" aria-labelledby="empty-state-title">
      {showChecklist && (
        <div className="onboarding-checklist" aria-label="Getting started checklist">
          <div className="onboarding-checklist__head">
            <h2 className="onboarding-checklist__title">Getting started</h2>
            <button
              type="button"
              className="icon-button icon-button--small"
              aria-label="Dismiss getting started checklist"
              onClick={handleDismiss}
            >
              <X size={14} aria-hidden="true" />
            </button>
          </div>
          <p className="onboarding-checklist__progress">
            {progressPercent(progress)}% complete
          </p>
          <div
            className="onboarding-checklist__bar"
            role="progressbar"
            aria-valuenow={progressPercent(progress)}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              className="onboarding-checklist__bar-fill"
              style={{ width: `${progressPercent(progress)}%` }}
            />
          </div>
          <ul className="onboarding-checklist__list">
            {ONBOARDING_STEPS.map((step) => {
              const complete = progress.completed.includes(step.id)
              return (
                <li key={step.id} className="onboarding-checklist__item">
                  <input
                    type="checkbox"
                    checked={complete}
                    aria-label={`Mark "${step.label}" complete`}
                    onChange={(event) => toggleStep(step.id, event.target.checked)}
                  />
                  <button
                    type="button"
                    className={`onboarding-checklist__step-button${complete ? ' onboarding-checklist__step-button--done' : ''}`}
                    onClick={() => onStepAction?.(step.id)}
                  >
                    <span className={complete ? 'onboarding-checklist__label--done' : ''}>
                      {step.label}
                    </span>
                  </button>
                  {complete && <Check size={14} aria-hidden="true" />}
                </li>
              )
            })}
          </ul>
        </div>
      )}

      <div className="empty-state__intro">
        <CometOrbit />
        <h1 id="empty-state-title" className="empty-state__title">
          Where local models
          <br />
          meet real work.
        </h1>
        <p className="empty-state__copy">
          Chat with a model running on your machine. Switch models whenever you like. The
          conversation stays with you.
        </p>
      </div>

      <div className="empty-state__starters">
        <p className="empty-state__starters-label">Start with a prompt</p>
        <div className="starter-grid">
          {STARTERS.map((starter) => {
            const Icon = starter.icon
            return (
              <button
                key={starter.title}
                type="button"
                className="starter"
                onClick={() => onPickPrompt(starter.prompt)}
              >
                <span className="starter__icon" aria-hidden="true">
                  <Icon size={18} />
                </span>
                <span className="starter__title">{starter.title}</span>
                <span className="starter__description">{starter.description}</span>
              </button>
            )
          })}
        </div>
      </div>
    </section>
  )
}