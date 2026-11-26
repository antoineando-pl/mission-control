import { Component, type ReactNode } from 'react'
import { Banner } from './Banner.tsx'

/**
 * Catches a render error in one panel (an unexpected GitHub payload, say) so it shows a message
 * instead of unmounting the whole app. Give it a `key` that changes with what it shows to reset it.
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="panel-error">
        <Banner>This view crashed: {this.state.error.message}</Banner>
        <button type="button" onClick={() => this.setState({ error: null })}>
          retry
        </button>
      </div>
    )
  }
}
