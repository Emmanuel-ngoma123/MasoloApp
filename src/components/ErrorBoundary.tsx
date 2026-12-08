import React, { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || 'Une erreur inattendue est survenue.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('MasoloApp ErrorBoundary caught:', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#F3F5F6] p-6 text-[#172B3A]">
          <div className="max-w-md w-full rounded-2xl border border-[#DCE3E8] bg-white p-6 shadow-sm">
            <h1 className="text-lg font-bold text-[#172B3A]">
              Interruption temporaire de MasoloApp
            </h1>
            <p className="mt-2 text-sm text-[#54656F]">
              Une erreur applicative s&apos;est produite. Rechargez la page pour reprendre votre
              session en toute sécurité.
            </p>
            {this.state.errorMessage && (
              <p className="mt-3 rounded-lg bg-[#F5F7F8] px-3 py-2 text-xs text-[#667781] break-words">
                {this.state.errorMessage}
              </p>
            )}
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-4 w-full rounded-xl bg-[#087F69] py-2.5 text-sm font-semibold text-white hover:bg-[#066855] transition"
            >
              Recharger MasoloApp
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
