import { useMemo, useState } from 'react';
import { ArrowUpDown, Download, FileText, Search, ShieldCheck } from 'lucide-react';
import type { AttendanceRecord, SchoolSettings, Student } from '../types';
import { exportDisciplineExcel } from '../utils/qrAndExcel';
import { exportDisciplineWord } from '../utils/wordExport';
import {
  computeScanStatus,
  formatMinutesReadable,
  INDONESIAN_MONTHS,
} from '../utils/timeWib';

interface KedisiplinanPageProps {
  settings: SchoolSettings;
  students: Student[];
  monthAttendance: AttendanceRecord[];
  todayDateWib: string;
  selectedYear: number;
  selectedMonth: number;
  onMonthChange: (year: number, month: number) => void;
  loading: boolean;
}

type SortKey = 'name-asc' | 'name-desc' | 'late-desc' | 'minutes-desc';
type DisciplineTier = 'ALL' | 'DISIPLIN' | 'PERHATIAN' | 'PEMBINAAN' | 'PANGGILAN';

export function KedisiplinanPage({
  settings,
  students,
  monthAttendance,
  todayDateWib,
  selectedYear,
  selectedMonth,
  onMonthChange,
  loading,
}: KedisiplinanPageProps) {
  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState('ALL');
  const [tierFilter, setTierFilter] = useState<DisciplineTier>('ALL');
  const [sortBy, setSortBy] = useState<SortKey>('late-desc');
  const [exportingWord, setExportingWord] = useState(false);

  const monthKey = `${selectedYear}-${String(selectedMonth).padStart(2, '0')}`;

  const classes = useMemo(() => {
    const set = new Set(students.map((s) => s.className));
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'id', { numeric: true }));
  }, [students]);

  const rows = useMemo(() => {
    const lateStats = new Map<string, { count: number; minutes: number }>();

    for (const rec of monthAttendance) {
      const calc = computeScanStatus(rec.timeWib, settings.entryTime);
      if (calc.isLate) {
        const cur = lateStats.get(rec.studentId) ?? { count: 0, minutes: 0 };
        cur.count += 1;
        cur.minutes += calc.lateMinutes;
        lateStats.set(rec.studentId, cur);
      }
    }

    return students.map((s) => {
      const st = lateStats.get(s.id) ?? { count: 0, minutes: 0 };
      let tier: Exclude<DisciplineTier, 'ALL'> = 'DISIPLIN';
      let statusLabel = 'Disiplin';
      let textColor = 'text-emerald-700';

      if (st.count >= settings.lateThresholdAlert) {
        tier = 'PANGGILAN';
        statusLabel = 'Panggilan Orang Tua / BK';
        textColor = 'text-red-700';
      } else if (st.count >= settings.lateThresholdWarning) {
        tier = 'PEMBINAAN';
        statusLabel = 'Pembinaan Wali Kelas';
        textColor = 'text-amber-700';
      } else if (st.count >= 1) {
        tier = 'PERHATIAN';
        statusLabel = 'Perlu Perhatian';
        textColor = 'text-slate-700';
      }

      return {
        student: s,
        lateCount: st.count,
        totalLateMinutes: st.minutes,
        tier,
        statusLabel,
        textColor,
      };
    });
  }, [
    students,
    monthAttendance,
    settings.entryTime,
    settings.lateThresholdWarning,
    settings.lateThresholdAlert,
  ]);

  const summary = useMemo(() => {
    let disiplin = 0;
    let perhatian = 0;
    let pembinaan = 0;
    let panggilan = 0;
    for (const r of rows) {
      if (r.tier === 'DISIPLIN') disiplin++;
      else if (r.tier === 'PERHATIAN') perhatian++;
      else if (r.tier === 'PEMBINAAN') pembinaan++;
      else panggilan++;
    }
    return { disiplin, perhatian, pembinaan, panggilan };
  }, [rows]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows
      .filter((r) => {
        if (classFilter !== 'ALL' && r.student.className !== classFilter) return false;
        if (tierFilter !== 'ALL' && r.tier !== tierFilter) return false;
        if (!q) return true;
        return (
          r.student.name.toLowerCase().includes(q) ||
          r.student.nis.toLowerCase().includes(q) ||
          r.student.className.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (sortBy === 'name-asc') return a.student.name.localeCompare(b.student.name, 'id');
        if (sortBy === 'name-desc') return b.student.name.localeCompare(a.student.name, 'id');
        if (sortBy === 'minutes-desc')
          return (
            b.totalLateMinutes - a.totalLateMinutes ||
            b.lateCount - a.lateCount ||
            a.student.name.localeCompare(b.student.name, 'id')
          );
        return (
          b.lateCount - a.lateCount ||
          b.totalLateMinutes - a.totalLateMinutes ||
          a.student.name.localeCompare(b.student.name, 'id')
        );
      });
  }, [rows, classFilter, tierFilter, search, sortBy]);

  const yearOptions = useMemo(() => {
    const cur = Number(todayDateWib.slice(0, 4)) || 2026;
    return [cur - 1, cur, cur + 1];
  }, [todayDateWib]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">
            Monitoring Kedisiplinan Siswa
          </h1>
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
            {INDONESIAN_MONTHS[selectedMonth - 1]} {selectedYear} · Acuan masuk{' '}
            {settings.entryTime} WIB · Ambang pembinaan {settings.lateThresholdWarning}x ·
            Panggilan BK {settings.lateThresholdAlert}x
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedMonth}
            onChange={(e) => onMonthChange(selectedYear, Number(e.target.value))}
            aria-label="Pilih bulan"
            className="rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:border-navy-800 focus:outline-none"
          >
            {INDONESIAN_MONTHS.map((label, i) => (
              <option key={label} value={i + 1}>
                {label}
              </option>
            ))}
          </select>

          <select
            value={selectedYear}
            onChange={(e) => onMonthChange(Number(e.target.value), selectedMonth)}
            aria-label="Pilih tahun"
            className="rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-mono font-medium text-slate-800 focus:border-navy-800 focus:outline-none"
          >
            {yearOptions.map((yr) => (
              <option key={yr} value={yr}>
                {yr}
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={() =>
              exportDisciplineExcel(
                filtered.map((r) => ({
                  nis: r.student.nis,
                  name: r.student.name,
                  className: r.student.className,
                  lateCount: r.lateCount,
                  totalLateMinutes: r.totalLateMinutes,
                  statusLabel: r.statusLabel,
                })),
                monthKey,
                settings.entryTime
              )
            }
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-navy-900 hover:bg-navy-800 disabled:opacity-50 rounded-md whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Unduh Excel
          </button>

          <button
            type="button"
            disabled={filtered.length === 0 || exportingWord}
            onClick={async () => {
              setExportingWord(true);
              try {
                await exportDisciplineWord(
                  filtered.map((r) => ({
                    nis: r.student.nis,
                    name: r.student.name,
                    className: r.student.className,
                    lateCount: r.lateCount,
                    totalLateMinutes: r.totalLateMinutes,
                    statusLabel: r.statusLabel,
                  })),
                  monthKey,
                  settings
                );
              } finally {
                setExportingWord(false);
              }
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-md whitespace-nowrap cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" />
            {exportingWord ? 'Menyusun Word…' : 'Unduh Word'}
          </button>
        </div>
      </div>

      {/* 4-column flat summary strip */}
      <section className="bento-card grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="p-4">
          <p className="text-xs text-slate-500">Disiplin (0x Terlambat)</p>
          <p className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-emerald-700">
            {summary.disiplin}
          </p>
        </div>
        <div className="p-4">
          <p className="text-xs text-slate-500">
            Perlu Perhatian (1–{Math.max(1, settings.lateThresholdWarning - 1)}x)
          </p>
          <p className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-800">
            {summary.perhatian}
          </p>
        </div>
        <div className="p-4">
          <p className="text-xs text-slate-500">
            Pembinaan Wali Kelas (&ge;{settings.lateThresholdWarning}x)
          </p>
          <p className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-amber-700">
            {summary.pembinaan}
          </p>
        </div>
        <div className="p-4">
          <p className="text-xs text-slate-500">
            Panggilan Orang Tua / BK (&ge;{settings.lateThresholdAlert}x)
          </p>
          <p className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-red-700">
            {summary.panggilan}
          </p>
        </div>
      </section>

      <div className="bento-card">
        <div className="p-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama siswa atau NIS…"
              className="w-full rounded-md border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-navy-800 focus:outline-none"
            />
          </div>

          <select
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            aria-label="Filter kelas"
            className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-navy-800 focus:outline-none"
          >
            <option value="ALL">Semua Kelas</option>
            {classes.map((c) => (
              <option key={c} value={c}>
                Kelas {c}
              </option>
            ))}
          </select>

          <select
            value={tierFilter}
            onChange={(e) => setTierFilter(e.target.value as DisciplineTier)}
            aria-label="Filter status kedisiplinan"
            className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-navy-800 focus:outline-none"
          >
            <option value="ALL">Semua Status</option>
            <option value="DISIPLIN">Disiplin</option>
            <option value="PERHATIAN">Perlu Perhatian</option>
            <option value="PEMBINAAN">Pembinaan Wali Kelas</option>
            <option value="PANGGILAN">Panggilan Orang Tua / BK</option>
          </select>

          <div className="inline-flex items-center gap-1.5">
            <ArrowUpDown className="w-4 h-4 text-slate-400 hidden sm:block shrink-0" />
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortKey)}
              aria-label="Urutkan kedisiplinan"
              className="w-full sm:w-auto rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-navy-800 focus:outline-none"
            >
              <option value="late-desc">Terlambat Terbanyak</option>
              <option value="minutes-desc">Menit Terbanyak</option>
              <option value="name-asc">Nama A – Z</option>
              <option value="name-desc">Nama Z – A</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-3 pl-4 pr-3 w-12">No</th>
                <th className="py-3 px-3">NIS</th>
                <th className="py-3 px-3">Nama Siswa</th>
                <th className="py-3 px-3">Kelas</th>
                <th className="py-3 px-3 text-right">Jumlah Terlambat</th>
                <th className="py-3 px-3 text-right">Total Menit Terlambat</th>
                <th className="py-3 pl-3 pr-4">Status Kedisiplinan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {loading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <tr key={i}>
                    <td colSpan={7} className="px-4 py-3">
                      <div className="h-4 bg-slate-100 rounded w-full animate-pulse" />
                    </td>
                  </tr>
                ))
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-16 px-6 text-center">
                    <ShieldCheck className="w-9 h-9 text-slate-300 mx-auto mb-2" />
                    <p className="text-sm font-semibold text-slate-900">
                      Tidak ada data kedisiplinan yang cocok
                    </p>
                    <p className="text-xs text-slate-500 mt-1">
                      Sesuaikan filter bulan, kelas, atau status kedisiplinan.
                    </p>
                  </td>
                </tr>
              ) : (
                filtered.map((row, idx) => (
                  <tr key={row.student.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-2.5 pl-4 pr-3 text-xs font-mono text-slate-500">
                      {idx + 1}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-xs text-slate-800 whitespace-nowrap">
                      {row.student.nis}
                    </td>
                    <td className="py-2.5 px-3 font-medium text-slate-900">
                      {row.student.name}
                    </td>
                    <td className="py-2.5 px-3 text-xs text-slate-700 whitespace-nowrap">
                      {row.student.className}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-xs font-semibold text-slate-900 whitespace-nowrap">
                      {row.lateCount} kali
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-xs text-slate-700 whitespace-nowrap">
                      {row.totalLateMinutes > 0
                        ? `${row.totalLateMinutes} mnt (${formatMinutesReadable(
                            row.totalLateMinutes
                          )})`
                        : '0 mnt'}
                    </td>
                    <td
                      className={`py-2.5 pl-3 pr-4 text-xs font-semibold whitespace-nowrap ${row.textColor}`}
                    >
                      {row.statusLabel}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
