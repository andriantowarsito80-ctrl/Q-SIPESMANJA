import { useMemo, useState } from 'react';
import { ArrowUpDown, Download, FileText, Search, Table2 } from 'lucide-react';
import type { AttendanceRecord, Holiday, SchoolSettings, Student } from '../types';
import { exportScannerRecapExcel } from '../utils/qrAndExcel';
import { exportScannerRecapWord } from '../utils/wordExport';
import {
  computeScanStatus,
  getMonthCalendarDays,
  INDONESIAN_MONTHS,
} from '../utils/timeWib';

interface RekapScannerPageProps {
  settings: SchoolSettings;
  students: Student[];
  monthAttendance: AttendanceRecord[];
  holidays: Holiday[];
  todayDateWib: string;
  selectedYear: number;
  selectedMonth: number; // 1..12
  onMonthChange: (year: number, month: number) => void;
  loading: boolean;
}

export function RekapScannerPage({
  settings,
  students,
  monthAttendance,
  holidays,
  todayDateWib,
  selectedYear,
  selectedMonth,
  onMonthChange,
  loading,
}: RekapScannerPageProps) {
  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState('ALL');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [exportingWord, setExportingWord] = useState(false);

  const days = useMemo(
    () => getMonthCalendarDays(selectedYear, selectedMonth, holidays, todayDateWib),
    [selectedYear, selectedMonth, holidays, todayDateWib]
  );

  const classes = useMemo(() => {
    const set = new Set(students.map((s) => s.className));
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'id', { numeric: true }));
  }, [students]);

  const attendanceMap = useMemo(() => {
    const map = new Map<string, AttendanceRecord>();
    for (const r of monthAttendance) {
      map.set(`${r.dateWib}__${r.studentId}`, r);
    }
    return map;
  }, [monthAttendance]);

  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students
      .filter((s) => {
        if (classFilter !== 'ALL' && s.className !== classFilter) return false;
        if (!q) return true;
        return (
          s.name.toLowerCase().includes(q) ||
          s.nis.toLowerCase().includes(q) ||
          s.className.toLowerCase().includes(q)
        );
      })
      .sort((a, b) =>
        sortDir === 'asc'
          ? a.name.localeCompare(b.name, 'id')
          : b.name.localeCompare(a.name, 'id')
      );
  }, [students, classFilter, search, sortDir]);

  const yearOptions = useMemo(() => {
    const cur = Number(todayDateWib.slice(0, 4)) || 2026;
    return [cur - 1, cur, cur + 1];
  }, [todayDateWib]);

  const activeWorkDays = useMemo(
    () => days.filter((d) => !d.isOffDay).length,
    [days]
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">
            Rekap Kehadiran Siswa (Scanner QR)
          </h1>
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
            Data murni pemindaian QR · {INDONESIAN_MONTHS[selectedMonth - 1]} {selectedYear} ·{' '}
            {activeWorkDays} hari efektif (Senin–Jumat) · Jam masuk {settings.entryTime} WIB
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
            disabled={filteredStudents.length === 0}
            onClick={() =>
              exportScannerRecapExcel(
                filteredStudents,
                attendanceMap,
                selectedYear,
                selectedMonth,
                holidays,
                todayDateWib,
                settings,
                classFilter
              )
            }
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-navy-900 hover:bg-navy-800 disabled:opacity-50 rounded-md whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Unduh Excel
          </button>

          <button
            type="button"
            disabled={filteredStudents.length === 0 || exportingWord}
            onClick={async () => {
              setExportingWord(true);
              try {
                await exportScannerRecapWord(
                  filteredStudents,
                  attendanceMap,
                  selectedYear,
                  selectedMonth,
                  holidays,
                  todayDateWib,
                  settings,
                  classFilter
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

      {/* Main Spreadsheet Container */}
      <div className="bento-card overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-1">
            <div className="relative flex-1 max-w-md">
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

            <button
              type="button"
              onClick={() => setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap cursor-pointer"
            >
              <ArrowUpDown className="w-3.5 h-3.5" />
              {sortDir === 'asc' ? 'Nama A–Z' : 'Nama Z–A'}
            </button>
          </div>

          {/* Unboxed legend */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
            <span>
              <strong className="text-emerald-700 font-mono">H</strong> Tepat Waktu
            </span>
            <span>
              <strong className="text-amber-700 font-mono">DT</strong> Terlambat
            </span>
            <span>
              <strong className="text-red-700 font-mono">TA</strong> Tidak Scan
            </span>
            <span>
              <strong className="text-red-600 font-mono">L</strong> Libur / Akhir Pekan
            </span>
          </div>
        </div>

        {loading ? (
          <div className="py-16 text-center text-sm text-slate-400">
            Memuat spreadsheet kehadiran…
          </div>
        ) : filteredStudents.length === 0 ? (
          <div className="py-16 text-center px-6">
            <Table2 className="w-9 h-9 text-slate-300 mx-auto mb-2" />
            <p className="text-sm font-semibold text-slate-900">
              Tidak ada data siswa untuk ditampilkan
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Tambahkan siswa pada menu Database Siswa atau sesuaikan filter pencarian.
            </p>
          </div>
        ) : (
          <div className="sheet-scroll overflow-x-auto">
            <table className="w-max min-w-full border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th
                    rowSpan={2}
                    className="sticky left-0 z-20 bg-slate-50 border-r border-slate-200 px-2.5 py-2 text-center font-semibold w-10"
                  >
                    No
                  </th>
                  <th
                    rowSpan={2}
                    className="sticky left-10 z-20 bg-slate-50 border-r border-slate-200 px-2.5 py-2 text-left font-semibold w-24"
                  >
                    NIS
                  </th>
                  <th
                    rowSpan={2}
                    className="sticky left-[136px] z-20 bg-slate-50 border-r border-slate-200 px-3 py-2 text-left font-semibold min-w-[180px] max-w-[220px]"
                  >
                    Nama Siswa
                  </th>
                  <th
                    rowSpan={2}
                    className="border-r border-slate-200 px-2.5 py-2 text-left font-semibold whitespace-nowrap bg-slate-50"
                  >
                    Kelas
                  </th>
                  {days.map((d) => (
                    <th
                      key={`day-${d.dateStr}`}
                      title={
                        d.holidayTitle
                          ? `${d.dayFull}, ${d.day} — Libur: ${d.holidayTitle}`
                          : `${d.dayFull}, ${d.day}`
                      }
                      className={`border-r border-slate-200 px-1 py-1 text-center text-[10px] font-medium w-9 ${
                        d.isOffDay
                          ? 'bg-red-100/80 text-red-700'
                          : d.isToday
                          ? 'bg-navy-900 text-white'
                          : 'bg-slate-50 text-slate-500'
                      }`}
                    >
                      {d.dayShort}
                    </th>
                  ))}
                  <th
                    rowSpan={2}
                    title="Total Hadir Tepat Waktu"
                    className="border-l-2 border-slate-300 border-r border-slate-200 px-2.5 py-2 text-center font-bold text-emerald-800 bg-emerald-50/70 w-11"
                  >
                    H
                  </th>
                  <th
                    rowSpan={2}
                    title="Total Datang Terlambat"
                    className="border-r border-slate-200 px-2.5 py-2 text-center font-bold text-amber-800 bg-amber-50/70 w-11"
                  >
                    DT
                  </th>
                  <th
                    rowSpan={2}
                    title="Total Tidak Absen / Tidak Scan"
                    className="px-2.5 py-2 text-center font-bold text-red-800 bg-red-50/70 w-11"
                  >
                    TA
                  </th>
                </tr>
                <tr className="bg-slate-50 border-b border-slate-300">
                  {days.map((d) => (
                    <th
                      key={`num-${d.dateStr}`}
                      className={`border-r border-slate-200 px-1 py-1 text-center font-mono text-[11px] font-semibold ${
                        d.isOffDay
                          ? 'bg-red-100/80 text-red-700'
                          : d.isToday
                          ? 'bg-navy-800 text-white'
                          : 'text-slate-800'
                      }`}
                    >
                      {d.day}
                    </th>
                  ))}
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-200">
                {filteredStudents.map((student, idx) => {
                  let totalH = 0;
                  let totalDT = 0;
                  let totalTA = 0;

                  return (
                    <tr key={student.id} className="hover:bg-slate-50/70 group">
                      <td className="sticky left-0 z-10 bg-white group-hover:bg-slate-50 border-r border-slate-200 px-2.5 py-2 text-center font-mono text-slate-500">
                        {idx + 1}
                      </td>
                      <td className="sticky left-10 z-10 bg-white group-hover:bg-slate-50 border-r border-slate-200 px-2.5 py-2 font-mono text-slate-700 whitespace-nowrap">
                        {student.nis}
                      </td>
                      <td className="sticky left-[136px] z-10 bg-white group-hover:bg-slate-50 border-r border-slate-200 px-3 py-2 font-medium text-slate-900 whitespace-nowrap truncate max-w-[220px]">
                        {student.name}
                      </td>
                      <td className="border-r border-slate-200 px-2.5 py-2 text-slate-700 whitespace-nowrap">
                        {student.className}
                      </td>

                      {days.map((d) => {
                        if (d.isOffDay) {
                          return (
                            <td
                              key={d.dateStr}
                              title={d.holidayTitle ?? 'Akhir Pekan (Sabtu/Minggu)'}
                              className="border-r border-slate-200 bg-red-50/90 text-red-400 text-center font-mono text-[10px] select-none"
                            >
                              ·
                            </td>
                          );
                        }

                        const rec = attendanceMap.get(`${d.dateStr}__${student.id}`);
                        if (rec) {
                          const calc = computeScanStatus(rec.timeWib, settings.entryTime);
                          if (calc.code === 'H') {
                            totalH++;
                            return (
                              <td
                                key={d.dateStr}
                                title={`Hadir Tepat Waktu · Scan ${rec.timeWib} WIB`}
                                className="border-r border-slate-200 bg-emerald-50 text-emerald-800 text-center font-mono font-bold"
                              >
                                H
                              </td>
                            );
                          }
                          totalDT++;
                          return (
                            <td
                              key={d.dateStr}
                              title={`Terlambat +${calc.lateMinutes} menit · Scan ${rec.timeWib} WIB`}
                              className="border-r border-slate-200 bg-amber-50 text-amber-800 text-center font-mono font-bold"
                            >
                              DT
                            </td>
                          );
                        }

                        if (d.isFuture) {
                          return (
                            <td
                              key={d.dateStr}
                              className="border-r border-slate-100 text-slate-300 text-center font-mono text-[10px]"
                            >
                              -
                            </td>
                          );
                        }

                        totalTA++;
                        return (
                          <td
                            key={d.dateStr}
                            title={`Tidak melakukan scan QR (${d.dateStr})`}
                            className="border-r border-slate-200 bg-red-50/40 text-red-700 text-center font-mono text-[11px] font-semibold"
                          >
                            TA
                          </td>
                        );
                      })}

                      <td className="border-l-2 border-slate-300 border-r border-slate-200 px-2 py-2 text-center font-mono font-bold text-emerald-800 bg-emerald-50/30">
                        {totalH}
                      </td>
                      <td className="border-r border-slate-200 px-2 py-2 text-center font-mono font-bold text-amber-800 bg-amber-50/30">
                        {totalDT}
                      </td>
                      <td className="px-2 py-2 text-center font-mono font-bold text-red-800 bg-red-50/30">
                        {totalTA}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <p className="text-xs text-slate-500">
        Catatan: Halaman ini selalu menampilkan hasil pemindaian QR murni. Siswa yang tidak
        melakukan scan tetap berkode <strong className="font-mono">TA</strong> meskipun wali
        kelas telah menginput keterangan Sakit (S), Izin (I), Alpa (A), atau Hadir manual (H)
        di halaman Rekap Wali Kelas.
      </p>
    </div>
  );
}
