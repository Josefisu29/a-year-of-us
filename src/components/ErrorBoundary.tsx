import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

type Props = { children: ReactNode };
type State = { hasError: boolean; message: string; isPermissionError: boolean };

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '', isPermissionError: false };

  static getDerivedStateFromError(error: Error): State {
    let message = error.message || 'An unexpected error occurred.';
    let isPermissionError = false;
    const isChunkError = /loading chunk|failed to fetch dynamically imported module|importing a module script failed/i.test(message);
    if (isChunkError) {
      message = 'A newer version of A Year of Us is available. Reload the workspace to finish updating safely.';
    } else {
      try {
        const parsed = JSON.parse(error.message) as { error?: string; operationType?: string; path?: string };
        if (parsed && typeof parsed.error === 'string') {
          isPermissionError = /permission|insufficient|unauthenticated/i.test(parsed.error);
          message = isPermissionError
            ? 'Your cloud session does not have permission for this action. Sign in again or continue working locally.'
            : parsed.error;
        }
      } catch {
        // Plain error message
      }
    }
    return { hasError: true, message, isPermissionError };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('A Year of Us ErrorBoundary caught:', error, info);
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div className="error-boundary-shell" role="alert">
        <div className="error-boundary-card">
          <span className="error-boundary-icon"><AlertTriangle size={24} /></span>
          <span className="eyebrow-small">{this.state.isPermissionError ? 'CLOUD PERMISSION NOTICE' : 'SOMETHING INTERRUPTED THIS VIEW'}</span>
          <h2>Your local memories are safe</h2>
          <p>{this.state.message}</p>
          <div className="button-row">
            <button
              className="btn btn-dark"
              onClick={() => this.setState({ hasError: false, message: '', isPermissionError: false })}
            >
              <RotateCcw size={15} /> Try again
            </button>
            <button className="btn btn-outline" onClick={() => window.location.reload()}>
              Reload workspace
            </button>
          </div>
        </div>
      </div>
    );
  }
}
