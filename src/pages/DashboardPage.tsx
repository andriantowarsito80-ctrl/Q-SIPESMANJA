import { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowUpRight,
  Bell,
  Calendar,
  CalendarOff,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  IdCard,
  Lock,
  QrCode,
  Radio,
  Sparkles,
  UserCheck,
  Users,
} from 'lucide-react';
import type {
  AttendanceRecord,
  Holiday,
  NavPage,
  SchoolSettings,
  SemesterType,
  Student,
} from '../types';
import {
  computeScanStatus,
  findHolidayTitle,
  formatIndonesianDate,
  getDeviceSnapshot,
  getWibSnapshot,
  INDONESIAN_DAYS_SHORT,
  type HolidayLockInfo,
} from '../utils/timeWib';

interface DashboardPageProps {
  adminName?: string;
  settings: SchoolSettings;
  logoUrl: string;
  students: Student[];
  todayAttendance: AttendanceRecord[];
  monthAttendance: AttendanceRecord[];
  holidays: Holiday[];
  todayHolidayLock: HolidayLockInfo;
  alarmSchedule: {
    enabled: boolean;
    warningTime: string;
    deadlineTime: string;
  };
  selectedDate: string;
  onSelectedDateChange: (date: string) => void;
  onUpdateSettings: (next: SchoolSettings) => Promise<void>;
  onNavigate: (page: NavPage) => void;
  onSeedSampleStudents: () => Promise<void>;
  loading: boolean;
  isOperator?: boolean;
}

function shiftDateStr(dateStr: string, offsetDays: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + offsetDays, 12, 0, 0));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function getDateChipMeta(dateStr: string) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d, 12, 0, 0)).getUTCDay();
  return {
    dayNum: d,
    dayShort: INDONESIAN_DAYS_SHORT[dow],
    isWeekend: dow === 0 || dow === 6,
  };
}

function getIndonesianGreeting(timeWib: string): string {
  const hour = Number(timeWib.slice(0, 2));
  if (hour >= 4 && hour <= 10) return 'Selamat Pagi';
  if (hour >= 11 && hour <= 14) return 'Selamat Siang';
  if (hour >= 15 && hour <= 17) return 'Selamat Sore';
  return 'Selamat Malam';
}

