import './design-system.css'

export interface SpinnerProps {
  size?: number
}

export function Spinner({ size = 16 }: SpinnerProps) {
  return <span className="ds-spinner" style={{ width: size, height: size }} aria-hidden="true" />
}
