import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface PageErrorBoundaryProps {
  children: React.ReactNode;
  resetKey?: string;
}

interface PageErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class PageErrorBoundary extends React.Component<
  PageErrorBoundaryProps,
  PageErrorBoundaryState
> {
  constructor(props: PageErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: unknown): PageErrorBoundaryState {
    return {
      hasError: true,
      message: error instanceof Error ? error.message : 'An unexpected rendering error occurred.',
    };
  }

  componentDidUpdate(prevProps: PageErrorBoundaryProps) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, message: '' });
    }
  }

  componentDidCatch(error: unknown) {
    // Keep console quiet except real error diagnostics
    console.error('[AcademicHub PageErrorBoundary]', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="glass-panel mx-auto max-w-lg rounded-3xl p-6 text-center sm:p-8">
          <AlertTriangle className="mx-auto h-9 w-9 text-amber-500" />
          <h2 className="mt-3 text-lg font-bold text-[var(--text-primary)]">
            This view could not load
          </h2>
          <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
            {this.state.message || 'Check your connection or retry loading this workspace.'}
          </p>
          <button
            type="button"
            onClick={() => this.setState({ hasError: false, message: '' })}
            className="primary-gradient-btn mt-5 inline-flex min-h-[42px] items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Retry View</span>
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