export function DashboardPage({
  adminName = 'Admin',
  settings,
  logoUrl,
  students,
  todayAttendance,
  monthAttendance,
  holidays,
  todayHolidayLock,
  alarmSchedule,
  selectedDate,
  onSelectedDateChange,
  onUpdateSettings,
  onNavigate,
  onSeedSampleStudents,
  loading,
  isOperator = false,
}: DashboardPageProps) {
  const [now, setNow] = useState(() => new Date());
  const [entryTimeDraft, setEntryTimeDraft] = useState(settings.entryTime);
  const [savingEntry, setSavingEntry] = useState(false);
  const [savingSemester, setSavingSemester] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);

  useEffect(() => {
    setEntryTimeDraft(settings.entryTime);
  }, [settings.entryTime]);

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const wib = getWibSnapshot(now);
  const device = getDeviceSnapshot(now);
  const greeting = getIndonesianGreeting(wib.timeWib);

  const dateStrip = useMemo(
    () => [-2, -1, 0, 1, 2].map((offset) => shiftDateStr(selectedDate, offset)),
    [selectedDate]
  );

  const dateRecords = useMemo(() => {
    if (selectedDate === wib.dateWib) {
      return todayAttendance;
    }
    return monthAttendance.filter((r) => r.dateWib === selectedDate);
  }, [selectedDate, wib.dateWib, todayAttendance, monthAttendance]);

  const holidayTitle = useMemo(
    () => findHolidayTitle(selectedDate, holidays),
    [selectedDate, holidays]
  );

  const isSelectedWeekend = useMemo(
    () => getDateChipMeta(selectedDate).isWeekend,
    [selectedDate]
  );

  const { onTimeCount, lateCount, absentCount, chartData } = useMemo(() => {
    const recordByStudent = new Map<string, AttendanceRecord>();
    for (const r of dateRecords) {
      recordByStudent.set(r.studentId, r);
    }

    const classBuckets = new Map<
      string,
      { kelas: string; tepatWaktu: number; terlambat: number; belumScan: number; total: number }
    >();

    let h = 0;
    let dt = 0;
    let ta = 0;

    for (const s of students) {
      const bucket = classBuckets.get(s.className) ?? {
        kelas: s.className,
        tepatWaktu: 0,
        terlambat: 0,
        belumScan: 0,
        total: 0,
      };
      bucket.total += 1;

      const rec = recordByStudent.get(s.id);
      if (rec) {
        const calc = computeScanStatus(rec.timeWib, settings.entryTime);
        if (calc.code === 'H') {
          h += 1;
          bucket.tepatWaktu += 1;
        } else {
          dt += 1;
          bucket.terlambat += 1;
        }
      } else {
        ta += 1;
        bucket.belumScan += 1;
      }

      classBuckets.set(s.className, bucket);
    }

    const sorted = Array.from(classBuckets.values()).sort((a, b) =>
      a.kelas.localeCompare(b.kelas, 'id', { numeric: true })
    );

    return {
      onTimeCount: h,
      lateCount: dt,
      absentCount: ta,
      chartData: sorted,
    };
  }, [students, dateRecords, settings.entryTime]);

  const recentScans = useMemo(
    () =>
      [...dateRecords]
        .sort((a, b) => (b.scannedAtMs || 0) - (a.scannedAtMs || 0))
        .slice(0, 5),
    [dateRecords]
  );

  const totalStudents = students.length;
  const onTimePct = totalStudents > 0 ? Math.round((onTimeCount / totalStudents) * 100) : 0;
  const latePct = totalStudents > 0 ? Math.round((lateCount / totalStudents) * 100) : 0;
  const absentPct = totalStudents > 0 ? Math.round((absentCount / totalStudents) * 100) : 0;
  const presentPct =
    totalStudents > 0
      ? Math.round(((onTimeCount + lateCount) / totalStudents) * 100)
      : 0;

  const donutData = useMemo(() => {
    if (totalStudents === 0) {
      return [{ name: 'Belum Ada Data', value: 1, color: '#EAE1D2', pct: 0, count: 0 }];
    }
    const segments = [
      {
        name: 'Tepat Waktu',
        value: onTimeCount,
        color: '#69A99F',
        pct: onTimePct,
        count: onTimeCount,
      },
      {
        name: 'Terlambat',
        value: lateCount,
        color: '#F4BA63',
        pct: latePct,
        count: lateCount,
      },
      {
        name: 'Belum Scan',
        value: absentCount,
        color: '#EF8D6B',
        pct: absentPct,
        count: absentCount,
      },
    ];
    const nonZero = segments.filter((s) => s.value > 0);
    return nonZero.length > 0
      ? nonZero
      : [{ name: 'Belum Ada Scan', value: 1, color: '#EAE1D2', pct: 0, count: 0 }];
  }, [totalStudents, onTimeCount, lateCount, absentCount, onTimePct, latePct, absentPct]);

  const handleSemesterChange = async (nextSemester: SemesterType) => {
    if (nextSemester === settings.semester) return;
    setSavingSemester(true);
    try {
      await onUpdateSettings({ ...settings, semester: nextSemester });
      setSavedNotice(`Semester diubah ke ${nextSemester}`);
      window.setTimeout(() => setSavedNotice(null), 2500);
    } finally {
      setSavingSemester(false);
    }
  };

  const handleSaveEntryTime = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(entryTimeDraft)) return;
    setSavingEntry(true);
    try {
      await onUpdateSettings({ ...settings, entryTime: entryTimeDraft });
      setSavedNotice(`Jam masuk diterapkan: ${entryTimeDraft} WIB`);
      window.setTimeout(() => setSavedNotice(null), 3000);
    } finally {
      setSavingEntry(false);
    }
  };

  const handleSeed = async () => {
    setSeeding(true);
    try {
      await onSeedSampleStudents();
    } finally {
      setSeeding(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Holiday Lock Alert */}
      {todayHolidayLock.isLocked && (
        <div
          role="status"
          className="rounded-3xl border border-[#f5c7ba] bg-[#fde7e0] px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[#7c3222] shadow-xs"
        >
          <div className="flex items-center gap-3">
            <span className="w-8 h-8 rounded-xl bg-[#e8775e] text-white clay-icon-badge flex items-center justify-center shrink-0">
              <CalendarOff className="w-4 h-4" />
            </span>
            <p className="text-xs sm:text-sm leading-snug">
              <strong>Hari Libur ({todayHolidayLock.reason}):</strong> Tidak ada absensi
              siswa hari ini. Scanner kamera &amp; USB dikunci otomatis.
            </p>
          </div>
          {!isOperator && (
            <button
              type="button"
              onClick={() => onNavigate('pengaturan')}
              className="text-xs font-bold text-[#9d3c27] hover:underline whitespace-nowrap shrink-0 text-left sm:text-right cursor-pointer"
            >
              Atur Jadwal Libur
            </button>
          )}
        </div>
      )}

      {/* Row 1: Warm Peach Hero Banner (Greeting + Quick Actions + Digital Clock WIB) */}
      <section className="clay-surface-peach rounded-[26px] p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="flex items-start gap-4 flex-1 min-w-0">
          <div className="hidden sm:flex w-16 h-16 rounded-2xl bg-[#fffdf8] p-1.5 border-2 border-white shadow-sm shrink-0 items-center justify-center overflow-hidden">
            <img
              src={logoUrl}
              alt={`Logo ${settings.schoolName}`}
              referrerPolicy="no-referrer"
              className="w-full h-full object-contain rounded-xl"
            />
          </div>

          <div className="space-y-3 min-w-0 flex-1">
            <div>
              <h2 className="font-display text-2xl sm:text-[26px] font-bold tracking-tight text-[#2b211b] leading-tight">
                {greeting}, {adminName}!
              </h2>
              <p className="text-xs sm:text-sm text-[#6d5345] mt-1 leading-relaxed">
                {settings.schoolName} ·{' '}
                <span className="font-semibold text-[#2b211b]">
                  {onTimeCount + lateCount} dari {totalStudents} siswa
                </span>{' '}
                telah melakukan scan pada {formatIndonesianDate(selectedDate)}.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-0.5">
              <button
                type="button"
                onClick={() => onNavigate('scanner')}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full clay-btn-coral text-xs font-bold transition-transform active:scale-[0.98] cursor-pointer"
              >
                {todayHolidayLock.isLocked ? (
                  <>
                    <Lock className="w-3.5 h-3.5" />
                    Scanner Terkunci
                  </>
                ) : (
                  <>
                    <QrCode className="w-3.5 h-3.5" />
                    Scan QR Sekarang
                  </>
                )}
              </button>

              {isOperator ? (
                <button
                  type="button"
                  onClick={() => onNavigate('live-report')}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-[#fffdf8]/90 hover:bg-[#fffdf8] text-[#2b211b] text-xs font-bold shadow-xs border border-white/80 transition-colors cursor-pointer"
                >
                  <Radio className="w-3.5 h-3.5 text-[#5b8e7d]" />
                  Live Report
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => onNavigate('absen-manual')}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-[#fffdf8]/90 hover:bg-[#fffdf8] text-[#2b211b] text-xs font-bold shadow-xs border border-white/80 transition-colors cursor-pointer"
                  >
                    <UserCheck className="w-3.5 h-3.5 text-[#c87d20]" />
                    Absen Manual
                  </button>

                  <button
                    type="button"
                    onClick={() => onNavigate('kartu-qr')}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-[#fffdf8]/75 hover:bg-[#fffdf8] text-[#5c483c] text-xs font-semibold border border-white/70 transition-colors cursor-pointer"
                  >
                    <IdCard className="w-3.5 h-3.5 text-[#5b8e7d]" />
                    Kartu QR
                  </button>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Right Side inside Hero: Digital WIB Clock + Entry Time Quick Editor */}
        <div className="w-full lg:w-[340px] shrink-0 rounded-[20px] bg-[#fffdf9]/88 border border-white/85 p-4 shadow-sm space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-[11px] font-medium text-[#806e5e]">
                Waktu Indonesia Barat · Asia/Jakarta
              </p>
              <p className="font-mono tabular-nums text-2xl sm:text-[28px] font-bold tracking-tight text-[#2b211b] leading-none mt-1">
                {wib.timeWib}
                <span className="text-xs font-bold text-[#e57c58] ml-1.5">WIB</span>
              </p>
            </div>
            <span className="text-[10px] font-mono tabular-nums px-2 py-1 rounded-full bg-[#f6ebe0] text-[#755e4c]">
              {device.timeDevice.slice(0, 5)} {device.tzName}
            </span>
          </div>

          {isOperator ? (
            <div className="pt-2.5 border-t border-[#efe2d3] flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-[#6e5c4c]">Jam Masuk Acuan</span>
              <span className="font-mono font-bold tabular-nums px-2.5 py-1 rounded-xl bg-[#faf5eb] border border-[#e3d4c2] text-[#2b211b]">
                {settings.entryTime} WIB
              </span>
            </div>
          ) : (
            <form
              onSubmit={handleSaveEntryTime}
              className="pt-2.5 border-t border-[#efe2d3] flex items-end gap-2"
            >
              <div className="flex-1 min-w-0">
                <label
                  htmlFor="clay-entry-time"
                  className="block text-[11px] font-semibold text-[#6e5c4c]"
                >
                  Jam Masuk (WIB)
                </label>
                <input
                  id="clay-entry-time"
                  type="time"
                  value={entryTimeDraft}
                  onChange={(e) => setEntryTimeDraft(e.target.value)}
                  required
                  className="mt-1 w-full rounded-xl border border-[#e3d4c2] bg-[#faf5eb] px-2.5 py-1.5 text-xs font-mono font-bold tabular-nums text-[#2b211b] focus:border-[#64A69E] focus:bg-white focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={savingEntry || entryTimeDraft === settings.entryTime}
                className="inline-flex items-center gap-1 px-3.5 py-2 text-xs font-bold rounded-full clay-btn-teal disabled:opacity-40 disabled:cursor-not-allowed transition-all whitespace-nowrap cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                {savingEntry ? 'Menyimpan…' : 'Terapkan'}
              </button>
            </form>
          )}

          {savedNotice && (
            <p className="text-[11px] font-semibold text-[#3f7a68]">{savedNotice}</p>
          )}
        </div>
      </section>

      {/* Row 2: 4-Column Tactile Pastel Metric Tiles */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Tile 1: Sage — Tepat Waktu (H) */}
        <div className="clay-surface-sage rounded-[22px] p-4 sm:p-5 flex flex-col justify-between gap-3">
          <div className="w-10 h-10 rounded-2xl bg-[#669B7E] text-white clay-icon-badge flex items-center justify-center">
            <Check className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-semibold text-[#4e5e4b]">Tepat Waktu (H)</p>
            <p className="font-display text-3xl font-bold font-mono tabular-nums text-[#2b211b] mt-0.5">
              {loading ? '—' : onTimeCount}
            </p>
            <p className="text-[11px] font-semibold text-[#467259] tabular-nums mt-1">
              {onTimePct}% · &le; {settings.entryTime} WIB
            </p>
          </div>
        </div>

        {/* Tile 2: Peach — Terlambat (DT) */}
        <div className="clay-surface-peach rounded-[22px] p-4 sm:p-5 flex flex-col justify-between gap-3">
          <div className="w-10 h-10 rounded-2xl bg-[#EE8A6A] text-white clay-icon-badge flex items-center justify-center">
            <Clock className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-semibold text-[#6e5043]">Terlambat (DT)</p>
            <p className="font-display text-3xl font-bold font-mono tabular-nums text-[#2b211b] mt-0.5">
              {loading ? '—' : lateCount}
            </p>
            <p className="text-[11px] font-semibold text-[#ba583a] tabular-nums mt-1">
              {latePct}% · &gt; {settings.entryTime} WIB
            </p>
          </div>
        </div>

        {/* Tile 3: Butter — Belum Scan (TA) */}
        <button
          type="button"
          onClick={() => onNavigate(isOperator ? 'live-report' : 'absen-manual')}
          className="clay-surface-butter rounded-[22px] p-4 sm:p-5 flex flex-col justify-between gap-3 text-left transition-transform hover:-translate-y-0.5 cursor-pointer"
        >
          <div className="w-10 h-10 rounded-2xl bg-[#EBB352] text-white clay-icon-badge flex items-center justify-center">
            <UserCheck className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-semibold text-[#6e5a33]">Belum Scan (TA)</p>
            <p className="font-display text-3xl font-bold font-mono tabular-nums text-[#2b211b] mt-0.5">
              {loading ? '—' : absentCount}
            </p>
            <p className="text-[11px] font-semibold text-[#9a6914] tabular-nums mt-1">
              {absentPct}% · {isOperator ? 'Lihat Live Report →' : 'Buka Absen Manual →'}
            </p>
          </div>
        </button>

        {/* Tile 4: Sky — Total Siswa & Kehadiran */}
        <div className="clay-surface-sky rounded-[22px] p-4 sm:p-5 flex flex-col justify-between gap-3">
          <div className="w-10 h-10 rounded-2xl bg-[#769AC1] text-white clay-icon-badge flex items-center justify-center">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-semibold text-[#475b70]">Total Siswa</p>
            <p className="font-display text-3xl font-bold font-mono tabular-nums text-[#2b211b] mt-0.5">
              {loading ? '—' : totalStudents}
            </p>
            <p className="text-[11px] font-semibold text-[#42668d] tabular-nums mt-1">
              Hadir {presentPct}% · {chartData.length} kelas aktif
            </p>
          </div>
        </div>
      </section>

      {/* Row 3: Histogram Kehadiran (7 cols) + Donut Komposisi Kehadiran (5 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Left: Attendance Histogram */}
        <section className="lg:col-span-7 clay-card p-5 sm:p-6 flex flex-col justify-between">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4">
            <div>
              <h3 className="font-display text-base font-bold text-[#2b211b]">
                Histogram Kehadiran per Kelas
              </h3>
              <p className="text-xs text-[#7a6b5d] mt-0.5">
                {formatIndonesianDate(selectedDate)}
                {holidayTitle ? ` · Libur: ${holidayTitle}` : ''}
                {!holidayTitle && isSelectedWeekend ? ' · Akhir Pekan (Libur)' : ''}
                {' · '}Acuan {settings.entryTime} WIB
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <Calendar className="w-4 h-4 text-[#8d7d6e]" />
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => e.target.value && onSelectedDateChange(e.target.value)}
                aria-label="Pilih tanggal histogram"
                className="rounded-full border border-[#e3d7c6] bg-[#faf5eb] px-3.5 py-1.5 text-xs font-mono font-semibold tabular-nums text-[#2b211b] focus:border-[#64A69E] focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          {loading ? (
            <div className="h-68 flex items-center justify-center text-sm text-[#8a7a6b]">
              Memuat grafik kehadiran…
            </div>
          ) : students.length === 0 ? (
            <div className="py-12 text-center space-y-4">
              <Users className="w-10 h-10 text-[#cbbca9] mx-auto" />
              <div className="space-y-1">
                <p className="text-sm font-semibold text-[#2b211b]">
                  Belum ada data siswa terdaftar
                </p>
                <p className="text-xs text-[#7a6b5d] max-w-md mx-auto">
                  {isOperator
                    ? 'Hubungi admin sekolah untuk mengunggah atau menambahkan daftar siswa.'
                    : 'Tambahkan siswa secara manual, impor Excel di menu Data Siswa, atau muat 8 data siswa contoh untuk langsung menguji pemindaian QR Code.'}
                </p>
              </div>
              {!isOperator && (
                <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => onNavigate('students')}
                    className="px-4 py-2 text-xs font-bold rounded-full clay-btn-teal cursor-pointer"
                  >
                    Buka Data Siswa
                  </button>
                  <button
                    type="button"
                    onClick={handleSeed}
                    disabled={seeding}
                    className="px-4 py-2 text-xs font-bold rounded-full clay-btn-coral cursor-pointer"
                  >
                    {seeding ? 'Memuat data…' : 'Muat 8 Siswa Contoh'}
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="h-68 w-full pt-1">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={chartData}
                  margin={{ top: 8, right: 10, left: -14, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#EFE6D8" vertical={false} />
                  <XAxis
                    dataKey="kelas"
                    tick={{ fontSize: 11, fill: '#6e5f52' }}
                    axisLine={{ stroke: '#E5D9C8' }}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: '#867668' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#FFFDF8',
                      border: '1px solid #E5D9C8',
                      borderRadius: '14px',
                      boxShadow: '0 8px 20px rgba(96,74,52,0.1)',
                      fontSize: '12px',
                      color: '#2B211B',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }} />
                  <Bar
                    dataKey="tepatWaktu"
                    name="Tepat Waktu (H)"
                    fill="#69A99F"
                    radius={[10, 10, 0, 0]}
                    maxBarSize={32}
                  />
                  <Bar
                    dataKey="terlambat"
                    name="Terlambat (DT)"
                    fill="#F4BA63"
                    radius={[10, 10, 0, 0]}
                    maxBarSize={32}
                  />
                  <Bar
                    dataKey="belumScan"
                    name="Belum Scan (TA)"
                    fill="#EF8D6B"
                    radius={[10, 10, 0, 0]}
                    maxBarSize={32}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        {/* Right: Donut Chart Komposisi Kehadiran (echoing Top Genres) */}
        <section className="lg:col-span-5 clay-card p-5 sm:p-6 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2 pb-2">
            <div>
              <h3 className="font-display text-base font-bold text-[#2b211b]">
                Komposisi Kehadiran
              </h3>
              <p className="text-xs text-[#7a6b5d] mt-0.5">
                Proporsi status absensi siswa
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate(isOperator ? 'live-report' : 'rekap-scanner')}
              title={isOperator ? 'Buka Live Report' : 'Buka Rekap QR'}
              className="w-8 h-8 rounded-full bg-[#faf3e6] hover:bg-[#efe3cf] text-[#594b3e] flex items-center justify-center transition-colors cursor-pointer"
            >
              <ArrowUpRight className="w-4 h-4" />
            </button>
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 flex-1 py-2">
            <div className="relative w-44 h-44 shrink-0">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={donutData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={48}
                    outerRadius={74}
                    paddingAngle={donutData.length > 1 ? 4 : 0}
                    cornerRadius={6}
                    stroke="none"
                  >
                    {donutData.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(val, name) => [
                      `${val ?? 0} siswa`,
                      String(name ?? ''),
                    ]}
                    contentStyle={{
                      backgroundColor: '#FFFDF8',
                      border: '1px solid #E5D9C8',
                      borderRadius: '12px',
                      fontSize: '12px',
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="font-display text-xl font-bold font-mono tabular-nums text-[#2b211b]">
                  {presentPct}%
                </span>
                <span className="text-[10px] font-semibold text-[#857566]">
                  Hadir
                </span>
              </div>
            </div>

            <div className="flex-1 w-full space-y-3">
              {[
                {
                  label: 'Tepat Waktu',
                  pct: onTimePct,
                  count: onTimeCount,
                  dot: 'bg-[#69A99F]',
                },
                {
                  label: 'Terlambat',
                  pct: latePct,
                  count: lateCount,
                  dot: 'bg-[#F4BA63]',
                },
                {
                  label: 'Belum Scan',
                  pct: absentPct,
                  count: absentCount,
                  dot: 'bg-[#EF8D6B]',
                },
              ].map((row) => (
                <div
                  key={row.label}
                  className="flex items-center justify-between gap-3 text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${row.dot}`} />
                    <span className="font-semibold text-[#3f3229] truncate">
                      {row.label}
                    </span>
                  </div>
                  <div className="text-right font-mono tabular-nums shrink-0">
                    <span className="font-bold text-[#2b211b]">{row.pct}%</span>
                    <span className="text-[11px] text-[#8a7a6b] ml-1.5">
                      ({row.count})
                    </span>
                  </div>
                </div>
              ))}

              <div className="pt-2 border-t border-[#efe4d4] flex items-center justify-between text-[11px] text-[#7a6b5d]">
                <span>Total tercatat</span>
                <span className="font-mono font-bold text-[#2b211b] tabular-nums">
                  {onTimeCount + lateCount} / {totalStudents} siswa
                </span>
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Row 4: Scan Terbaru (6 cols) + Profil Sekolah & Jadwal 5 Hari (6 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Left: Scan Terbaru (echoing Recently Played) */}
        <section className="lg:col-span-6 clay-card p-5 sm:p-6 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Radio className="w-4 h-4 text-[#EE8A6A]" />
              <h3 className="font-display text-base font-bold text-[#2b211b]">
                Scan Terbaru
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('live-report')}
              className="px-3.5 py-1.5 rounded-full bg-[#faf3e6] hover:bg-[#efe3cf] text-[#594b3e] text-[11px] font-bold transition-colors cursor-pointer"
            >
              Lihat Semua
            </button>
          </div>

          {loading ? (
            <div className="space-y-3 py-2">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="h-12 rounded-2xl bg-[#f5ede0] animate-pulse" />
              ))}
            </div>
          ) : recentScans.length === 0 ? (
            <div className="py-10 text-center space-y-2 flex-1 flex flex-col items-center justify-center">
              <QrCode className="w-8 h-8 text-[#cbbca9]" />
              <p className="text-xs font-semibold text-[#4e3f34]">
                Belum ada pemindaian pada tanggal ini
              </p>
              <p className="text-[11px] text-[#857566] max-w-xs">
                Gunakan scanner QR USB di halaman mana saja atau buka menu Scanner Kamera.
              </p>
            </div>
          ) : (
            <ul className="space-y-2.5 flex-1">
              {recentScans.map((rec) => {
                const calc = computeScanStatus(rec.timeWib, settings.entryTime);
                return (
                  <li
                    key={rec.id}
                    className="rounded-2xl bg-[#faf5ec] border border-[#efe4d4] px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`w-9 h-9 rounded-xl clay-icon-badge flex items-center justify-center font-mono text-xs font-bold shrink-0 ${
                          calc.isLate
                            ? 'bg-[#FAD7CA] text-[#B45337]'
                            : 'bg-[#D5E6D9] text-[#3B6D54]'
                        }`}
                      >
                        {calc.code}
                      </span>
                      <div className="min-w-0">
                        <p className="font-bold text-[#2b211b] truncate">
                          {rec.studentName}
                        </p>
                        <p className="text-[11px] text-[#7a6b5d] font-mono tabular-nums truncate">
                          {rec.className} · NIS {rec.nis}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <div className="text-right">
                        <p className="font-mono font-bold tabular-nums text-[#2b211b]">
                          {rec.timeWib.slice(0, 5)} WIB
                        </p>
                        <p
                          className={`text-[10px] font-bold ${
                            calc.isLate ? 'text-[#c25b39]' : 'text-[#447b62]'
                          }`}
                        >
                          {calc.isLate ? `+${calc.lateMinutes}m` : 'Tepat Waktu'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onNavigate('live-report')}
                        aria-label={`Lihat laporan ${rec.studentName}`}
                        className="w-7 h-7 rounded-full bg-white border border-[#e8dccb] text-[#5c4d40] hover:text-[#2b211b] flex items-center justify-center shadow-2xs cursor-pointer"
                      >
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Right: Profil Sekolah & Jadwal 5 Hari (echoing Daily Mix card) */}
        <section className="lg:col-span-6 clay-card p-5 sm:p-6 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-base font-bold text-[#2b211b]">
                Profil Sekolah &amp; Jadwal
              </h3>
              <p className="text-xs text-[#7a6b5d] mt-0.5">
                Pilih tanggal untuk meninjau rekap harian
              </p>
            </div>
            <div className="flex items-center gap-2">
              {selectedDate !== wib.dateWib && (
                <button
                  type="button"
                  onClick={() => onSelectedDateChange(wib.dateWib)}
                  className="px-3 py-1.5 rounded-full bg-[#e3efe8] text-[#3a6c5a] text-[11px] font-bold cursor-pointer"
                >
                  Hari Ini
                </button>
              )}
              {!isOperator && (
                <button
                  type="button"
                  onClick={() => onNavigate('pengaturan')}
                  className="px-3.5 py-1.5 rounded-full bg-[#faf3e6] hover:bg-[#efe3cf] text-[#594b3e] text-[11px] font-bold transition-colors cursor-pointer"
                >
                  Edit Profil
                </button>
              )}
            </div>
          </div>

          {/* 5-Day Date Strip */}
          <div className="flex items-center justify-between gap-1.5">
            <button
              type="button"
              aria-label="Hari sebelumnya"
              onClick={() => onSelectedDateChange(shiftDateStr(selectedDate, -1))}
              className="p-2 rounded-full bg-[#faf3e6] text-[#6d5d4e] hover:bg-[#efe3cf] cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <div className="grid grid-cols-5 gap-2 flex-1">
              {dateStrip.map((dStr) => {
                const meta = getDateChipMeta(dStr);
                const active = dStr === selectedDate;
                const isHol = Boolean(findHolidayTitle(dStr, holidays));
                return (
                  <button
                    key={dStr}
                    type="button"
                    onClick={() => onSelectedDateChange(dStr)}
                    className={`py-2 px-1 rounded-2xl flex flex-col items-center justify-center transition-all cursor-pointer ${
                      active
                        ? 'clay-btn-coral font-bold'
                        : meta.isWeekend || isHol
                        ? 'bg-[#fde7e0] text-[#b44b34] hover:bg-[#fad7cc]'
                        : 'bg-[#faf4e8] text-[#4e3f34] hover:bg-[#f2e8d6]'
                    }`}
                  >
                    <span className="text-sm font-mono tabular-nums leading-none font-bold">
                      {meta.dayNum}
                    </span>
                    <span className="text-[10px] mt-1 leading-none opacity-85">
                      {meta.dayShort}
                    </span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              aria-label="Hari berikutnya"
              onClick={() => onSelectedDateChange(shiftDateStr(selectedDate, 1))}
              className="p-2 rounded-full bg-[#faf3e6] text-[#6d5d4e] hover:bg-[#efe3cf] cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* School Identity Box */}
          <div className="rounded-2xl bg-[#faf4e8] border border-[#ede1cf] p-4 space-y-3">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-white p-1.5 border border-[#efe4d4] shrink-0 flex items-center justify-center overflow-hidden shadow-2xs">
                <img
                  src={logoUrl}
                  alt={`Logo ${settings.schoolName}`}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-contain"
                />
              </div>
              <div className="min-w-0 flex-1">
                <h4 className="font-display text-sm font-bold text-[#2b211b] truncate">
                  {settings.schoolName}
                </h4>
                <p className="text-[11px] text-[#786859] truncate">
                  {settings.regency} · NPSN {settings.npsn}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-2 border-t border-[#eadcc8] text-xs">
              <div>
                <p className="text-[11px] text-[#857566]">Kepala Sekolah</p>
                <p className="font-semibold text-[#2b211b] leading-snug mt-0.5 truncate">
                  {settings.principalName}
                </p>
                {settings.principalNip && (
                  <p className="text-[10px] font-mono tabular-nums text-[#857566]">
                    NIP {settings.principalNip}
                  </p>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <p className="text-[11px] text-[#857566]">Semester</p>
                  <select
                    aria-label="Semester berjalan"
                    value={settings.semester}
                    disabled={savingSemester || isOperator}
                    onChange={(e) => handleSemesterChange(e.target.value as SemesterType)}
                    className="mt-1 w-full rounded-xl border border-[#e3d5c3] bg-white px-2 py-1 text-xs font-bold text-[#2b211b] disabled:opacity-75 disabled:cursor-not-allowed focus:border-[#64A69E] focus:outline-none"
                  >
                    <option value="Ganjil">Ganjil</option>
                    <option value="Genap">Genap</option>
                  </select>
                </div>
                <div>
                  <p className="text-[11px] text-[#857566]">Tahun</p>
                  <p className="mt-1.5 font-mono font-bold tabular-nums text-[#2b211b]">
                    {settings.academicYear}
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {isOperator ? (
              <>
                <button
                  type="button"
                  onClick={() => onNavigate('scanner')}
                  className="flex-1 py-2.5 px-4 rounded-full clay-btn-teal text-xs font-bold transition-transform active:scale-[0.99] cursor-pointer"
                >
                  Buka Scanner QR
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('live-report')}
                  className="flex-1 py-2.5 px-4 rounded-full bg-[#faf3e6] hover:bg-[#efe3cf] text-[#2b211b] border border-[#e8dbc8] text-xs font-bold transition-colors cursor-pointer"
                >
                  Lihat Live Report
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => onNavigate('students')}
                  className="flex-1 py-2.5 px-4 rounded-full clay-btn-teal text-xs font-bold transition-transform active:scale-[0.99] cursor-pointer"
                >
                  Kelola Data Siswa
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('rekap-walikelas')}
                  className="flex-1 py-2.5 px-4 rounded-full bg-[#faf3e6] hover:bg-[#efe3cf] text-[#2b211b] border border-[#e8dbc8] text-xs font-bold transition-colors cursor-pointer"
                >
                  Rekap Wali Kelas
                </button>
              </>
            )}
          </div>
        </section>
      </div>

      {/* Row 5: Bottom Sage Clay Strip (Alarm Batas Waktu & Hari Libur — echoing Discover new music) */}
      <section className="clay-surface-sage rounded-[24px] px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-11 h-11 rounded-2xl bg-[#f5c15d] text-white clay-icon-badge flex items-center justify-center shrink-0">
            {alarmSchedule.enabled && !todayHolidayLock.isLocked ? (
              <Bell className="w-5 h-5" />
            ) : (
              <Sparkles className="w-5 h-5" />
            )}
          </div>
          <div className="min-w-0">
            <p className="font-display text-sm font-bold text-[#2b211b]">
              Alarm Suara &amp; Jadwal Libur Sekolah
            </p>
            <p className="text-xs text-[#4f5f4d] mt-0.5 tabular-nums">
              {todayHolidayLock.isLocked
                ? `Hari libur (${todayHolidayLock.reason}) — scanner & alarm harian dijeda otomatis.`
                : alarmSchedule.enabled
                ? `Pengingat pukul ${alarmSchedule.warningTime} WIB · Batas akhir absensi ${alarmSchedule.deadlineTime} WIB.`
                : 'Alarm batas waktu sedang dimatikan. Aktifkan kapan saja di Pengaturan.'}
            </p>
          </div>
        </div>

        {!isOperator && (
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('pengaturan')}
              className="px-5 py-2.5 rounded-full clay-btn-teal text-xs font-bold whitespace-nowrap cursor-pointer"
            >
              Kelola Pengaturan
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
