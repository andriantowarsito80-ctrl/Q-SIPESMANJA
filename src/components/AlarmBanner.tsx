import { BellRing, VolumeX, Clock } from 'lucide-react';
import type { ActiveAlarmAlert } from '../hooks/useAttendanceAlarm';

interface AlarmBannerProps {
  alarm: ActiveAlarmAlert | null;
  onDismiss: () => void;
}

export function AlarmBanner({ alarm, onDismiss }: AlarmBannerProps) {
  if (!alarm) return null;

  const isEnded = alarm.kind === 'ended';

  return (
    <div
      role="alert"
      aria-live="assertive"
      className={`no-print sticky top-18 z-25 border-b px-4 sm:px-6 lg:px-8 py-3 ${
        isEnded
          ? 'bg-rose-600 text-white border-rose-700'
          : 'bg-[#facc15] text-[#181a20] border-amber-400'
      }`}
    >
      <div className="max-w-[1440px] mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <div
            className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
              isEnded ? 'bg-white/20 text-white' : 'bg-[#181a20] text-[#facc15]'
            }`}
          >
            {isEnded ? (
              <BellRing className="w-4 h-4" />
            ) : (
              <Clock className="w-4 h-4" />
            )}
          </div>
          <div className="min-w-0">
            <p className="text-sm font-bold leading-snug">{alarm.title}</p>
            <p
              className={`text-xs leading-relaxed ${
                isEnded ? 'text-white/90' : 'text-[#181a20]/85'
              }`}
            >
              {alarm.message} · <span className="font-mono">{alarm.triggeredAtWib} WIB</span>
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onDismiss}
          className={`inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold shrink-0 whitespace-nowrap cursor-pointer transition-colors ${
            isEnded
              ? 'bg-white text-rose-700 hover:bg-rose-50'
              : 'bg-[#181a20] text-white hover:bg-[#272a34]'
          }`}
        >
          <VolumeX className="w-3.5 h-3.5" />
          Matikan Alarm
        </button>
      </div>
    </div>
  );
}
