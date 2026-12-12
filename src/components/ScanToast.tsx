import { useEffect } from 'react';
import { CheckCircle2, Clock, AlertCircle, X, ShieldBan } from 'lucide-react';
import type { ScanFeedback } from '../types';

interface ScanToastProps {
  feedback: ScanFeedback | null;
  onDismiss: () => void;
}

export function ScanToast({ feedback, onDismiss }: ScanToastProps) {
  useEffect(() => {
    if (!feedback) return;
    const timer = window.setTimeout(onDismiss, 4800);
    return () => window.clearTimeout(timer);
  }, [feedback, onDismiss]);

  if (!feedback) return null;

  const toneMap = {
    success: {
      border: 'border-emerald-300',
      bg: 'bg-emerald-50',
      text: 'text-emerald-900',
      sub: 'text-emerald-800',
      Icon: CheckCircle2,
    },
    late: {
      border: 'border-amber-300',
      bg: 'bg-amber-50',
      text: 'text-amber-900',
      sub: 'text-amber-800',
      Icon: Clock,
    },
    duplicate: {
      border: 'border-slate-300',
      bg: 'bg-white',
      text: 'text-slate-900',
      sub: 'text-slate-600',
      Icon: ShieldBan,
    },
    error: {
      border: 'border-red-300',
      bg: 'bg-red-50',
      text: 'text-red-900',
      sub: 'text-red-800',
      Icon: AlertCircle,
    },
  };

  const tone = toneMap[feedback.type];
  const Icon = tone.Icon;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`no-print fixed top-4 right-4 z-50 w-[min(92vw,400px)] rounded-lg border ${tone.border} ${tone.bg} p-4 shadow-lg transition-transform duration-150`}
    >
      <div className="flex items-start gap-3">
        <Icon className={`w-5 h-5 shrink-0 mt-0.5 ${tone.text}`} />
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <p className={`text-sm font-bold ${tone.text}`}>{feedback.title}</p>
            <button
              type="button"
              onClick={onDismiss}
              aria-label="Tutup notifikasi"
              className="text-slate-500 hover:text-slate-800 p-0.5 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          {feedback.studentName && (
            <p className="text-sm font-semibold text-slate-900 truncate">
              {feedback.studentName}
            </p>
          )}
          <p className={`text-xs leading-relaxed ${tone.sub}`}>{feedback.message}</p>
          {(feedback.nis || feedback.timeWib) && (
            <p className="text-xs font-mono tabular-nums text-slate-600 pt-0.5">
              {[
                feedback.nis ? `NIS ${feedback.nis}` : null,
                feedback.className ? `Kelas ${feedback.className}` : null,
                feedback.timeWib ? `${feedback.timeWib} WIB` : null,
                feedback.source === 'usb'
                  ? 'Scanner USB'
                  : feedback.source === 'camera'
                  ? 'Kamera'
                  : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
