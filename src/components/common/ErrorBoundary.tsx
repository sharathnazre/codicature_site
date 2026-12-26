import React from 'react';
import { AlertTriangle, Home, RefreshCw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  /** Changing this key clears any caught error state (e.g., on route or module change). */
  resetKey?: string | number;
  title?: string;
  description?: string;
  onGoHome?: () => void;
  homeLabel?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    const raw = error?.message ? String(error.message) : 'Unexpected rendering error.';
    return {
      hasError: true,
      errorMessage: raw.slice(0, 280),
    };
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps): void {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, errorMessage: '' });
    }
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    // Log sanitized diagnostics to console for browser DevTools inspection without breaking the UI
    console.error('codiCature ErrorBoundary caught:', error?.message, info?.componentStack);
  }

  private handleRetry = (): void => {
    this.setState({ hasError: false, errorMessage: '' });
  };

  private handleReload = (): void => {
    window.location.reload();
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const title = this.props.title || 'Something went wrong loading this page';
    const description =
      this.props.description ||
      'An unexpected display error occurred while rendering this section. Your data has not been modified.';

    return (
      <div className="min-h-[340px] flex items-center justify-center p-6">
        <div className="w-full max-w-lg rounded-3xl bg-white border border-[#1D1D1F]/10 shadow-sm p-8 text-center space-y-5">
          <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FEF2F2] text-[#DC2626]">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <div className="space-y-2">
            <h2 className="text-xl font-bold tracking-tight text-[#1D1D1F]">{title}</h2>
            <p className="text-sm text-[#6E6E73] leading-relaxed">{description}</p>
            {this.state.errorMessage && (
              <div className="mt-3 rounded-xl bg-[#F5F5F7] border border-[#1D1D1F]/8 px-3.5 py-2.5 text-left font-mono text-[11px] text-[#515154] break-words">
                {this.state.errorMessage}
              </div>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={this.handleRetry}
              className="inline-flex items-center gap-2 rounded-full bg-[#123B5D] px-5 py-2.5 text-xs font-semibold text-white hover:opacity-90 transition cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Retry Section
            </button>
            <button
              type="button"
              onClick={this.handleReload}
              className="inline-flex items-center gap-2 rounded-full bg-white border border-[#1D1D1F]/15 px-5 py-2.5 text-xs font-semibold text-[#1D1D1F] hover:bg-[#F5F5F7] transition cursor-pointer"
            >
              Reload Page
            </button>
            {this.props.onGoHome && (
              <button
                type="button"
                onClick={this.props.onGoHome}
                className="inline-flex items-center gap-2 rounded-full bg-white border border-[#1D1D1F]/15 px-5 py-2.5 text-xs font-semibold text-[#123B5D] hover:bg-[#F5F5F7] transition cursor-pointer"
              >
                <Home className="w-3.5 h-3.5" />
                {this.props.homeLabel || 'Go Home'}
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }
}
