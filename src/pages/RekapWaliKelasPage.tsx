import { useMemo, useState } from 'react';
import { ArrowUpDown, ClipboardCheck, Download, FileText, Search, X } from 'lucide-react';
import type {
  AttendanceRecord,
  Holiday,
  HomeroomOverride,
  HomeroomOverrideCode,
  SchoolSettings,
  Student,
} from '../types';
import {
  clearHomeroomOverride,
  saveHomeroomOverride,
} from '../services/attendanceService';
import { exportHomeroomRecapExcel } from '../utils/qrAndExcel';
import { exportHomeroomRecapWord } from '../utils/wordExport';
import {
  computeScanStatus,
  formatIndonesianDate,
  getMonthCalendarDays,
  INDONESIAN_MONTHS,
} from '../utils/timeWib';

interface RekapWaliKelasPageProps {
  settings: SchoolSettings;
  students: Student[];
  monthAttendance: AttendanceRecord[];
  monthOverrides: HomeroomOverride[];
  holidays: Holiday[];
  todayDateWib: string;
  selectedYear: number;
  selectedMonth: number;
  onMonthChange: (year: number, month: number) => void;
  onOverridesChanged: () => Promise<void>;
  loading: boolean;
}

interface EditCellState {
  student: Student;
  dateStr: string;
  currentOverride: HomeroomOverride | null;
}

const OVERRIDE_OPTIONS: {
  code: HomeroomOverrideCode;
  label: string;
  desc: string;
  style: string;
}[] = [
  {
    code: 'S',
    label: 'S — Sakit',
    desc: 'Tidak hadir karena sakit (dengan surat/keterangan)',
    style: 'border-violet-300 bg-violet-50 text-violet-900',
  },
  {
    code: 'I',
    label: 'I — Izin',
    desc: 'Tidak hadir karena izin resmi / keluarga / lomba',
    style: 'border-blue-300 bg-blue-50 text-blue-900',
  },
  {
    code: 'A',
    label: 'A — Tanpa Keterangan',
    desc: 'Tidak hadir tanpa pemberitahuan (Alpa)',
    style: 'border-red-300 bg-red-50 text-red-900',
  },
  {
    code: 'H',
    label: 'H — Hadir (Tanpa Scan)',
    desc: 'Siswa hadir di kelas tetapi lupa/tidak melakukan scan QR',
    style: 'border-emerald-300 bg-emerald-50 text-emerald-900',
  },
];

