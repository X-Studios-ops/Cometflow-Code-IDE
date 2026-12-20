import { useEffect, useRef, useState, type FormEvent } from 'react'
import './editor.css'

interface ConfirmDialogProps {
  title: string
  message: string
  confirmLabel: string
  danger?: boolean
  onConfirm: () => void
  onCancel: () => void
}

/** A small modal question with Cancel and one confirm button. */
export function ConfirmDialog({
  title,
  message,
  confirmLabel,
  danger = false,
  onConfirm,
  onCancel
}: ConfirmDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (!dialog.open) dialog.showModal()
    return () => {
      if (dialog.open) dialog.close()
    }
  }, [])

  return (
    <dialog
      ref={dialogRef}
      className="editor-dialog"
      aria-labelledby="confirm-dialog-title"
      onCancel={(event) => {
        event.preventDefault()
        onCancel()
      }}
      onClick={(event) => {
        if (event.target === dialogRef.current) onCancel()
      }}
    >
      <div className="editor-dialog__panel">
        <h2 id="confirm-dialog-title" className="editor-dialog__title">
          {title}
        </h2>
        <p className="editor-dialog__copy">{message}</p>
        <div className="editor-dialog__actions">
          <button type="button" className="btn btn--ghost" onClick={onCancel}>
            Cancel
          </button>
          <button
            type="button"
            className={`btn ${danger ? 'btn--danger' : 'btn--primary'}`}
            onClick={onConfirm}
            autoFocus
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </dialog>
  )
}

interface PromptDialogProps {
  title: string
  label: string
  initialValue: string
  confirmLabel: string
  help?: string
  validate: (value: string) => string | null
  onSubmit: (value: string) => void
  onCancel: () => void
}

/** A small modal form that asks for one name, such as a new file name. */
export function PromptDialog({
  title,
  label,
  initialValue,
  confirmLabel,
  help,
  validate,
  onSubmit,
  onCancel
}: PromptDialogProps) {
  const [value, setValue] = useState(initialValue)
  const [error, setError] = useState<string | null>(null)
  const dialogRef = useRef<HTMLDialogElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (!dialog.open) dialog.showModal()
    inputRef.current?.focus()
    inputRef.current?.select()
    return () => {
      if (dialog.open) dialog.close()
    }
  }, [])

  const handleSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault()
    const message = validate(value)
    if (message) {
      setError(message)
      return
    }
    onSubmit(value.trim())
  }

  return (
    <dialog
      ref={dialogRef}
      className="editor-dialog"
      aria-labelledby="prompt-dialog-title"
      onCancel={(event) => {
        event.preventDefault()
        onCancel()
      }}
      onClick={(event) => {
        if (event.target === dialogRef.current) onCancel()
      }}
    >
      <form className="editor-dialog__panel" onSubmit={handleSubmit} noValidate>
        <h2 id="prompt-dialog-title" className="editor-dialog__title">
          {title}
        </h2>
        <label className="editor-dialog__label" htmlFor="prompt-dialog-input">
          {label}
        </label>
        <input
          ref={inputRef}
          id="prompt-dialog-input"
          className={`text-input editor-dialog__input${error ? ' text-input--invalid' : ''}`}
          value={value}
          onChange={(event) => {
            setValue(event.target.value)
            if (error) setError(null)
          }}
          spellCheck={false}
          autoComplete="off"
          aria-invalid={error ? true : undefined}
          aria-describedby="prompt-dialog-help"
        />
        {error ? (
          <p id="prompt-dialog-help" className="editor-dialog__error" role="alert">
            {error}
          </p>
        ) : help ? (
          <p id="prompt-dialog-help" className="editor-dialog__help">
            {help}
          </p>
        ) : null}
        <div className="editor-dialog__actions">
          <button type="button" className="btn btn--ghost" onClick={onCancel}>
            Cancel
          </button>
          <button type="submit" className="btn btn--primary">
            {confirmLabel}
          </button>
        </div>
      </form>
    </dialog>
  )
}
