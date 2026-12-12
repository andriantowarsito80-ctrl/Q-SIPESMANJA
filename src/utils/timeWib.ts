import type { Holiday } from '../types';

export const WIB_TIMEZONE = 'Asia/Jakarta';

export const INDONESIAN_MONTHS = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

export const INDONESIAN_DAYS_FULL = [
  'Minggu',
  'Senin',
  'Selasa',
  'Rabu',
  'Kamis',
  'Jumat',
  'Sabtu',
];

export const INDONESIAN_DAYS_SHORT = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

function getParts(date: Date, timeZone?: string) {
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  const parts = formatter.formatToParts(date);
  const map: Record<string, string> = {};
  for (const p of parts) {
    map[p.type] = p.value;
  }
  // Guard against rare '24' midnight hour formatting
  const hour = map.hour === '24' ? '00' : map.hour;
  return {
    year: map.year,
    month: map.month,
    day: map.day,
    hour,
    minute: map.minute,
    second: map.second,
  };
}

export function getWibSnapshot(now: Date = new Date()) {
  const p = getParts(now, WIB_TIMEZONE);
  const dateWib = `${p.year}-${p.month}-${p.day}`;
  const monthKey = `${p.year}-${p.month}`;
  const timeWib = `${p.hour}:${p.minute}:${p.second}`;

  const dateFull = new Intl.DateTimeFormat('id-ID', {
    timeZone: WIB_TIMEZONE,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(now);

  return {
    year: Number(p.year),
    month: Number(p.month), // 1..12
    day: Number(p.day),
    dateWib,
    monthKey,
    timeWib,
    dateFull,
  };
}

export function getDeviceSnapshot(now: Date = new Date()) {
  const p = getParts(now);
  const timeDevice = `${p.hour}:${p.minute}:${p.second}`;
  const tzName = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Lokal';
  const dateDevice = new Intl.DateTimeFormat('id-ID', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(now);

  return {
    timeDevice,
    tzName,
    dateDevice,
  };
}

export function timeToSeconds(hhmmOrHhmmss: string): number {
  const segments = hhmmOrHhmmss.split(':').map((n) => Number(n) || 0);
  const h = segments[0] ?? 0;
  const m = segments[1] ?? 0;
  const s = segments[2] ?? 0;
  return h * 3600 + m * 60 + s;
}

/**
 * Dynamically calculates attendance punctuality against the active school entryTime.
 * Changing entryTime in Pengaturan or Dashboard immediately updates every status & minute total.
 */
export function computeScanStatus(timeWib: string, entryTime: string): {
  code: 'H' | 'DT';
  label: 'Tepat Waktu' | 'Terlambat';
  isLate: boolean;
  lateMinutes: number;
} {
  const scanSec = timeToSeconds(timeWib);
  // Grace up to the end of the exact entry minute (e.g. 07:00:59 is still on time, 07:01:00 is 1 minute late)
  const entryParts = entryTime.split(':').map((n) => Number(n) || 0);
  const entryCutoffSec = (entryParts[0] ?? 7) * 3600 + (entryParts[1] ?? 0) * 60 + 59;

  if (scanSec <= entryCutoffSec) {
    return {
      code: 'H',
      label: 'Tepat Waktu',
      isLate: false,
      lateMinutes: 0,
    };
  }

  const entryExactSec = (entryParts[0] ?? 7) * 3600 + (entryParts[1] ?? 0) * 60;
  const lateMinutes = Math.max(1, Math.floor((scanSec - entryExactSec) / 60));

  return {
    code: 'DT',
    label: 'Terlambat',
    isLate: true,
    lateMinutes,
  };
}

export interface CalendarDayInfo {
  day: number;
  dateStr: string; // YYYY-MM-DD
  dayOfWeek: number; // 0 = Minggu ... 6 = Sabtu
  dayShort: string;
  dayFull: string;
  isWeekend: boolean;
  holidayTitle: string | null;
  isOffDay: boolean;
  isToday: boolean;
  isFuture: boolean;
}

export function findHolidayTitle(dateStr: string, holidays: Holiday[]): string | null {
  for (const h of holidays) {
    if (dateStr >= h.startDate && dateStr <= h.endDate) {
      return h.title;
    }
  }
  return null;
}

export function getMonthCalendarDays(
  year: number,
  month: number, // 1..12
  holidays: Holiday[],
  todayDateWib: string
): CalendarDayInfo[] {
  const totalDays = new Date(year, month, 0).getDate();
  const result: CalendarDayInfo[] = [];
  const mm = String(month).padStart(2, '0');

  for (let d = 1; d <= totalDays; d++) {
    const dd = String(d).padStart(2, '0');
    const dateStr = `${year}-${mm}-${dd}`;
    // Use noon UTC to avoid DST shifts when reading day of week
    const dow = new Date(Date.UTC(year, month - 1, d, 12, 0, 0)).getUTCDay();
    const isWeekend = dow === 0 || dow === 6; // 5 hari kerja: Senin-Jumat
    const holidayTitle = findHolidayTitle(dateStr, holidays);

    result.push({
      day: d,
      dateStr,
      dayOfWeek: dow,
      dayShort: INDONESIAN_DAYS_SHORT[dow],
      dayFull: INDONESIAN_DAYS_FULL[dow],
      isWeekend,
      holidayTitle,
      isOffDay: isWeekend || Boolean(holidayTitle),
      isToday: dateStr === todayDateWib,
      isFuture: dateStr > todayDateWib,
    });
  }

  return result;
}

export function formatIndonesianDate(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return dateStr;
  return `${d} ${INDONESIAN_MONTHS[m - 1] ?? m} ${y}`;
}

export function formatMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m) return monthKey;
  return `${INDONESIAN_MONTHS[m - 1] ?? m} ${y}`;
}

export function formatMinutesReadable(totalMinutes: number): string {
  if (totalMinutes <= 0) return '0 menit';
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (hours === 0) return `${mins} menit`;
  if (mins === 0) return `${hours} jam`;
  return `${hours} jam ${mins} menit`;
}

export interface HolidayLockInfo {
  isLocked: boolean;
  isWeekend: boolean;
  holidayTitle: string | null;
  reason: string | null;
}

export function getHolidayLockStatus(
  dateStr: string,
  holidays: Holiday[],
  lockEnabled = true
): HolidayLockInfo {
  const holidayTitle = findHolidayTitle(dateStr, holidays);
  const [y, m, d] = dateStr.split('-').map(Number);
  const dow =
    y && m && d
      ? new Date(Date.UTC(y, m - 1, d, 12, 0, 0)).getUTCDay()
      : -1;
  const isWeekend = dow === 0 || dow === 6;

  let reason: string | null = null;
  if (holidayTitle) {
    reason = holidayTitle;
  } else if (dow === 6) {
    reason = 'Akhir Pekan (Sabtu)';
  } else if (dow === 0) {
    reason = 'Akhir Pekan (Minggu)';
  }

  return {
    isLocked: Boolean(lockEnabled && reason),
    isWeekend,
    holidayTitle,
    reason,
  };
}

export function subtractMinutesFromHHMM(hhmm: string, minusMinutes: number): string {
  const [h, m] = hhmm.split(':').map((n) => Number(n) || 0);
  const total = Math.max(0, h * 60 + m - Math.max(0, minusMinutes));
  const outH = Math.floor(total / 60) % 24;
  const outM = total % 60;
  return `${String(outH).padStart(2, '0')}:${String(outM).padStart(2, '0')}`;
}