export function RekapWaliKelasPage({
  settings,
  students,
  monthAttendance,
  monthOverrides,
  holidays,
  todayDateWib,
  selectedYear,
  selectedMonth,
  onMonthChange,
  onOverridesChanged,
  loading,
}: RekapWaliKelasPageProps) {
  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState('ALL');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  const [editCell, setEditCell] = useState<EditCellState | null>(null);
  const [chosenStatus, setChosenStatus] = useState<HomeroomOverrideCode>('S');
  const [noteInput, setNoteInput] = useState('');
  const [saving, setSaving] = useState(false);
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

  const overrideMap = useMemo(() => {
    const map = new Map<string, HomeroomOverride>();
    for (const o of monthOverrides) {
      map.set(`${o.dateWib}__${o.studentId}`, o);
    }
    return map;
  }, [monthOverrides]);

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

  const openEditor = (student: Student, dateStr: string, existing: HomeroomOverride | null) => {
    setEditCell({ student, dateStr, currentOverride: existing });
    setChosenStatus(existing?.status ?? 'S');
    setNoteInput(existing?.note ?? '');
  };

  const handleSaveOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editCell) return;
    setSaving(true);
    try {
      await saveHomeroomOverride({
        student: editCell.student,
        dateWib: editCell.dateStr,
        status: chosenStatus,
        note: noteInput,
      });
      await onOverridesChanged();
      setEditCell(null);
    } finally {
      setSaving(false);
    }
  };

  const handleResetToTA = async () => {
    if (!editCell) return;
    setSaving(true);
    try {
      await clearHomeroomOverride(editCell.dateStr, editCell.student.id);
      await onOverridesChanged();
      setEditCell(null);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">
            Rekap Kehadiran Wali Kelas
          </h1>
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
            Rekap administrasi terpisah dari scanner · Klik sel{' '}
            <strong className="font-mono text-slate-700">TA</strong> untuk mengubah ke S, I, A,
            atau H (hadir tanpa scan)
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
              exportHomeroomRecapExcel(
                filteredStudents,
                attendanceMap,
                overrideMap,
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
                await exportHomeroomRecapWord(
                  filteredStudents,
                  attendanceMap,
                  overrideMap,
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

      <div className="bento-card overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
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

          <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-xs text-slate-600">
            <span>
              <strong className="text-emerald-700 font-mono">H</strong> Hadir
            </span>
            <span>
              <strong className="text-amber-700 font-mono">DT</strong> Terlambat
            </span>
            <span>
              <strong className="text-violet-700 font-mono">S</strong> Sakit
            </span>
            <span>
              <strong className="text-blue-700 font-mono">I</strong> Izin
            </span>
            <span>
              <strong className="text-red-700 font-mono">A</strong> Alpa
            </span>
            <span>
              <strong className="text-slate-500 font-mono">TA</strong> Belum Diisi
            </span>
          </div>
        </div>

        {loading ? (
          <div className="py-16 text-center text-sm text-slate-400">
            Memuat data rekap wali kelas…
          </div>
        ) : filteredStudents.length === 0 ? (
          <div className="py-16 text-center px-6">
            <ClipboardCheck className="w-9 h-9 text-slate-300 mx-auto mb-2" />
            <p className="text-sm font-semibold text-slate-900">
              Belum ada siswa untuk dikelola
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Tambahkan siswa di Database Siswa atau sesuaikan filter pencarian.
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
                      key={`wk-day-${d.dateStr}`}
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
                  <th rowSpan={2} className="border-l-2 border-slate-300 border-r border-slate-200 px-2 py-2 text-center font-bold text-emerald-800 bg-emerald-50/70 w-10">
                    H
                  </th>
                  <th rowSpan={2} className="border-r border-slate-200 px-2 py-2 text-center font-bold text-amber-800 bg-amber-50/70 w-10">
                    DT
                  </th>
                  <th rowSpan={2} className="border-r border-slate-200 px-2 py-2 text-center font-bold text-violet-800 bg-violet-50/70 w-10">
                    S
                  </th>
                  <th rowSpan={2} className="border-r border-slate-200 px-2 py-2 text-center font-bold text-blue-800 bg-blue-50/70 w-10">
                    I
                  </th>
                  <th rowSpan={2} className="border-r border-slate-200 px-2 py-2 text-center font-bold text-red-800 bg-red-50/70 w-10">
                    A
                  </th>
                  <th rowSpan={2} className="px-2 py-2 text-center font-bold text-slate-700 bg-slate-100 w-10">
                    TA
                  </th>
                </tr>
                <tr className="bg-slate-50 border-b border-slate-300">
                  {days.map((d) => (
                    <th
                      key={`wk-num-${d.dateStr}`}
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
                  let totalS = 0;
                  let totalI = 0;
                  let totalA = 0;
                  let totalTA = 0;

                  return (
                    <tr key={student.id} className="hover:bg-slate-50/60 group">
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
                              title={d.holidayTitle ?? 'Akhir Pekan'}
                              className="border-r border-slate-200 bg-red-50/90 text-red-400 text-center font-mono text-[10px] select-none"
                            >
                              ·
                            </td>
                          );
                        }

                        const key = `${d.dateStr}__${student.id}`;
                        const rec = attendanceMap.get(key);
                        if (rec) {
                          const calc = computeScanStatus(rec.timeWib, settings.entryTime);
                          if (calc.code === 'H') {
                            totalH++;
                            return (
                              <td
                                key={d.dateStr}
                                title={`Scan QR ${rec.timeWib} WIB (Tepat Waktu)`}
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
                              title={`Scan QR ${rec.timeWib} WIB (Terlambat +${calc.lateMinutes} mnt)`}
                              className="border-r border-slate-200 bg-amber-50 text-amber-800 text-center font-mono font-bold"
                            >
                              DT
                            </td>
                          );
                        }

                        const ov = overrideMap.get(key) ?? null;
                        if (ov) {
                          if (ov.status === 'H') totalH++;
                          else if (ov.status === 'S') totalS++;
                          else if (ov.status === 'I') totalI++;
                          else if (ov.status === 'A') totalA++;

                          const cellClass =
                            ov.status === 'S'
                              ? 'bg-violet-100 text-violet-900'
                              : ov.status === 'I'
                              ? 'bg-blue-100 text-blue-900'
                              : ov.status === 'A'
                              ? 'bg-red-100 text-red-900'
                              : 'bg-emerald-100 text-emerald-900 underline decoration-dotted';

                          return (
                            <td key={d.dateStr} className="border-r border-slate-200 p-0">
                              <button
                                type="button"
                                onClick={() => openEditor(student, d.dateStr, ov)}
                                title={`Status Wali Kelas: ${ov.status}${
                                  ov.note ? ` — ${ov.note}` : ''
                                } (Klik untuk ubah)`}
                                className={`w-full h-8 font-mono font-bold text-xs ${cellClass} hover:opacity-80 cursor-pointer`}
                              >
                                {ov.status}
                              </button>
                            </td>
                          );
                        }

                        if (d.isFuture) {
                          return (
                            <td key={d.dateStr} className="border-r border-slate-100 p-0">
                              <button
                                type="button"
                                onClick={() => openEditor(student, d.dateStr, null)}
                                title={`Input izin/sakit lebih awal (${d.dateStr})`}
                                className="w-full h-8 text-slate-300 hover:bg-slate-100 hover:text-slate-600 font-mono text-[10px] cursor-pointer"
                              >
                                -
                              </button>
                            </td>
                          );
                        }

                        totalTA++;
                        return (
                          <td key={d.dateStr} className="border-r border-slate-200 p-0">
                            <button
                              type="button"
                              onClick={() => openEditor(student, d.dateStr, null)}
                              title={`Klik untuk ubah TA menjadi S / I / A / H (${d.dateStr})`}
                              className="w-full h-8 bg-slate-50 text-slate-600 hover:bg-navy-900 hover:text-white font-mono text-[11px] font-medium transition-colors cursor-pointer"
                            >
                              TA
                            </button>
                          </td>
                        );
                      })}

                      <td className="border-l-2 border-slate-300 border-r border-slate-200 px-1.5 py-2 text-center font-mono font-bold text-emerald-800 bg-emerald-50/30">
                        {totalH}
                      </td>
                      <td className="border-r border-slate-200 px-1.5 py-2 text-center font-mono font-bold text-amber-800 bg-amber-50/30">
                        {totalDT}
                      </td>
                      <td className="border-r border-slate-200 px-1.5 py-2 text-center font-mono font-bold text-violet-800 bg-violet-50/30">
                        {totalS}
                      </td>
                      <td className="border-r border-slate-200 px-1.5 py-2 text-center font-mono font-bold text-blue-800 bg-blue-50/30">
                        {totalI}
                      </td>
                      <td className="border-r border-slate-200 px-1.5 py-2 text-center font-mono font-bold text-red-800 bg-red-50/30">
                        {totalA}
                      </td>
                      <td className="px-1.5 py-2 text-center font-mono font-bold text-slate-700 bg-slate-100/70">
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

      {/* Override Modal */}
      {editCell && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-lg w-full max-w-md p-6 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Ubah Status Kehadiran Wali Kelas
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  {editCell.student.name} · NIS {editCell.student.nis} · Kelas{' '}
                  {editCell.student.className}
                </p>
                <p className="text-xs font-mono text-slate-500 mt-0.5">
                  Tanggal: {formatIndonesianDate(editCell.dateStr)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditCell(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveOverride} className="space-y-4">
              <div className="space-y-2">
                {OVERRIDE_OPTIONS.map((opt) => (
                  <label
                    key={opt.code}
                    className={`flex items-start gap-3 p-3 rounded-md border cursor-pointer transition-colors ${
                      chosenStatus === opt.code
                        ? `${opt.style} ring-2 ring-navy-900/15`
                        : 'border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <input
                      type="radio"
                      name="homeroom-status"
                      value={opt.code}
                      checked={chosenStatus === opt.code}
                      onChange={() => setChosenStatus(opt.code)}
                      className="mt-1"
                    />
                    <div>
                      <p className="text-sm font-semibold">{opt.label}</p>
                      <p className="text-xs opacity-80 mt-0.5">{opt.desc}</p>
                    </div>
                  </label>
                ))}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Catatan Keterangan (Opsional)
                </label>
                <input
                  type="text"
                  maxLength={200}
                  value={noteInput}
                  onChange={(e) => setNoteInput(e.target.value)}
                  placeholder="Contoh: Surat keterangan dokter / Izin acara keluarga"
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-navy-800 focus:outline-none"
                />
              </div>

              <p className="text-[11px] text-slate-500">
                Perubahan ini hanya tampil pada Rekap Wali Kelas. Pada Rekap Absensi
                Scanner, siswa tetap tercatat <strong className="font-mono">TA</strong>.
              </p>

              <div className="flex items-center justify-between gap-2 pt-2">
                {editCell.currentOverride ? (
                  <button
                    type="button"
                    onClick={handleResetToTA}
                    disabled={saving}
                    className="px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-50 rounded-md cursor-pointer"
                  >
                    Kembalikan ke TA
                  </button>
                ) : (
                  <span />
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditCell(null)}
                    className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-4 py-2 text-xs font-semibold text-white bg-navy-900 hover:bg-navy-800 disabled:opacity-60 rounded-md cursor-pointer"
                  >
                    {saving ? 'Menyimpan…' : 'Simpan Status'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
