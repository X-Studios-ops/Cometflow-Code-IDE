import { useEffect, useRef } from 'react'
import { Cpu, FolderOpen, GitBranch, MessageSquare, X } from 'lucide-react'
import './app.css'

interface OnboardingDialogProps {
  open: boolean
  onClose: () => void
}

const STEPS = [
  {
    icon: FolderOpen,
    title: 'Open a folder',
    body: 'Click the folder icon in the activity bar, then choose a project folder. The file tree and editor open on the right.'
  },
  {
    icon: MessageSquare,
    title: 'Chat with a local model',
    body: 'Pick an installed Ollama model at the top of the chat. Type a question and press Enter. Nothing leaves your computer.'
  },
  {
    icon: GitBranch,
    title: 'Source control',
    body: 'The Source panel shows changes, branches, history, and GitHub sign-in. It needs Git for Windows on PATH.'
  },
  {
    icon: Cpu,
    title: 'Models',
    body: 'The Models panel detects Ollama, lists installed models, and pulls free coding models with one click.'
  }
]

/** Short, skippable welcome shown on a fresh install. */
export function OnboardingDialog({ open, onClose }: OnboardingDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])

  if (!open) return null

  return (
    <dialog
      ref={dialogRef}
      className="onboarding-modal"
      aria-labelledby="onboarding-title"
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
    >
      <div className="onboarding-panel">
        <header className="onboarding-header">
          <div>
            <h2 id="onboarding-title" className="onboarding-title">
              Welcome to Cometflow IDE
            </h2>
            <p className="onboarding-copy">
              A local-first editor with chat, source control, packages, and models. Nothing is sent anywhere unless you choose to.
            </p>
          </div>
          <button type="button" className="icon-button" aria-label="Close welcome" onClick={onClose}>
            <X size={18} aria-hidden="true" />
          </button>
        </header>

        <div className="onboarding-grid">
          {STEPS.map((step) => {
            const Icon = step.icon
            return (
              <article key={step.title} className="onboarding-card">
                <Icon size={18} aria-hidden="true" />
                <h3>{step.title}</h3>
                <p>{step.body}</p>
              </article>
            )
          })}
        </div>

        <p className="onboarding-note">
          To start the local AI, install Ollama from https://ollama.com/download, then open the Models panel and pull a model.
        </p>

        <div className="onboarding-actions">
          <button type="button" className="btn btn--ghost btn--small" onClick={onClose}>
            Skip
          </button>
          <button type="button" className="btn btn--primary" onClick={onClose}>
            Get started
          </button>
        </div>
      </div>
    </dialog>
  )
}
