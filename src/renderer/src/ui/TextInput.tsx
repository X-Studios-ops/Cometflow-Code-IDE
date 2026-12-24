import { type InputHTMLAttributes, type TextareaHTMLAttributes } from 'react'
import './design-system.css'

export interface TextInputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string
}

export function TextInput({ label, className, id, ...rest }: TextInputProps) {
  const inputId = id ?? (label ? `input-${label.replace(/\s+/g, '-').toLowerCase()}` : undefined)
  const input = (
    <input id={inputId} className={['ds-input', className ?? ''].filter(Boolean).join(' ')} {...rest} />
  )
  if (!label) return input
  return (
    <div className="ds-field">
      <label className="ds-field__label" htmlFor={inputId}>{label}</label>
      {input}
    </div>
  )
}

export interface TextAreaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string
  mono?: boolean
}

export function TextArea({ label, mono = false, className, id, ...rest }: TextAreaProps) {
  const inputId = id ?? (label ? `textarea-${label.replace(/\s+/g, '-').toLowerCase()}` : undefined)
  const textarea = (
    <textarea
      id={inputId}
      className={['ds-textarea', mono ? 'ds-textarea--mono' : '', className ?? ''].filter(Boolean).join(' ')}
      {...rest}
    />
  )
  if (!label) return textarea
  return (
    <div className="ds-field">
      <label className="ds-field__label" htmlFor={inputId}>{label}</label>
      {textarea}
    </div>
  )
}
