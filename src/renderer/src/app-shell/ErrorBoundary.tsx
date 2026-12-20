import { Component, type ErrorInfo, type ReactNode } from 'react'
import { AlertTriangle, Copy, RefreshCw } from 'lucide-react'

interface ErrorBoundaryProps {
  /** Name shown in the fallback, for example "Source control". */
  label: string
  children: ReactNode
}

interface ErrorBoundaryState {
  error: Error | null
}

/** Catches render errors in one panel so the rest of the app keeps running. */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props)
    this.state = { error: null }
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    const detail = `${error.name}: ${error.message}\n${info.componentStack ?? ''}`
    void window.cometflow.app.logError(detail).catch(() => undefined)
  }

  private reset = (): void => {
    this.setState({ error: null })
  }

  private copy = (): void => {
    const error = this.state.error
    if (!error) return
    void window.cometflow.clipboard.writeText(`${error.name}: ${error.message}\n${error.stack ?? ''}`).catch(() => undefined)
  }

  render(): ReactNode {
    const error = this.state.error
    if (!error) return this.props.children

    return (
      <section className="panel-error" role="alert" aria-label={`${this.props.label} could not load`}>
        <div className="panel-error__card">
          <AlertTriangle size={18} aria-hidden="true" />
          <div className="panel-error__text">
            <strong>{this.props.label} could not load.</strong>
            <p>{error.message || 'An unexpected error happened in this panel.'}</p>
          </div>
          <div className="panel-error__actions">
            <button type="button" className="btn btn--small" onClick={this.copy}>
              <Copy size={13} aria-hidden="true" />
              Copy details
            </button>
            <button type="button" className="btn btn--primary btn--small" onClick={this.reset}>
              <RefreshCw size={13} aria-hidden="true" />
              Try again
            </button>
          </div>
        </div>
      </section>
    )
  }
}
