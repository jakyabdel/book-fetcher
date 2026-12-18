import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'An unexpected interface error occurred.',
    };
  }

  componentDidCatch(error: Error): void {
    console.error('Uncaught app error:', error);
  }

  render() {
    if (this.state.hasError) {
      let displayText = this.state.message;
      try {
        const parsed = JSON.parse(this.state.message) as { error?: string };
        if (parsed?.error) displayText = parsed.error;
      } catch {
        // Keep raw message when not JSON
      }

      return (
        <div className="min-h-screen bg-[#FAFBFC] flex items-center justify-center px-6 py-16">
          <div className="max-w-lg w-full bg-white border border-[#E2E8F0] p-8">
            <h1 className="font-serif text-2xl font-medium text-[#0F172A]">
              Something interrupted the workspace
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-[#475569]">
              {displayText}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-6 px-5 py-2.5 text-sm font-medium bg-[#1E3A8A] text-white hover:bg-[#172554] transition-colors cursor-pointer"
            >
              Reload application
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
