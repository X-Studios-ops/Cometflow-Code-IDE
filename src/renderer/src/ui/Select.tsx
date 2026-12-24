import { type SelectHTMLAttributes } from 'react'
import './design-system.css'

export interface SelectOption {
  value: string
  label: string
}

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label?: string
  options?: SelectOption[]
}

export function Select({ label, options, className, id, children, ...rest }: SelectProps) {
  const inputId = id ?? (label ? `select-${label.replace(/\s+/g, '-').toLowerCase()}` : undefined)
  const select = (
    <select id={inputId} className={['ds-select', className ?? ''].filter(Boolean).join(' ')} {...rest}>
      {options
        ? options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))
        : children}
    </select>
  )
  if (!label) return select
  return (
    <div className="ds-field">
      <label className="ds-field__label" htmlFor={inputId}>{label}</label>
      {select}
    </div>
  )
}
