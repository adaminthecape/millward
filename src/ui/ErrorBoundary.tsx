import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    message: '',
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'An unexpected rendering or runtime error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[Millward] Uncaught UI error:', error, info);
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="fallback-backdrop" role="alert">
        <div className="fallback-card ornate-panel">
          <p className="eyebrow">MILLWARD · RUNTIME ERROR</p>
          <h2>Something went wrong</h2>
          <p className="fallback-body">
            The interface encountered an unexpected error. Your saved characters and Global Stash
            in local browser storage are safe.
          </p>
          {this.state.message && <pre className="fallback-detail">{this.state.message}</pre>}
          <div className="fallback-actions">
            <button
              type="button"
              className="primary-btn"
              onClick={() => window.location.reload()}
            >
              Reload Game
            </button>
          </div>
        </div>
      </div>
    );
  }
}
