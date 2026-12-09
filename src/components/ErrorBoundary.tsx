import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'An unexpected error occurred.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex h-screen w-screen items-center justify-center bg-[#050608] p-6 text-slate-200">
          <div className="w-full max-w-md rounded-xl border border-rose-500/30 bg-[#11151C] p-6 shadow-2xl">
            <h2 className="text-base font-semibold text-white">mygram encountered an error</h2>
            <p className="mt-2 break-words font-mono text-xs text-rose-300">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-4 rounded-lg bg-[#2AABEE] px-4 py-2 text-xs font-semibold text-[#061018] hover:bg-[#3CB7F5]"
            >
              Reload mygram
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
