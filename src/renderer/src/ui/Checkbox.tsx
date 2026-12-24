import { type InputHTMLAttributes } from 'react'
import './design-system.css'

export interface CheckboxProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string
}

export function Checkbox({ label, className, id, ...rest }: CheckboxProps) {
  const inputId = id ?? `checkbox-${label.replace(/\s+/g, '-').toLowerCase()}`
  return (
    <label className={['ds-checkbox', className ?? ''].filter(Boolean).join(' ')} htmlFor={inputId}>
      <input id={inputId} type="checkbox" {...rest} />
      <span>{label}</span>
    </label>
  )
}

export interface SwitchProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string
}

export function Switch({ label, className, id, ...rest }: SwitchProps) {
  const inputId = id ?? (label ? `switch-${label.replace(/\s+/g, '-').toLowerCase()}` : 'switch')
  return (
    <label className={['ds-checkbox', className ?? ''].filter(Boolean).join(' ')} htmlFor={inputId}>
      <span className="ds-switch">
        <input id={inputId} type="checkbox" role="switch" {...rest} />
        <span className="ds-switch__track" aria-hidden="true" />
        <span className="ds-switch__thumb" aria-hidden="true" />
      </span>
      {label && <span>{label}</span>}
    </label>
  )
}
