import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  announceAlarmEnded,
  announceAlarmWarning,
  stopAllAudio,
  type SoundAlarmSettings,
} from '../utils/audioNotifier';
import {
  getWibSnapshot,
  subtractMinutesFromHHMM,
  timeToSeconds,
} from '../utils/timeWib';

export interface ActiveAlarmAlert {
  kind: 'warning' | 'ended';
  title: string;
  message: string;
  deadlineTime: string;
  triggeredAtWib: string;
}

interface UseAttendanceAlarmOptions {
  enabled: boolean; // only active when admin is signed in
  isHoliday: boolean;
  entryTime: string;
  soundSettings: SoundAlarmSettings;
}

const FIRED_STORAGE_KEY = 'sman1mjl_fired_alarms_v1';

function readFiredKeys(): Set<string> {
  try {
    const raw = sessionStorage.getItem(FIRED_STORAGE_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? new Set(arr.map(String)) : new Set();
  } catch {
    return new Set();
  }
}

function saveFiredKey(key: string): void {
  try {
    const cur = readFiredKeys();
    cur.add(key);
    sessionStorage.setItem(FIRED_STORAGE_KEY, JSON.stringify(Array.from(cur).slice(-20)));
  } catch {
    // Ignore storage errors
  }
}

export function useAttendanceAlarm({
  enabled,
  isHoliday,
  entryTime,
  soundSettings,
}: UseAttendanceAlarmOptions) {
  const [activeAlarm, setActiveAlarm] = useState<ActiveAlarmAlert | null>(null);
  const soundRef = useRef(soundSettings);
  soundRef.current = soundSettings;

  const deadlineTime = useMemo(() => {
    if (
      !soundSettings.useEntryTimeAsDeadline &&
      /^([01]\d|2[0-3]):[0-5]\d$/.test(soundSettings.customDeadlineTime)
    ) {
      return soundSettings.customDeadlineTime;
    }
    return entryTime;
  }, [
    soundSettings.useEntryTimeAsDeadline,
    soundSettings.customDeadlineTime,
    entryTime,
  ]);

  const warningTime = useMemo(
    () => subtractMinutesFromHHMM(deadlineTime, soundSettings.warningMinutesBefore),
    [deadlineTime, soundSettings.warningMinutesBefore]
  );

  const dismissAlarm = useCallback(() => {
    stopAllAudio();
    setActiveAlarm(null);
  }, []);

  useEffect(() => {
    if (!enabled || isHoliday || !soundSettings.alarmEnabled) return;

    const checkSchedule = () => {
      const wib = getWibSnapshot(new Date());
      const nowSec = timeToSeconds(wib.timeWib);
      const warnSec = timeToSeconds(`${warningTime}:00`);
      const endSec = timeToSeconds(`${deadlineTime}:00`);
      const fired = readFiredKeys();

      // Trigger pre-deadline warning within a 45-second window of exact warning time
      const warnKey = `warn__${wib.dateWib}__${warningTime}__${deadlineTime}`;
      if (
        warnSec < endSec &&
        nowSec >= warnSec &&
        nowSec <= warnSec + 45 &&
        !fired.has(warnKey)
      ) {
        saveFiredKey(warnKey);
        const minsLeft = Math.max(1, Math.ceil((endSec - nowSec) / 60));
        setActiveAlarm({
          kind: 'warning',
          title: `Peringatan: ${minsLeft} Menit Menuju Batas Absensi`,
          message: `Batas waktu absensi tepat waktu berakhir pukul ${deadlineTime} WIB. Harap ingatkan siswa yang belum melakukan scan QR.`,
          deadlineTime,
          triggeredAtWib: wib.timeWib,
        });
        announceAlarmWarning(minsLeft, deadlineTime, soundRef.current);
      }

      // Trigger end-of-attendance alarm within a 45-second window of exact deadline time
      const endKey = `end__${wib.dateWib}__${deadlineTime}`;
      if (nowSec >= endSec && nowSec <= endSec + 45 && !fired.has(endKey)) {
        saveFiredKey(endKey);
        setActiveAlarm({
          kind: 'ended',
          title: `Waktu Absensi Berakhir (${deadlineTime} WIB)`,
          message: `Batas waktu absensi tepat waktu telah selesai. Pemindaian kartu QR setelah pukul ${deadlineTime} WIB otomatis dicatat sebagai Datang Terlambat (DT).`,
          deadlineTime,
          triggeredAtWib: wib.timeWib,
        });
        announceAlarmEnded(deadlineTime, soundRef.current);
      }
    };

    checkSchedule();
    const id = window.setInterval(checkSchedule, 1000);
    return () => window.clearInterval(id);
  }, [enabled, isHoliday, soundSettings.alarmEnabled, warningTime, deadlineTime]);

  return {
    activeAlarm,
    dismissAlarm,
    deadlineTime,
    warningTime,
    triggerPreviewAlarm: useCallback(
      (kind: 'warning' | 'ended') => {
        const wib = getWibSnapshot(new Date());
        if (kind === 'warning') {
          setActiveAlarm({
            kind: 'warning',
            title: `Simulasi Peringatan: ${soundRef.current.warningMinutesBefore} Menit Menuju Batas Absensi`,
            message: `Batas waktu absensi tepat waktu berakhir pukul ${deadlineTime} WIB. Harap ingatkan siswa yang belum melakukan scan QR.`,
            deadlineTime,
            triggeredAtWib: wib.timeWib,
          });
          announceAlarmWarning(
            soundRef.current.warningMinutesBefore,
            deadlineTime,
            soundRef.current
          );
        } else {
          setActiveAlarm({
            kind: 'ended',
            title: `Simulasi: Waktu Absensi Berakhir (${deadlineTime} WIB)`,
            message: `Batas waktu absensi tepat waktu telah selesai. Pemindaian kartu QR setelah pukul ${deadlineTime} WIB dicatat sebagai Datang Terlambat (DT).`,
            deadlineTime,
            triggeredAtWib: wib.timeWib,
          });
          announceAlarmEnded(deadlineTime, soundRef.current);
        }
      },
      [deadlineTime]
    ),
  };
}
