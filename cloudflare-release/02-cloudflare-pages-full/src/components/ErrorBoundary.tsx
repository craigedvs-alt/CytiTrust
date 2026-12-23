import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'An unexpected application error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Application ErrorBoundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#F4F6F8] px-5">
          <div className="max-w-lg w-full bg-white border border-[#E2E7ED] rounded-lg p-7 space-y-4">
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#DC2626]">
              Service Notice
            </p>
            <h1 className="text-xl font-semibold text-[#102B50]">
              Something interrupted your session
            </h1>
            <p className="text-sm text-[#667085] leading-relaxed">
              Please reload the page to restore your connection. If this persists, verify your signed-in account permissions.
            </p>
            <div className="p-3 bg-[#F4F6F8] border border-[#E2E7ED] rounded-md text-xs font-mono text-[#202A35] break-words">
              {this.state.message}
            </div>
            <div className="pt-2">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="px-4 py-2.5 text-sm font-semibold text-white bg-[#102B50] rounded-md hover:bg-[#2457A7] transition-colors"
              >
                Reload Application
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
