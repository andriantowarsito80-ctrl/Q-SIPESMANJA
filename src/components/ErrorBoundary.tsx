import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      errorMessage: error.message || 'Terjadi kesalahan tidak terduga.',
    };
  }

  override componentDidCatch(error: Error) {
    console.error('UI ErrorBoundary caught:', error);
  }

  private formatFriendlyMessage(raw: string): string {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.error === 'string') {
        if (parsed.error.includes('permission') || parsed.error.includes('PERMISSION_DENIED')) {
          return `Akses Firestore ditolak (${parsed.operationType} pada ${parsed.path}). Pastikan akun Anda terdaftar sebagai admin terverifikasi.`;
        }
        if (parsed.error.includes('Quota exceeded')) {
          return 'Kuota harian gratis Firestore tercapai. Kuota akan direset esok hari (tengah malam Pacific).';
        }
        return parsed.error;
      }
    } catch {
      // Not JSON
    }
    return raw;
  }

  override render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white border border-slate-200 rounded-lg p-8 space-y-4">
            <div className="flex items-center gap-3 text-red-700">
              <AlertTriangle className="w-6 h-6 shrink-0" />
              <h1 className="text-lg font-bold text-slate-900">
                Terjadi Kendala Sistem
              </h1>
            </div>
            <p className="text-sm text-slate-600 leading-relaxed">
              {this.formatFriendlyMessage(this.state.errorMessage)}
            </p>
            <div className="pt-2 flex items-center gap-3">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-navy-900 hover:bg-navy-800 rounded-md transition-colors cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                Muat Ulang Halaman
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
